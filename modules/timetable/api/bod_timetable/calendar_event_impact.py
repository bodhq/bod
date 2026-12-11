from datetime import date, datetime, timedelta
from typing import Any, Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.services import authorize, instant, require
from bod_core.domain.workflows import audit, record_revision
from bod_core.media.router import permitted
from bod_core.modules import definitions
from bod_core.operations.service import IdempotentCommand, digest, execute, reject
from bod_core.users.models import utcnow
from bod_school.repository import RosterSnapshot
from fastapi import APIRouter, Depends, Query
from fastapi.encoders import jsonable_encoder
from pydantic import Field
from sqlalchemy import select

from .actions import service
from .extra_lessons import extra_row
from .models import CalendarTeachingImpact
from .repository import PlanningSnapshot, resolved_lessons

router = APIRouter(
    prefix="/timetable",
    tags=["timetable calendar impact"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


def before_event_change(
    repo: Any, actor: AccessContext, old: dict[str, Any], proposed: dict[str, Any]
) -> None:
    active = repo.rows(
        "timetable_calendar_impacts", event_id=old["id"], status="applied"
    )
    if not active:
        return
    target_groups = proposed.get("target_group_ids")
    require(
        instant(proposed["starts_at"]) == instant(old["starts_at"])
        and instant(proposed["ends_at"]) == instant(old["ends_at"])
        and proposed["timezone"] == old["timezone"]
        and proposed.get("status") in {None, old["status"]}
        and (
            target_groups is None
            or {str(value) for value in target_groups} == set(old["target_group_ids"])
        )
        and proposed.get("audience_revision") is None,
        "Před změnou termínu, příjemců nebo zrušením akce "
        "nejprve odvolejte její dopad do výuky.",
        reason="calendar_teaching_impact_active",
    )


class CalendarEventLessonImpact(DomainRead):
    timetable_entry_id: UUID
    lesson_occurrence_id: UUID | None
    scheduled_date: date
    starts_at: datetime
    ends_at: datetime
    group_id: UUID
    subject_id: UUID
    teacher_id: UUID
    room_id: UUID | None
    directly_targeted_group: bool
    student_ids: list[UUID] = Field(
        description=(
            "Žáci cílových skupin, kteří k datu hodiny patří také do její skupiny."
        )
    )


class CalendarEventExtraLessonImpact(DomainRead):
    extra_lesson_id: UUID
    starts_at: datetime
    ends_at: datetime
    group_id: UUID
    subject_id: UUID
    teacher_id: UUID
    room_id: UUID | None
    directly_targeted_group: bool
    student_ids: list[UUID]


class CalendarAttendanceImpact(DomainRead):
    lesson_occurrence_id: UUID | None = None
    extra_lesson_id: UUID | None = None
    entry_id: UUID | None = None
    attendance_count: int | None = None
    restricted: bool


class CalendarReservationImpact(DomainRead):
    reservation_id: UUID | None = None
    room_id: UUID
    restricted: bool


class CalendarEventTeachingImpact(DomainRead):
    event_id: UUID
    impact_revision: str = Field(description="Otisk náhledu; není potvrzením změny.")
    matching_scope: Literal["target_groups_and_their_students"] = (
        "target_groups_and_their_students"
    )
    audience_basis: Literal["group_membership_on_lesson_date"] = (
        "group_membership_on_lesson_date"
    )
    extra_lessons_included: Literal[True] = True
    timetable_coverage: Literal["complete", "incomplete"]
    uncovered_group_ids: list[UUID] = Field(default_factory=list)
    attendance_included: bool
    reservations_included: bool
    attendance: list[CalendarAttendanceImpact] = Field(default_factory=list)
    reservations: list[CalendarReservationImpact] = Field(default_factory=list)
    confirmation_available: bool = False
    total: int
    offset: int
    limit: int
    lessons: list[CalendarEventLessonImpact]
    extra_total: int
    extra_lessons: list[CalendarEventExtraLessonImpact] = Field(
        description="Samostatná stránka mimořádné výuky používá stejné offset a limit."
    )


class SelectedEventLesson(DomainInput):
    timetable_entry_id: UUID
    scheduled_date: date


class ApplyTeachingImpact(IdempotentCommand):
    expected_impact_revision: str = Field(pattern=r"^[0-9a-f]{64}$")
    lessons: list[SelectedEventLesson] = Field(default_factory=list, max_length=100)
    extra_lesson_ids: list[UUID] = Field(default_factory=list, max_length=100)
    reason: str = Field(min_length=1, max_length=1000)


class RevertTeachingImpact(IdempotentCommand):
    reason: str = Field(min_length=1, max_length=1000)


class AppliedTeachingChange(DomainRead):
    kind: Literal["lesson", "extra_lesson"]
    record_id: UUID


class TeachingImpactDecision(DomainRead):
    id: UUID
    event_id: UUID
    impact_revision: str
    reason: str
    status: Literal["applied", "reverted"]
    changes: list[AppliedTeachingChange]
    created_by: UUID
    created_at: datetime
    reverted_by: UUID | None
    reverted_at: datetime | None


def decision_view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {
        "changes": [
            {"kind": item["kind"], "record_id": item["record_id"]}
            for item in row["changes"]
        ]
    }


def calculate_impact(
    current: Any, fresh: AccessContext, event_id: UUID, offset: int, limit: int
) -> CalendarEventTeachingImpact:
    require("calendar" in definitions, "Modul kalendáře není dostupný.")
    event = current.repo.one("school_events", id=event_id)
    authorize(
        "calendar.manage" in fresh.permissions
        or (
            "calendar.write" in fresh.permissions
            and event["organizer_id"] == fresh.user.id
        ),
        "Náhled vyžaduje oprávnění spravovat událost.",
    )
    start, end = instant(event["starts_at"]), instant(event["ends_at"])
    require(
        start < end <= start + timedelta(days=31),
        "Náhled podporuje události dlouhé nejvýše 31 dní.",
        reason="calendar_teaching_impact_interval_invalid",
    )
    groups = {UUID(identity) for identity in event["target_group_ids"]}
    group_rows = [
        current.repo.one("teaching_groups", id=identity) for identity in groups
    ]
    year_ids = {row["school_year_id"] for row in group_rows}
    plans = {
        row["id"]: row
        for row in current.repo.rows("teaching_plans")
        if row["school_year_id"] in year_ids
    }
    versions = [
        row
        for row in current.repo.rows("timetable_versions")
        if row["teaching_plan_id"] in plans
        and row["status"] in {"published", "archived"}
        and not row.get("is_fully_replaced", False)
    ]
    roster = RosterSnapshot(current.repo)
    audience_by_day: dict[date, set[UUID]] = {}
    lessons: list[CalendarEventLessonImpact] = []
    for version in versions:
        zone = ZoneInfo(plans[version["teaching_plan_id"]]["timezone"])
        first = start.astimezone(zone).date()
        last = (end - timedelta(microseconds=1)).astimezone(zone).date()
        for row in resolved_lessons(
            current.repo,
            [version],
            date_from=first,
            date_to=last + timedelta(days=1),
        ):
            if not (
                instant(row["starts_at"]) < end and start < instant(row["ends_at"])
            ):
                continue
            day = row["starts_at"].date()
            if day not in audience_by_day:
                audience_by_day[day] = set().union(
                    *(roster.students(group_id, day) for group_id in groups)
                )
            affected = row["students"] & audience_by_day[day]
            directly_targeted = row["group_id"] in groups
            if not directly_targeted and not affected:
                continue
            lessons.append(
                CalendarEventLessonImpact(
                    timetable_entry_id=row["timetable_entry_id"],
                    lesson_occurrence_id=row["lesson_occurrence_id"],
                    scheduled_date=row["scheduled_date"],
                    starts_at=row["starts_at"],
                    ends_at=row["ends_at"],
                    group_id=row["group_id"],
                    subject_id=row["subject_id"],
                    teacher_id=row["teacher_id"],
                    room_id=row["room_id"],
                    directly_targeted_group=directly_targeted,
                    student_ids=sorted(affected, key=str),
                )
            )
    lessons.sort(key=lambda item: (item.starts_at, str(item.timetable_entry_id)))
    extras: list[CalendarEventExtraLessonImpact] = []
    extra_table = current.repo.table("timetable_extra_lessons")
    extra_rows = current.repo.db.execute(
        select(extra_table).where(
            extra_table.c.status == "published",
            extra_table.c.school_year_id.in_(year_ids),
            extra_table.c.starts_at < end,
            extra_table.c.ends_at > start,
        )
    ).mappings()
    for extra in extra_rows:
        row = extra_row(current.repo, dict(extra), roster=roster)
        day = row["starts_at"].date()
        if day not in audience_by_day:
            audience_by_day[day] = set().union(
                *(roster.students(group_id, day) for group_id in groups)
            )
        affected = row["students"] & audience_by_day[day]
        directly_targeted = row["group_id"] in groups
        if directly_targeted or affected:
            extras.append(
                CalendarEventExtraLessonImpact(
                    extra_lesson_id=row["id"],
                    starts_at=row["starts_at"],
                    ends_at=row["ends_at"],
                    group_id=row["group_id"],
                    subject_id=row["subject_id"],
                    teacher_id=row["teacher_id"],
                    room_id=row["room_id"],
                    directly_targeted_group=directly_targeted,
                    student_ids=sorted(affected, key=str),
                )
            )
    extras.sort(key=lambda item: (item.starts_at, str(item.extra_lesson_id)))
    all_lessons: list[CalendarEventLessonImpact | CalendarEventExtraLessonImpact] = [
        *lessons,
        *extras,
    ]
    coverage_days: set[date] = set()
    event_zone = ZoneInfo(event["timezone"])
    first_day = start.astimezone(event_zone).date()
    last_day = (end - timedelta(microseconds=1)).astimezone(event_zone).date()
    coverage_days.update(
        first_day + timedelta(days=index)
        for index in range((last_day - first_day).days + 1)
    )
    assignments = current.repo.rows("teaching_assignments")
    uncovered: set[UUID] = set()
    for group in group_rows:
        group_plan_ids = {
            row["teaching_plan_id"]
            for row in assignments
            if row["group_id"] == group["id"]
        }
        group_versions = [
            row for row in versions if row["teaching_plan_id"] in group_plan_ids
        ]
        year = current.repo.one("school_years", id=group["school_year_id"])
        if any(
            not (year["starts_on"] <= day < year["ends_on"])
            or not any(
                version["valid_from"] <= day
                and (version["valid_to"] is None or day < version["valid_to"])
                for version in group_versions
            )
            for day in coverage_days
        ):
            uncovered.add(group["id"])
    attendance: list[CalendarAttendanceImpact] = []
    attendance_inputs: list[dict[str, Any]] = []
    if "classbook" in definitions:
        occurrence_ids = {
            row.lesson_occurrence_id
            for row in lessons
            if row.lesson_occurrence_id is not None
        }
        extra_ids = {row.extra_lesson_id for row in extras}
        for entry in current.repo.rows("classbook_entries"):
            if (
                entry["lesson_occurrence_id"] not in occurrence_ids
                and entry["extra_lesson_id"] not in extra_ids
            ):
                continue
            can_read = permitted(
                current, fresh, "classbook_entries", entry["id"], False
            )
            can_count = "classbook.manage" in fresh.permissions or (
                fresh.context_type == "teacher"
                and "attendance.mark" in fresh.permissions
                and entry["actual_teacher_id"] == fresh.user.id
            )
            records = current.repo.rows(
                "attendance_records", classbook_entry_id=entry["id"]
            )
            attendance_inputs.append(
                {
                    "entry_id": entry["id"],
                    "updated_at": entry["updated_at"],
                    "records": sorted(
                        ((row["id"], row["updated_at"]) for row in records),
                        key=lambda pair: str(pair[0]),
                    ),
                }
            )
            attendance.append(
                CalendarAttendanceImpact(
                    lesson_occurrence_id=entry["lesson_occurrence_id"],
                    extra_lesson_id=entry["extra_lesson_id"],
                    entry_id=entry["id"] if can_read else None,
                    attendance_count=len(records) if can_count else None,
                    restricted=not (can_read and can_count),
                )
            )
    reservations: list[CalendarReservationImpact] = []
    reservation_inputs: list[dict[str, Any]] = []
    if "reservations" in definitions:
        rooms = {row.room_id for row in all_lessons if row.room_id is not None}
        resources = {
            row["id"]: row["room_id"]
            for row in current.repo.rows("reservable_resources")
            if row["room_id"] in rooms
        }
        for row in current.repo.rows("resource_reservations", status="active"):
            if (
                row["resource_id"] in resources
                and instant(row["starts_at"]) < end
                and start < instant(row["ends_at"])
            ):
                reservation_inputs.append(
                    {
                        "id": row["id"],
                        "resource_id": row["resource_id"],
                        "starts_at": row["starts_at"],
                        "ends_at": row["ends_at"],
                        "status": row["status"],
                    }
                )
                visible = permitted(
                    current, fresh, "resource_reservations", row["id"], False
                )
                reservations.append(
                    CalendarReservationImpact(
                        reservation_id=row["id"] if visible else None,
                        room_id=resources[row["resource_id"]],
                        restricted=not visible,
                    )
                )
    attendance.sort(
        key=lambda row: (
            str(row.lesson_occurrence_id or row.extra_lesson_id),
            str(row.entry_id or ""),
        )
    )
    reservations.sort(key=lambda row: (str(row.room_id), str(row.reservation_id or "")))
    revision = digest(
        {
            "event": event,
            "lessons": [row.model_dump(mode="json") for row in lessons],
            "extra_lessons": [row.model_dump(mode="json") for row in extras],
            "uncovered_groups": sorted(uncovered, key=str),
            "attendance": sorted(
                attendance_inputs, key=lambda row: str(row["entry_id"])
            ),
            "reservations": sorted(reservation_inputs, key=lambda row: str(row["id"])),
        }
    )
    return CalendarEventTeachingImpact(
        event_id=event_id,
        impact_revision=revision,
        timetable_coverage="incomplete" if uncovered else "complete",
        uncovered_group_ids=sorted(uncovered, key=str),
        attendance_included="classbook" in definitions,
        reservations_included="reservations" in definitions,
        attendance=attendance,
        reservations=reservations,
        confirmation_available=(
            event["status"] == "active"
            and not uncovered
            and "timetable.substitute" in fresh.permissions
            and not any(
                row["status"] == "applied"
                for row in current.repo.rows(
                    "timetable_calendar_impacts", event_id=event_id
                )
            )
            and any(
                row.directly_targeted_group and instant(row.starts_at) > utcnow()
                for row in all_lessons
            )
        ),
        total=len(lessons),
        offset=offset,
        limit=limit,
        lessons=lessons[offset : offset + limit],
        extra_total=len(extras),
        extra_lessons=extras[offset : offset + limit],
    )


@router.get(
    "/calendar-events/{event_id}/teaching-impact",
    response_model=CalendarEventTeachingImpact,
)
def calendar_event_teaching_impact(
    event_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, "timetable_versions")

    def read(fresh: AccessContext) -> CalendarEventTeachingImpact:
        return calculate_impact(current, fresh, event_id, offset, limit)

    permission = (
        "timetable.edit"
        if "timetable.edit" in actor.permissions
        else "timetable.substitute"
    )
    return current.transaction(actor, permission, read)


@router.post(
    "/calendar-events/{event_id}/teaching-impact/apply",
    response_model=TeachingImpactDecision,
    status_code=201,
)
def apply_event_teaching_impact(
    event_id: UUID,
    payload: ApplyTeachingImpact,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "timetable_versions")

    def action(fresh: AccessContext) -> dict[str, Any]:
        calculate_impact(current, fresh, event_id, 0, 1)

        def apply() -> dict[str, Any]:
            from bod_core.modules import hook_results

            from .models import ExtraLessonDecisions, ExtraLessonRequests
            from .schemas import LessonChangesCreate
            from .substitution import BatchLessonChanges, persist_changes

            preview = calculate_impact(current, fresh, event_id, 0, 10000)
            if preview.impact_revision != payload.expected_impact_revision:
                reject(
                    "calendar_teaching_impact_stale",
                    "Podklady akce nebo výuky se změnily.",
                    current_revision=preview.impact_revision,
                )
            require(
                preview.confirmation_available,
                "Dopad nelze nyní potvrdit.",
                reason="calendar_teaching_impact_unavailable",
            )
            require(
                preview.total <= 10000 and preview.extra_total <= 10000,
                "Rozsah dopadu je příliš velký.",
            )
            selected = {
                (row.timetable_entry_id, row.scheduled_date) for row in payload.lessons
            }
            extras = set(payload.extra_lesson_ids)
            require(
                len(selected) == len(payload.lessons)
                and len(extras) == len(payload.extra_lesson_ids)
                and 0 < len(selected) + len(extras) <= 100,
                "Vyberte různé hodiny v rozsahu nejvýše 100.",
                reason="calendar_teaching_impact_selection_invalid",
            )
            available = {
                (row.timetable_entry_id, row.scheduled_date): row
                for row in preview.lessons
            }
            extra_available = {
                row.extra_lesson_id: row for row in preview.extra_lessons
            }
            require(
                selected <= set(available) and extras <= set(extra_available),
                "Výběr obsahuje hodinu mimo náhled.",
                reason="calendar_teaching_impact_selection_invalid",
            )
            require(
                all(
                    available[key].directly_targeted_group
                    and instant(available[key].starts_at) > utcnow()
                    for key in selected
                )
                and all(
                    extra_available[key].directly_targeted_group
                    and instant(extra_available[key].starts_at) > utcnow()
                    for key in extras
                ),
                "Zrušit lze pouze budoucí výuku přímo cílových skupin.",
                reason="calendar_teaching_impact_scope_invalid",
            )
            if extras:
                current.access.require(fresh, "timetable.extra.review")
            for identity in extras:
                if "classbook" in definitions:
                    require(
                        not current.repo.rows(
                            "classbook_entries", extra_lesson_id=identity
                        ),
                        "Mimořádná výuka již má zápis v třídnici.",
                        reason="calendar_teaching_impact_classbook_conflict",
                    )
            changes = []
            old_by_occurrence: dict[UUID, dict[str, Any] | None] = {}
            requested: list[LessonChangesCreate] = []
            for key in sorted(selected, key=lambda value: (str(value[0]), value[1])):
                lesson = available[key]
                occurrence_id = lesson.lesson_occurrence_id
                if occurrence_id is None:
                    resolved = hook_results(
                        "school.resolve_lesson_reference",
                        current.repo,
                        fresh,
                        {"group_id": lesson.group_id, "subject_id": lesson.subject_id},
                        None,
                        lesson.timetable_entry_id,
                        lesson.scheduled_date,
                    )
                    require(
                        len(resolved) == 1 and isinstance(resolved[0], UUID),
                        "Hodinu nelze připravit.",
                    )
                    occurrence_id = resolved[0]
                old = current.repo.rows(
                    "lesson_changes", lesson_occurrence_id=occurrence_id
                )
                old_by_occurrence[occurrence_id] = old[0] if old else None
                requested.append(
                    LessonChangesCreate(
                        lesson_occurrence_id=occurrence_id,
                        change_type="cancelled",
                        note="Školní akce.",
                    )
                )
            if requested:
                snapshot = PlanningSnapshot(current.repo)
                result = persist_changes(
                    current,
                    fresh,
                    snapshot,
                    BatchLessonChanges(
                        command_id=payload.command_id,
                        expected_revision=snapshot.revision(),
                        changes=requested,
                    ),
                )
                for item in result.changes:
                    row = current.repo.one("lesson_changes", id=item.id)
                    changes.append(
                        {
                            "kind": "lesson",
                            "record_id": item.lesson_occurrence_id,
                            "change_id": item.id,
                            "before": old_by_occurrence[item.lesson_occurrence_id],
                            "after_revision": record_revision(row),
                        }
                    )
            for identity in sorted(extras, key=str):
                entity = current.repo.entity(ExtraLessonRequests, {"id": identity})
                before = entity.model_dump()
                require(
                    entity.status == "published"
                    and instant(entity.starts_at) > utcnow(),
                    "Mimořádná výuka již není dostupná.",
                )
                (
                    entity.status,
                    entity.decided_by,
                    entity.decided_at,
                    entity.decision_note,
                ) = "cancelled", fresh.user.id, utcnow(), "Školní akce."
                current.repo.add(entity)
                current.repo.add(
                    ExtraLessonDecisions(
                        extra_lesson_id=identity,
                        actor_id=fresh.user.id,
                        decision="cancel",
                        note="Školní akce.",
                        created_at=entity.decided_at,
                    )
                )
                current.repo.flush()
                current.access.repo.audit(
                    fresh,
                    "timetable.extra_lesson_decided",
                    "timetable_extra_lessons",
                    str(identity),
                    before={"status": before["status"]},
                    after={"status": "cancelled"},
                    operation="updated",
                )
                changes.append(
                    {
                        "kind": "extra_lesson",
                        "record_id": identity,
                        "before": before,
                        "after_revision": record_revision(entity.model_dump()),
                    }
                )
            decision = CalendarTeachingImpact(
                event_id=event_id,
                impact_revision=preview.impact_revision,
                reason=payload.reason,
                changes=jsonable_encoder(changes),
                created_by=fresh.user.id,
            )
            current.repo.add(decision)
            current.repo.flush()
            audit(current, fresh, "timetable.calendar_impact_applied", decision)
            return TeachingImpactDecision.model_validate(
                decision_view(decision.model_dump())
            ).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "timetable.calendar_impact_apply",
            event_id,
            apply,
        )

    return current.transaction(actor, "timetable.substitute", action)


@router.get(
    "/calendar-events/{event_id}/teaching-impact/decisions",
    response_model=list[TeachingImpactDecision],
)
def list_event_teaching_impacts(
    event_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, "timetable_versions")

    def read(fresh: AccessContext) -> list[TeachingImpactDecision]:
        calculate_impact(current, fresh, event_id, 0, 1)
        table = current.repo.table("timetable_calendar_impacts")
        rows = current.repo.db.execute(
            select(table)
            .where(table.c.event_id == event_id)
            .order_by(table.c.created_at.desc(), table.c.id)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [
            TeachingImpactDecision.model_validate(decision_view(dict(row)))
            for row in rows
        ]

    return current.transaction(actor, "timetable.substitute", read)


@router.post(
    "/calendar-events/{event_id}/teaching-impact/{impact_id}/revert",
    response_model=TeachingImpactDecision,
)
def revert_event_teaching_impact(
    event_id: UUID,
    impact_id: UUID,
    payload: RevertTeachingImpact,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "timetable_versions")

    def action(fresh: AccessContext) -> dict[str, Any]:
        calculate_impact(current, fresh, event_id, 0, 1)

        def apply() -> dict[str, Any]:
            from .extra_lessons import extra_findings
            from .models import ExtraLessonDecisions, ExtraLessonRequests, LessonChanges
            from .resources import RESOURCES
            from .schemas import LessonChangesCreate
            from .services import TimetableService

            decision = current.repo.entity(CalendarTeachingImpact, {"id": impact_id})
            before_decision = decision.model_dump(mode="json")
            require(
                decision.event_id == event_id and decision.status == "applied",
                "Dopad již není aktivní.",
                reason="calendar_teaching_impact_not_active",
            )
            extras = [
                item for item in decision.changes if item["kind"] == "extra_lesson"
            ]
            if extras:
                current.access.require(fresh, "timetable.extra.review")
            changes_service = TimetableService(
                current.repo.db,
                next(item for item in RESOURCES if item.name == "lesson_changes"),
            )
            prepared: list[tuple[Any, dict[str, Any], dict[str, Any] | None]] = []
            for item in decision.changes:
                identity = UUID(str(item["record_id"]))
                if item["kind"] == "lesson":
                    entity = current.repo.entity(
                        LessonChanges, {"id": UUID(str(item["change_id"]))}
                    )
                    current_row = entity.model_dump()
                    if record_revision(current_row) != item["after_revision"]:
                        reject(
                            "calendar_teaching_impact_conflict",
                            "Změna hodiny byla mezitím upravena.",
                        )
                    original = item["before"]
                    if original is None:
                        changes_service.validate_delete(current_row, fresh)
                        prepared.append((entity, current_row, None))
                    else:
                        values = {
                            key: original[key]
                            for key in LessonChangesCreate.model_fields
                        }
                        restored = LessonChangesCreate.model_validate(
                            values
                        ).model_dump()
                        changes_service.validate_change(restored, current_row)
                        prepared.append((entity, current_row, restored))
                else:
                    extra_entity = current.repo.entity(
                        ExtraLessonRequests, {"id": identity}
                    )
                    if (
                        record_revision(extra_entity.model_dump())
                        != item["after_revision"]
                    ):
                        reject(
                            "calendar_teaching_impact_conflict",
                            "Mimořádná výuka byla mezitím upravena.",
                        )
                    require(
                        extra_entity.status == "cancelled"
                        and instant(extra_entity.starts_at) > utcnow(),
                        "Mimořádnou výuku již nelze obnovit.",
                        reason="calendar_teaching_impact_conflict",
                    )
                    if "classbook" in definitions:
                        require(
                            not current.repo.rows(
                                "classbook_entries", extra_lesson_id=identity
                            ),
                            "Mimořádná výuka má zápis v třídnici.",
                        )
            written = []
            for change_entity, current_row, restored_change in prepared:
                if restored_change is None:
                    changes_service.audit(fresh, change_entity, "deleted", current_row)
                    current.repo.remove(change_entity)
                    current.repo.flush()
                    written.append((None, current_row))
                else:
                    for field, value in restored_change.items():
                        setattr(change_entity, field, value)
                    change_entity.updated_by, change_entity.updated_at = (
                        fresh.user.id,
                        utcnow(),
                    )
                    current.repo.add(change_entity)
                    current.repo.flush()
                    changes_service.audit(fresh, change_entity, "updated", current_row)
                    written.append((change_entity.model_dump(), current_row))
            for item in extras:
                identity = UUID(str(item["record_id"]))
                extra_entity = current.repo.entity(
                    ExtraLessonRequests, {"id": identity}
                )
                old = extra_entity.model_dump()
                findings = extra_findings(
                    PlanningSnapshot(current.repo), old | {"status": "published"}
                )
                require(
                    not findings,
                    "Mimořádnou výuku nelze obnovit kvůli kolizi.",
                    reason="calendar_teaching_impact_conflict",
                )
                (
                    extra_entity.status,
                    extra_entity.decided_by,
                    extra_entity.decided_at,
                    extra_entity.decision_note,
                ) = "published", fresh.user.id, utcnow(), payload.reason
                current.repo.add(extra_entity)
                current.repo.add(
                    ExtraLessonDecisions(
                        extra_lesson_id=identity,
                        actor_id=fresh.user.id,
                        decision="publish",
                        note=payload.reason,
                        created_at=extra_entity.decided_at,
                    )
                )
                current.repo.flush()
                current.access.repo.audit(
                    fresh,
                    "timetable.extra_lesson_decided",
                    "timetable_extra_lessons",
                    str(identity),
                    before={"status": old["status"]},
                    after={"status": "published"},
                    operation="updated",
                )
            for new, old in written:
                changes_service.after_write(new, old, fresh)
            decision.status, decision.reverted_by, decision.reverted_at = (
                "reverted",
                fresh.user.id,
                utcnow(),
            )
            current.repo.add(decision)
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "timetable.calendar_impact_reverted",
                "timetable_calendar_impacts",
                str(decision.id),
                before=before_decision,
                after=decision.model_dump(mode="json")
                | {"revert_reason": payload.reason},
                operation="updated",
            )
            return TeachingImpactDecision.model_validate(
                decision_view(decision.model_dump())
            ).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "timetable.calendar_impact_revert",
            impact_id,
            apply,
        )

    return current.transaction(actor, "timetable.substitute", action)
