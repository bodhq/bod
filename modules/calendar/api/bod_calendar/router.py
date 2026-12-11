from datetime import date, datetime, time, timedelta
from typing import Any, ClassVar, Literal
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.repository import DomainRepository
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.services import authorize, instant, require
from bod_core.domain.workflows import audit, check_revision, record_revision, service
from bod_core.modules import run_hooks
from bod_core.notifications.service import emit
from bod_core.operations.service import (
    IdempotentCommand,
    RevisionCommand,
    digest,
    execute,
    reject,
)
from bod_core.users.models import utcnow
from bod_school.audiences import (
    SchoolAudience,
    record_recipient_allowed,
    teaches_group,
)
from bod_school.bulk_enrollment import (
    EnrollmentTransferPreviewRequest,
    calculate_preview,
)
from bod_school.domain_service import SchoolDomainService
from bod_school.repository import group_students
from bod_school.resources import RESOURCES as SCHOOL_RESOURCES
from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import Uuid, false, literal, or_, select, union_all

from .models import SchoolEvent
from .notifications import recipients as notification_recipients
from .notifications import removed_recipients as removed_notification_recipients

router = APIRouter(
    prefix="/school-calendar",
    tags=["school calendar"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


def timetable_change_impacts(
    repo: DomainRepository,
    before: list[dict[str, Any]],
    after: list[dict[str, Any]],
    actor: AccessContext | None,
) -> list[dict[str, Any]]:
    events = [row for row in repo.rows("school_events", status="active")]
    occurrences = repo.rows("school_event_occurrences", status="scheduled")
    result: dict[tuple[UUID, UUID], dict[str, Any]] = {}
    for lesson in [*before, *after]:
        if lesson["change_type"] == "cancelled":
            continue
        for event in events:
            intervals = [(event["starts_at"], event["ends_at"])] + [
                (row["starts_at"], row["ends_at"])
                for row in occurrences
                if row["event_id"] == event["id"]
            ]
            if not any(
                instant(start) < instant(lesson["ends_at"])
                and instant(lesson["starts_at"]) < instant(end)
                for start, end in intervals
            ):
                continue
            groups = {UUID(identity) for identity in event["target_group_ids"]}
            if lesson["group_id"] not in groups:
                day = lesson["starts_at"].date()
                participants = (
                    set().union(*(group_students(repo, group, day) for group in groups))
                    if groups
                    else set()
                )
                if not participants.intersection(lesson["students"]):
                    continue
            key = (lesson["lesson_occurrence_id"], event["id"])
            result[key] = {
                "occurrence_id": key[0],
                "source_type": "school_events",
                "source_id": key[1],
                "disposition": "review",
                "blocking": False,
            }
    return list(result.values())


class EnrollmentCalendarImpactRequest(EnrollmentTransferPreviewRequest):
    expected_preview_revision: str = Field(pattern=r"^[0-9a-f]{64}$")


class EnrollmentCalendarStudentImpact(DomainRead):
    student_id: UUID
    direction: Literal["leaving", "joining"]
    group_ids: list[UUID]
    in_recipient_snapshot: bool


class EnrollmentCalendarImpactItem(DomainRead):
    event_id: UUID
    title: str
    starts_at: datetime
    ends_at: datetime
    timezone: str
    students: list[EnrollmentCalendarStudentImpact]


class EnrollmentCalendarImpactRead(DomainRead):
    preview_revision: str
    preview_confirmation_available: bool
    impact_revision: str = Field(
        description="Otisk výsledku; potvrzení přesunu jej samostatně neověřuje."
    )
    scope: Literal["all_events", "own_events"]
    total: int
    offset: int
    limit: int
    events: list[EnrollmentCalendarImpactItem]


@router.post("/enrollment-impact", response_model=EnrollmentCalendarImpactRead)
def enrollment_calendar_impact(
    payload: EnrollmentCalendarImpactRequest,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, "school_events", SchoolEvent, "calendar.write")

    def read(fresh: AccessContext) -> EnrollmentCalendarImpactRead:
        authorize(
            bool({"calendar.write", "calendar.manage"} & fresh.permissions),
            "Dopad vyžaduje oprávnění ke kalendáři.",
        )
        request = EnrollmentTransferPreviewRequest.model_validate(
            payload.model_dump(exclude={"expected_preview_revision"})
        )
        school = SchoolDomainService(session, SCHOOL_RESOURCES[0])
        preview = calculate_preview(school, request)
        if preview.preview_revision != payload.expected_preview_revision:
            reject(
                "stale_preview",
                "Podklady se změnily; zkontroluj nový náhled přesunů.",
                expected_revision=payload.expected_preview_revision,
                current_revision=preview.preview_revision,
            )
        leaving: dict[UUID, list[tuple[UUID, date, date]]] = {}
        joining: dict[UUID, list[tuple[UUID, date, date]]] = {}
        for transfer in preview.rows:
            for group in transfer.leaving_groups:
                leaving.setdefault(group.group_id, []).append(
                    (transfer.student_id, group.valid_from, group.valid_to)
                )
            for group in transfer.joining_groups:
                joining.setdefault(group.group_id, []).append(
                    (transfer.student_id, group.valid_from, group.valid_to)
                )
        group_ids = set(leaving) | set(joining)
        table = current.repo.table("school_events")
        query = select(table).where(
            table.c.status == "active",
            or_(
                false(),
                *[
                    table.c.target_group_ids.contains([str(identity)])
                    for identity in group_ids
                ],
            ),
        )
        if "calendar.manage" not in fresh.permissions:
            query = query.where(table.c.organizer_id == fresh.user.id)
        rows = current.repo.db.execute(
            query.order_by(table.c.starts_at, table.c.id)
        ).mappings()
        impacts = []
        for row in rows:
            zone = ZoneInfo(row["timezone"])
            change_start = datetime.combine(request.effective_on, time.min, zone)
            change_end = datetime.combine(preview.planned_until, time.min, zone)
            if not (
                instant(row["starts_at"]) < change_end
                and change_start < instant(row["ends_at"])
            ):
                continue
            members: dict[tuple[UUID, Literal["leaving", "joining"]], set[UUID]] = {}
            for group_id in {
                UUID(identity) for identity in row["target_group_ids"]
            } & group_ids:
                for student_id, start, end in leaving.get(group_id, []):
                    if instant(row["starts_at"]) < datetime.combine(
                        end, time.min, zone
                    ) and datetime.combine(start, time.min, zone) < instant(
                        row["ends_at"]
                    ):
                        members.setdefault((student_id, "leaving"), set()).add(group_id)
                for student_id, start, end in joining.get(group_id, []):
                    if instant(row["starts_at"]) < datetime.combine(
                        end, time.min, zone
                    ) and datetime.combine(start, time.min, zone) < instant(
                        row["ends_at"]
                    ):
                        members.setdefault((student_id, "joining"), set()).add(group_id)
            recipients = set(row["recipient_ids"])
            students = [
                EnrollmentCalendarStudentImpact(
                    student_id=student,
                    direction=direction,
                    group_ids=sorted(groups, key=str),
                    in_recipient_snapshot=str(student) in recipients,
                )
                for (student, direction), groups in sorted(
                    members.items(), key=lambda item: (str(item[0][0]), item[0][1])
                )
            ]
            if students:
                impacts.append(
                    EnrollmentCalendarImpactItem(
                        event_id=row["id"],
                        title=row["title"],
                        starts_at=row["starts_at"],
                        ends_at=row["ends_at"],
                        timezone=row["timezone"],
                        students=students,
                    )
                )
        return EnrollmentCalendarImpactRead(
            preview_revision=preview.preview_revision,
            preview_confirmation_available=preview.confirmation_available,
            impact_revision=digest([row.model_dump(mode="json") for row in impacts]),
            scope="all_events"
            if "calendar.manage" in fresh.permissions
            else "own_events",
            total=len(impacts),
            offset=offset,
            limit=limit,
            events=impacts[offset : offset + limit],
        )

    return current.transaction(actor, "school.manage", read)


class CreateEvent(IdempotentCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset({"publish"})
    title: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=20000)
    starts_at: datetime
    ends_at: datetime
    all_day: bool = False
    timezone: str = Field(default="Europe/Prague", min_length=1, max_length=100)
    location: str | None = Field(default=None, max_length=500)
    target_group_ids: list[UUID] = Field(min_length=1, max_length=100)
    publish: bool = True


class EventGroupRead(DomainRead):
    id: UUID
    name: str


class EventRead(DomainRead):
    id: UUID
    title: str
    description: str | None
    organizer_id: UUID
    starts_at: datetime
    ends_at: datetime
    all_day: bool
    timezone: str
    location: str | None
    target_group_ids: list[UUID]
    status: Literal["draft", "active", "cancelled"]
    created_at: datetime
    updated_at: datetime
    revision: str
    organizer_name: str | None = None
    target_groups: list[EventGroupRead] = Field(default_factory=list)
    occurrence_id: UUID | None = None
    occurrence_revision: str | None = None


def editable(actor: AccessContext, row: dict[str, Any]) -> bool:
    return (
        "calendar.manage" in actor.permissions
        or "calendar.write" in actor.permissions
        and row["organizer_id"] == actor.user.id
    )


def view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {"revision": record_revision(row)}


def validate(payload: CreateEvent) -> None:
    require(
        payload.starts_at.tzinfo is not None
        and payload.ends_at.tzinfo is not None
        and payload.starts_at
        < payload.ends_at
        <= payload.starts_at + timedelta(days=366),
        "Neplatný interval události.",
        reason="calendar_interval_invalid",
    )
    try:
        zone = ZoneInfo(payload.timezone)
    except (ZoneInfoNotFoundError, ValueError):
        require(False, "Neznámé časové pásmo události.")
        return
    if payload.all_day:
        require(
            payload.starts_at.astimezone(zone).time() == time.min
            and payload.ends_at.astimezone(zone).time() == time.min,
            "Celodenní událost začíná a končí o místní půlnoci; konec je výlučný.",
        )


@router.post("/events", response_model=EventRead, status_code=201)
def create(
    payload: CreateEvent, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "school_events", SchoolEvent, "calendar.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            validate(payload)
            recipients, _audience_revision = event_audience(
                current.repo,
                fresh,
                payload.target_group_ids,
                payload.starts_at,
                payload.timezone,
            )
            entity = SchoolEvent(
                **payload.model_dump(
                    exclude={"command_id", "target_group_ids", "publish"}
                ),
                target_group_ids=list(map(str, payload.target_group_ids)),
                recipient_ids=sorted(map(str, recipients)),
                organizer_id=fresh.user.id,
                status="active" if payload.publish else "draft",
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "calendar.event_created", entity)
            if entity.status == "active":
                emit(
                    current.repo,
                    key="calendar:created:" + str(entity.id),
                    event_type="calendar.event_created",
                    source_type="school_events",
                    source_id=str(entity.id),
                    parameters={"event_id": str(entity.id)},
                    recipients=notification_recipients(
                        current.repo, entity.model_dump()
                    ),
                )
            return EventRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(current.repo, fresh, payload, "calendar.create", None, apply)

    return current.transaction(actor, "calendar.write", action)


@router.get("/events", response_model=list[EventRead])
def events(
    date_from: datetime,
    date_to: datetime,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    require(
        date_from.tzinfo is not None
        and date_to.tzinfo is not None
        and date_from < date_to <= date_from + timedelta(days=366),
        "Rozsah musí obsahovat časové pásmo a mít nejvýše rok.",
    )
    current = service(session, "school_events", SchoolEvent, "calendar.read")
    permission = next(
        (
            p
            for p in ("calendar.read", "calendar.write", "calendar.manage")
            if p in actor.permissions
        ),
        "calendar.read",
    )

    def read(fresh: AccessContext) -> object:
        from .occurrences import occurrence_recipient_allowed

        audience = SchoolAudience(current.repo, fresh)
        table = current.repo.table("school_events")
        occurrences = current.repo.table("school_event_occurrences")
        base = select(
            table.c.id.label("event_id"),
            literal(None, type_=Uuid).label("occurrence_id"),
            table.c.starts_at.label("sort_start"),
        ).where(table.c.starts_at < date_to, table.c.ends_at > date_from)
        repeating = (
            select(
                table.c.id.label("event_id"),
                occurrences.c.id.label("occurrence_id"),
                occurrences.c.starts_at.label("sort_start"),
            )
            .select_from(table.join(occurrences, occurrences.c.event_id == table.c.id))
            .where(occurrences.c.starts_at < date_to, occurrences.c.ends_at > date_from)
        )
        merged = union_all(base, repeating).subquery()
        query = select(merged).order_by(
            merged.c.sort_start, merged.c.event_id, merged.c.occurrence_id
        )
        rows: list[dict[str, Any]] = []
        cursor = visible = 0
        while len(rows) < limit:
            batch = [
                dict(row)
                for row in current.repo.db.execute(
                    query.offset(cursor).limit(100)
                ).mappings()
            ]
            if not batch:
                break
            event_rows = {
                row["id"]: dict(row)
                for row in current.repo.db.execute(
                    select(table).where(
                        table.c.id.in_({item["event_id"] for item in batch})
                    )
                ).mappings()
            }
            occurrence_rows = {
                row["id"]: dict(row)
                for row in current.repo.db.execute(
                    select(occurrences).where(
                        occurrences.c.id.in_(
                            {
                                item["occurrence_id"]
                                for item in batch
                                if item["occurrence_id"] is not None
                            }
                        )
                    )
                ).mappings()
            }
            for item in batch:
                row = event_rows[item["event_id"]].copy()
                if item["occurrence_id"] is not None:
                    occurrence = occurrence_rows[item["occurrence_id"]]
                    row["_event_revision"] = record_revision(row)
                    row["_event_status"] = row["status"]
                    row["occurrence_id"] = occurrence["id"]
                    row["occurrence_revision"] = record_revision(occurrence)
                    row["starts_at"], row["ends_at"] = (
                        occurrence["starts_at"],
                        occurrence["ends_at"],
                    )
                    if occurrence["status"] == "cancelled":
                        row["status"] = "cancelled"
                allowed = (
                    editable(fresh, row)
                    or row.get("_event_status", row["status"]) != "draft"
                    and (
                        (
                            audience.recipient_allowed(row)
                            if item["occurrence_id"] is None
                            else occurrence_recipient_allowed(current.repo, fresh, row)
                        )
                        or any(
                            teaches_group(
                                current.repo,
                                fresh,
                                UUID(group),
                                instant(row["starts_at"])
                                .astimezone(ZoneInfo(row["timezone"]))
                                .date(),
                            )
                            for group in row["target_group_ids"]
                        )
                    )
                )
                if not allowed:
                    continue
                if visible >= offset:
                    rows.append(row)
                    if len(rows) >= limit:
                        break
                visible += 1
            cursor += len(batch)
            if len(batch) < 100:
                break
        if not rows:
            return []
        users = current.repo.table("users")
        groups = current.repo.table("teaching_groups")
        people = current.repo.db.execute(
            select(
                users.c.id,
                users.c.display_name,
                users.c.first_name,
                users.c.last_name,
                users.c.username,
            ).where(users.c.id.in_({r["organizer_id"] for r in rows}))
        ).mappings()
        names = {
            person["id"]: person["display_name"]
            or " ".join(
                part for part in (person["first_name"], person["last_name"]) if part
            )
            or person["username"]
            for person in people
        }
        group_names = {
            group.id: group.name
            for group in current.repo.db.execute(
                select(groups.c.id, groups.c.name).where(
                    groups.c.id.in_(
                        {UUID(g) for row in rows for g in row["target_group_ids"]}
                    )
                )
            )
        }
        output = []
        for row in rows:
            day = instant(row["starts_at"]).astimezone(ZoneInfo(row["timezone"])).date()
            students = audience.students(row, day=day)
            visible_groups = []
            for group_text in row["target_group_ids"]:
                identity = UUID(group_text)
                if identity not in group_names:
                    continue
                if (
                    editable(fresh, row)
                    or teaches_group(current.repo, fresh, identity, day)
                    or bool(students & group_students(current.repo, identity, day))
                ):
                    visible_groups.append(
                        {"id": identity, "name": group_names[identity]}
                    )
            output.append(
                view(row)
                | {
                    "revision": row.get("_event_revision", record_revision(row)),
                    "organizer_name": names.get(row["organizer_id"]),
                    "target_groups": visible_groups,
                    "target_group_ids": [group["id"] for group in visible_groups],
                }
            )
        return output

    return current.transaction(actor, permission, read)


class ChangeEvent(RevisionCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset(
        {"target_group_ids", "audience_revision"}
    )
    title: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=20000)
    starts_at: datetime
    ends_at: datetime
    all_day: bool = False
    timezone: str = Field(default="Europe/Prague", max_length=100)
    location: str | None = Field(default=None, max_length=500)
    status: Literal["draft", "active", "cancelled"] | None = Field(
        default=None,
        description="Při vynechání nebo null se zachová současný stav události.",
    )
    target_group_ids: list[UUID] | None = Field(
        default=None, min_length=1, max_length=100
    )
    audience_revision: str | None = Field(
        default=None,
        max_length=128,
        description=(
            "Revize z náhledu příjemců; vyžaduje se při změně skupin "
            "nebo dne zveřejněné události. Lze ji použít i k obnovení příjemců."
        ),
    )


class AudiencePreviewRequest(DomainInput):
    target_group_ids: list[UUID] = Field(min_length=1, max_length=100)
    starts_at: datetime | None = None
    timezone: str | None = Field(default=None, min_length=1, max_length=100)


class AudiencePreview(DomainRead):
    event_revision: str
    audience_revision: str
    recipient_ids: list[UUID]
    added_recipient_ids: list[UUID]
    removed_recipient_ids: list[UUID]


def event_audience(
    repo: DomainRepository,
    actor: AccessContext,
    group_ids: list[UUID],
    starts_at: datetime,
    timezone: str,
) -> tuple[list[UUID], str]:
    require(
        len(group_ids) == len(set(group_ids)),
        "Skupina je uvedena vícekrát.",
        reason="calendar_group_duplicate",
    )
    require(
        starts_at.tzinfo is not None,
        "Čas musí obsahovat časové pásmo.",
        reason="calendar_interval_invalid",
    )
    try:
        zone = ZoneInfo(timezone)
    except (ZoneInfoNotFoundError, ValueError):
        require(
            False, "Neznámé časové pásmo události.", reason="calendar_timezone_invalid"
        )
        raise
    day = starts_at.astimezone(zone).date()
    recipients: set[UUID] = set()
    for group_id in group_ids:
        repo.one("teaching_groups", id=group_id)
        authorize(
            "calendar.manage" in actor.permissions
            or teaches_group(repo, actor, group_id, day),
            "Událost míří do cizí skupiny.",
        )
        recipients.update(group_students(repo, group_id, day))
    require(
        bool(recipients),
        "Událost musí mít známé příjemce.",
        reason="calendar_audience_empty",
    )
    ordered = sorted(recipients, key=str)
    return ordered, digest(
        {
            "groups": sorted(map(str, group_ids)),
            "date": day.isoformat(),
            "recipients": [str(i) for i in ordered],
        }
    )


@router.post("/events/{event_id}/audience-preview", response_model=AudiencePreview)
def audience_preview(
    event_id: UUID,
    payload: AudiencePreviewRequest,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "school_events", SchoolEvent, "calendar.write")

    def read(fresh: AccessContext) -> AudiencePreview:
        event = current.repo.one("school_events", id=event_id)
        authorize(editable(fresh, event), "Událost spravuje její pořadatel.")
        recipients, revision = event_audience(
            current.repo,
            fresh,
            payload.target_group_ids,
            payload.starts_at or event["starts_at"],
            payload.timezone or event["timezone"],
        )
        old = {UUID(identity) for identity in event["recipient_ids"]}
        new = set(recipients)
        return AudiencePreview(
            event_revision=record_revision(event),
            audience_revision=revision,
            recipient_ids=recipients,
            added_recipient_ids=sorted(new - old, key=str),
            removed_recipient_ids=sorted(old - new, key=str),
        )

    return current.transaction(actor, "calendar.write", read)


class PublishEvent(RevisionCommand):
    audience_revision: str = Field(min_length=1, max_length=128)


@router.post("/events/{event_id}/publish", response_model=EventRead)
def publish_event(
    event_id: UUID,
    payload: PublishEvent,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "school_events", SchoolEvent, "calendar.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(
            editable(fresh, current.repo.one("school_events", id=event_id)),
            "Událost spravuje její pořadatel.",
        )

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(SchoolEvent, {"id": event_id})
            old = entity.model_dump()
            check_revision(payload, old)
            require(
                entity.status == "draft",
                "Zveřejnit lze pouze koncept.",
                reason="calendar_event_not_draft",
            )
            recipients, audience_revision = event_audience(
                current.repo,
                fresh,
                [UUID(identity) for identity in entity.target_group_ids],
                entity.starts_at,
                entity.timezone,
            )
            if payload.audience_revision != audience_revision:
                reject(
                    "calendar_audience_stale",
                    "Příjemci se změnili; zkontroluj nový náhled.",
                    current_revision=audience_revision,
                )
            entity.recipient_ids = sorted(map(str, recipients))
            entity.status = "active"
            entity.updated_at = utcnow()
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "calendar.event_published", entity, old)
            emit(
                current.repo,
                key="calendar:published:" + str(entity.id),
                event_type="calendar.event_published",
                source_type="school_events",
                source_id=str(entity.id),
                parameters={"event_id": str(entity.id)},
                recipients=notification_recipients(current.repo, entity.model_dump()),
            )
            return EventRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo, fresh, payload, "calendar.publish", event_id, apply
        )

    return current.transaction(actor, "calendar.write", action)


@router.patch("/events/{event_id}", response_model=EventRead)
def change(
    event_id: UUID, payload: ChangeEvent, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "school_events", SchoolEvent, "calendar.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(
            editable(fresh, current.repo.one("school_events", id=event_id)),
            "Událost spravuje její pořadatel.",
        )

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(SchoolEvent, {"id": event_id})
            old = entity.model_dump()
            authorize(editable(fresh, old), "Událost spravuje její pořadatel.")
            check_revision(payload, old)
            run_hooks(
                "calendar.before_event_change",
                current.repo,
                fresh,
                old,
                payload.model_dump(),
            )
            status = entity.status if payload.status is None else payload.status
            require(
                (entity.status == "draft" and status == "draft")
                or (entity.status != "draft" and status in {"active", "cancelled"}),
                "Koncept se zveřejňuje samostatným příkazem.",
                reason="calendar_event_status_invalid",
            )
            occurrences = current.repo.rows(
                "school_event_occurrences", event_id=event_id
            )
            historical = bool(occurrences) and (
                instant(entity.starts_at) <= utcnow()
                or any(instant(row["starts_at"]) <= utcnow() for row in occurrences)
            )
            if historical:
                require(
                    all(
                        getattr(payload, field) == getattr(entity, field)
                        for field in (
                            "title",
                            "description",
                            "starts_at",
                            "ends_at",
                            "all_day",
                            "timezone",
                            "location",
                        )
                    )
                    and status == entity.status
                    and payload.audience_revision is None
                    and (
                        payload.target_group_ids is None
                        or {str(identity) for identity in payload.target_group_ids}
                        == set(entity.target_group_ids)
                    ),
                    "Historickou událost nelze přepsat; uprav budoucí výskyty.",
                    reason="calendar_event_history_immutable",
                )
            if status != "cancelled":
                require(
                    not any(
                        row["status"] == "scheduled"
                        and instant(row["starts_at"]) < instant(payload.ends_at)
                        and instant(payload.starts_at) < instant(row["ends_at"])
                        for row in occurrences
                    ),
                    "Událost se překrývá s vlastním výskytem.",
                    reason="calendar_occurrence_overlap",
                )
            validate(
                CreateEvent(
                    command_id=payload.command_id,
                    **payload.model_dump(
                        exclude={
                            "command_id",
                            "expected_revision",
                            "status",
                            "target_group_ids",
                            "audience_revision",
                        }
                    ),
                    target_group_ids=payload.target_group_ids
                    or [UUID(i) for i in entity.target_group_ids],
                )
            )
            previous_day = (
                instant(entity.starts_at).astimezone(ZoneInfo(entity.timezone)).date()
            )
            proposed_day = payload.starts_at.astimezone(
                ZoneInfo(payload.timezone)
            ).date()
            audience_changed = (
                payload.target_group_ids is not None
                or previous_day != proposed_day
                or payload.audience_revision is not None
            )
            if audience_changed:
                group_ids = payload.target_group_ids or [
                    UUID(identity) for identity in entity.target_group_ids
                ]
                recipients, audience_revision = event_audience(
                    current.repo,
                    fresh,
                    group_ids,
                    payload.starts_at,
                    payload.timezone,
                )
                requires_preview = (
                    entity.status != "draft" or payload.target_group_ids is not None
                )
                if (
                    requires_preview or payload.audience_revision is not None
                ) and payload.audience_revision != audience_revision:
                    reject(
                        "calendar_audience_stale",
                        "Příjemci se změnili; zkontroluj nový náhled.",
                        current_revision=audience_revision,
                    )
                entity.target_group_ids = sorted(map(str, group_ids))
                entity.recipient_ids = sorted(map(str, recipients))
            for key, value in payload.model_dump(
                exclude={
                    "command_id",
                    "expected_revision",
                    "target_group_ids",
                    "audience_revision",
                    "status",
                }
            ).items():
                setattr(entity, key, value)
            entity.status = status
            entity.updated_at = utcnow()
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "calendar.event_changed", entity, old)
            if audience_changed:
                from .registration import reconcile_waiting

                settings = current.repo.rows(
                    "event_registration_settings", event_id=entity.id
                )
                if settings:
                    reconcile_waiting(
                        current, fresh, entity.model_dump(), settings[0]["capacity"]
                    )
            if old["status"] != "draft" and audience_changed:
                for recipient, student, day, years in removed_notification_recipients(
                    current.repo, old, entity.model_dump()
                ):
                    emit(
                        current.repo,
                        key=(
                            f"calendar:removed:{payload.command_id}:"
                            f"{fresh.user.id}:{recipient}:{student}"
                        ),
                        event_type="calendar.audience_removed",
                        source_type="school_events",
                        source_id=str(entity.id),
                        parameters={
                            "event_id": str(entity.id),
                            "student_id": str(student),
                            "day": day.isoformat(),
                            "school_year_ids": list(map(str, years)),
                        },
                        recipients={recipient},
                    )
            if entity.status != "draft":
                emit(
                    current.repo,
                    key="calendar:changed:"
                    + str(fresh.user.id)
                    + ":"
                    + str(payload.command_id),
                    event_type="calendar.event_cancelled"
                    if entity.status == "cancelled"
                    else "calendar.event_changed",
                    source_type="school_events",
                    source_id=str(entity.id),
                    parameters={"event_id": str(entity.id)},
                    recipients=notification_recipients(
                        current.repo, entity.model_dump()
                    ),
                )
            return EventRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(current.repo, fresh, payload, "calendar.change", event_id, apply)

    return current.transaction(actor, "calendar.write", action)


def media_authorize(
    repo: DomainRepository,
    actor: AccessContext,
    source_type: str,
    source_id: UUID,
    write: bool,
) -> bool | None:
    if source_type != "school_events":
        return None
    rows = repo.rows("school_events", id=source_id)
    if not rows:
        return False
    return (
        editable(actor, rows[0])
        or not write
        and "calendar.read" in actor.permissions
        and rows[0]["status"] != "draft"
        and record_recipient_allowed(repo, actor, rows[0])
    )
