import hashlib
import logging
import secrets
from dataclasses import replace
from datetime import date, datetime, timedelta
from typing import Annotated, Any
from urllib.parse import unquote, urlsplit, urlunsplit
from uuid import UUID

from bod_core.access.repository import AccessError
from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.auth.models import AuthSession
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.services import authorize, instant, require
from bod_core.operations.configuration import school_zone
from bod_core.users.models import utcnow
from bod_school.parent_access import ParentAccessSnapshot
from bod_school.repository import RosterSnapshot
from fastapi import APIRouter, Depends, Header, Request, Response
from fastapi.security import HTTPBasic, HTTPBasicCredentials
from pydantic import Field
from sqlalchemy import or_, select, text

from .icalendar import CalendarEvent, render_calendar
from .models import CalendarSubscriptions
from .planning_router import service
from .repository import resolved_lessons


class CalendarAccessLogFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        message = record.getMessage()
        return "/timetable/calendar-feed" not in unquote(unquote(message))


logging.getLogger("uvicorn.access").addFilter(CalendarAccessLogFilter())

router = APIRouter(
    prefix="/timetable", tags=["personal calendars"], responses=ERROR_RESPONSES
)

CALENDAR_RESPONSES: dict[int | str, dict[str, Any]] = {
    200: {
        "content": {"text/calendar": {"schema": {"type": "string", "format": "binary"}}}
    },
    304: {"description": "Kalendář se nezměnil."},
}
calendar_auth = HTTPBasic(auto_error=False)


class SubscriptionCreate(DomainInput):
    student_id: UUID | None = None


class SubscriptionRead(DomainRead):
    id: UUID
    student_id: UUID | None
    role_code: str
    created_at: datetime
    revoked_at: datetime | None


class SubscriptionCreated(SubscriptionRead):
    url: str = Field(
        description="Tajná adresa odběru s HTTP Basic; zobrazí se pouze při vytvoření."
    )


def personal_scope(
    current: Any, actor: AccessContext, student_id: UUID | None
) -> UUID | None:
    require(
        actor.context_type in {"teacher", "student", "parent"},
        "Odběr je dostupný pro osobní rozvrh.",
    )
    if actor.context_type == "teacher":
        require(student_id is None, "Učitel může vytvořit odběr vlastní výuky.")
        return None
    if actor.context_type == "student":
        authorize(student_id in {None, actor.user.id}, "Odběr patří jinému žákovi.")
        return actor.user.id
    require(student_id is not None, "Vyber dítě.")
    authorize(
        student_id in ParentAccessSnapshot(current.repo, actor.user.id).students(),
        "Nemáš přístup k rozvrhu dítěte.",
    )
    return student_id


@router.post(
    "/calendar-subscriptions",
    response_model=SubscriptionCreated,
    status_code=201,
    dependencies=[Depends(mutation_guard), Depends(no_store)],
)
def create_subscription(
    payload: SubscriptionCreate,
    request: Request,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session)

    def action(fresh: AccessContext) -> dict[str, Any]:
        target = personal_scope(current, fresh, payload.student_id)
        require(fresh.active_role_code is not None, "Vyber aktivní roli.")
        token = secrets.token_urlsafe(32)
        entity = CalendarSubscriptions(
            owner_id=fresh.user.id,
            student_id=target,
            role_code=fresh.active_role_code,
            token_hash=hashlib.sha256(token.encode("ascii")).hexdigest(),
        )
        current.repo.add(entity)
        current.repo.flush()
        current.access.repo.audit(
            fresh,
            "timetable.calendar_subscription_created",
            "timetable_calendar_subscriptions",
            str(entity.id),
            after={"student_id": str(target) if target else None},
            operation="created",
        )
        url = urlsplit(str(request.url_for("calendar_subscription_feed")))
        secret_url = urlunsplit(
            (url.scheme, f"{token}:@{url.netloc}", url.path, url.query, url.fragment)
        )
        return entity.model_dump(exclude={"token_hash"}) | {"url": secret_url}

    return current.transaction(actor, "timetable.read", action)


@router.get(
    "/calendar-subscriptions",
    response_model=list[SubscriptionRead],
    dependencies=[Depends(no_store)],
)
def list_subscriptions(actor: CurrentContextDep, session: SessionDep) -> object:
    current = service(session, readonly=True)
    return current.transaction(
        actor,
        "profile.self.read",
        lambda fresh: current.repo.rows(
            "timetable_calendar_subscriptions", owner_id=fresh.user.id
        ),
    )


@router.delete(
    "/calendar-subscriptions/{subscription_id}",
    status_code=204,
    dependencies=[Depends(mutation_guard), Depends(no_store)],
)
def revoke_subscription(
    subscription_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> Response:
    current = service(session)

    def action(fresh: AccessContext) -> None:
        entity = current.repo.entity(CalendarSubscriptions, {"id": subscription_id})
        authorize(entity.owner_id == fresh.user.id, "Odběr patří jinému uživateli.")
        if entity.revoked_at is None:
            entity.revoked_at = utcnow()
            current.repo.add(entity)
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "timetable.calendar_subscription_revoked",
                "timetable_calendar_subscriptions",
                str(entity.id),
                operation="updated",
            )

    current.transaction(actor, "profile.self.read", action)
    return Response(status_code=204)


def calendar_content(
    current: Any, actor: AccessContext, student_id: UUID | None, start: date, end: date
) -> bytes:
    if current.repo.db.get_bind().dialect.name == "postgresql":
        current.repo.db.execute(text("SELECT pg_advisory_xact_lock_shared(7463812043)"))
    require(start < end <= start + timedelta(days=93), "Rozsah musí mít 1 až 93 dní.")
    target = personal_scope(current, actor, student_id)
    plans = {p["id"]: p for p in current.repo.rows("teaching_plans")}
    years = {y["id"]: y for y in current.repo.rows("school_years")}
    versions = {
        v["id"]: v
        for v in current.repo.rows("timetable_versions")
        if v["status"] in {"published", "archived"}
        and years[plans[v["teaching_plan_id"]]["school_year_id"]]["starts_on"] < end
        and years[plans[v["teaching_plan_id"]]["school_year_id"]]["ends_on"] > start
    }
    groups = {r["id"]: r for r in current.repo.rows("teaching_groups")}
    subjects = {r["id"]: r for r in current.repo.rows("subjects")}
    rooms = {r["id"]: r for r in current.repo.rows("rooms")}
    occurrences = {r["id"]: r for r in current.repo.rows("lesson_occurrences")}
    entries = {r["id"]: r for r in current.repo.rows("timetable_entries")}
    calendar_origins: dict[UUID, UUID] = {}
    for origin in current.repo.rows(
        "timetable_origins", entity_type="timetable_entries"
    ):
        copied = entries.get(origin["copy_id"])
        source = entries.get(origin["source_id"])
        if not copied or not source:
            continue
        copied_version = versions.get(copied["timetable_version_id"])
        source_version = versions.get(source["timetable_version_id"])
        if not copied_version or not source_version:
            continue
        if copied_version["teaching_plan_id"] != source_version["teaching_plan_id"]:
            continue
        if all(
            copied[key] == source[key]
            for key in (
                "teaching_assignment_id",
                "cycle_week_id",
                "day_of_week",
                "time_slot_id",
                "room_id",
            )
        ):
            calendar_origins[copied["id"]] = source["id"]

    def calendar_identity(entry_id: UUID) -> UUID:
        visited: set[UUID] = set()
        while entry_id in calendar_origins and entry_id not in visited:
            visited.add(entry_id)
            entry_id = calendar_origins[entry_id]
        return entry_id

    revisions = {
        (r["entity_type"], r["entity_id"]): r
        for r in current.repo.rows("timetable_calendar_revisions")
    }
    parent = (
        ParentAccessSnapshot(current.repo, actor.user.id)
        if actor.context_type == "parent"
        else None
    )
    audit = current.repo.table("audit_events")
    previous_teaching: set[UUID] = set()
    if actor.context_type == "teacher":
        before_teacher = audit.c.before_data["replacement_teacher_id"].astext
        after_teacher = audit.c.after_data["replacement_teacher_id"].astext
        before_occurrence = audit.c.before_data["lesson_occurrence_id"].astext
        after_occurrence = audit.c.after_data["lesson_occurrence_id"].astext
        for before_id, after_id in current.repo.db.execute(
            select(before_occurrence, after_occurrence).where(
                audit.c.entity_type == "lesson_changes",
                or_(
                    before_teacher == str(actor.user.id),
                    after_teacher == str(actor.user.id),
                ),
            )
        ):
            identity = after_id or before_id
            if identity:
                previous_teaching.add(UUID(identity))

    def visible(row: dict[str, Any]) -> tuple[bool, bool]:
        if actor.context_type == "teacher":
            own = (
                actor.user.id in {row["teacher_id"], row["original_teacher_id"]}
                or actor.user.id in row["historical_teacher_ids"]
                or row["lesson_occurrence_id"] in previous_teaching
            )
            return own, row["change_type"] == "cancelled" or row[
                "teacher_id"
            ] != actor.user.id
        if target not in row["students"]:
            return False, False
        if parent:
            year_id = plans[versions[row["timetable_version_id"]]["teaching_plan_id"]][
                "school_year_id"
            ]
            if target not in parent.students(
                day=row["starts_at"].date(), school_year_id=year_id
            ):
                return False, False
        return True, row["change_type"] == "cancelled"

    def event(row: dict[str, Any], *, cancelled: bool) -> CalendarEvent | None:
        permitted, personal_cancel = visible(row)
        if not permitted:
            return None
        identity_date = (
            occurrences[row["lesson_occurrence_id"]]["scheduled_date"]
            if row["lesson_occurrence_id"]
            else row["scheduled_date"]
        )
        if not (
            start <= row["scheduled_date"] < end
            or start <= row["starts_at"].date() < end
            or start <= identity_date < end
        ):
            return None
        version = versions[row["timetable_version_id"]]
        keys = [
            ("timetable_versions", version["id"]),
            ("teaching_groups", row["group_id"]),
            ("subjects", row["subject_id"]),
        ]
        if row["lesson_occurrence_id"]:
            keys.append(("lesson_occurrences", row["lesson_occurrence_id"]))
        if row["room_id"]:
            keys.append(("rooms", row["room_id"]))
        relevant = [revisions[key] for key in keys if key in revisions]
        sequence = max((item["sequence"] for item in relevant), default=0)
        modified = max(
            [
                instant(version["published_at"]),
                *(instant(item["changed_at"]) for item in relevant),
            ]
        )
        is_cancelled = cancelled or personal_cancel
        use_original = (
            actor.context_type == "teacher"
            and personal_cancel
            and row["change_type"] != "cancelled"
        )
        return CalendarEvent(
            timetable_entry_id=calendar_identity(
                occurrences[row["lesson_occurrence_id"]]["timetable_entry_id"]
                if row["lesson_occurrence_id"]
                else row["timetable_entry_id"]
            ),
            scheduled_date=identity_date,
            starts_at=row["original_starts_at"] if use_original else row["starts_at"],
            ends_at=row["original_ends_at"] if use_original else row["ends_at"],
            last_modified=modified,
            sequence=sequence,
            summary=subjects[row["subject_id"]]["name"]
            + " - "
            + groups[row["group_id"]]["name"],
            location=(
                rooms[row["room_id"]]["name"]
                if row["room_id"] and not personal_cancel
                else None
            ),
            cancelled=is_cancelled,
        )

    events: dict[tuple[UUID, date], CalendarEvent] = {}
    for row in resolved_lessons(
        current.repo, list(versions.values()), include_cancelled=True
    ):
        item = event(row, cancelled=False)
        if item:
            events[(item.timetable_entry_id, item.scheduled_date)] = item
    if versions:
        query = select(audit.c.before_data, audit.c.after_data).where(
            audit.c.entity_type == "timetable_versions",
            audit.c.entity_id.in_([str(identity) for identity in versions]),
            audit.c.before_data["status"].astext == "published",
            audit.c.after_data["status"].astext == "archived",
        )
        for before, after in current.repo.db.execute(query):
            identity = UUID(after["id"])
            cutoff = date.fromisoformat(
                after["valid_from"]
                if after.get("is_fully_replaced", False)
                else after["valid_to"]
            )
            old_end = (
                date.fromisoformat(before["valid_to"]) if before["valid_to"] else None
            )
            historical = versions[identity] | {
                "valid_to": old_end,
                "is_fully_replaced": False,
            }
            for row in resolved_lessons(
                current.repo, [historical], include_cancelled=True
            ):
                if row["scheduled_date"] < cutoff:
                    continue
                item = event(row, cancelled=True)
                if item:
                    events.setdefault(
                        (item.timetable_entry_id, item.scheduled_date), item
                    )
    roster = RosterSnapshot(current.repo)
    zone = school_zone(current.repo)
    for extra in current.repo.rows("timetable_extra_lessons"):
        if extra["status"] not in {"published", "cancelled"}:
            continue
        day = instant(extra["starts_at"]).astimezone(zone).date()
        if not start <= day < end:
            continue
        if actor.context_type == "teacher":
            permitted = extra["teacher_id"] == actor.user.id
        else:
            permitted = target in roster.students(extra["group_id"], day)
            if permitted and parent:
                permitted = target in parent.students(
                    day=day, school_year_id=extra["school_year_id"]
                )
        if not permitted:
            continue
        keys = [
            ("timetable_extra_lessons", extra["id"]),
            ("teaching_groups", extra["group_id"]),
            ("subjects", extra["subject_id"]),
        ]
        if extra["room_id"]:
            keys.append(("rooms", extra["room_id"]))
        relevant = [revisions[key] for key in keys if key in revisions]
        item = CalendarEvent(
            timetable_entry_id=extra["id"],
            scheduled_date=day,
            starts_at=extra["starts_at"],
            ends_at=extra["ends_at"],
            last_modified=max(
                [
                    instant(extra["created_at"]),
                    *(instant(row["changed_at"]) for row in relevant),
                ]
            ),
            sequence=max((row["sequence"] for row in relevant), default=0),
            summary=subjects[extra["subject_id"]]["name"]
            + " - "
            + groups[extra["group_id"]]["name"],
            location=rooms[extra["room_id"]]["name"] if extra["room_id"] else None,
            cancelled=extra["status"] == "cancelled",
        )
        events[(item.timetable_entry_id, item.scheduled_date)] = item
    return render_calendar(list(events.values()))


def calendar_response(
    content: bytes, if_none_match: str | None, *, attachment: bool = False
) -> Response:
    etag = '"' + hashlib.sha256(content).hexdigest() + '"'
    headers = {
        "ETag": etag,
        "Cache-Control": "private, no-cache",
        "X-Content-Type-Options": "nosniff",
    }
    if attachment:
        headers["Content-Disposition"] = 'attachment; filename="timetable.ics"'
    if if_none_match and any(
        tag.strip().removeprefix("W/") in {etag, "*"}
        for tag in if_none_match.split(",")
    ):
        return Response(status_code=304, headers=headers)
    return Response(content=content, media_type="text/calendar", headers=headers)


@router.get(
    "/calendar-export.ics",
    dependencies=[Depends(no_store)],
    response_class=Response,
    responses=CALENDAR_RESPONSES,
)
def calendar_export(
    actor: CurrentContextDep,
    session: SessionDep,
    date_from: date,
    date_to: date,
    student_id: UUID | None = None,
    if_none_match: str | None = Header(default=None),
) -> Response:
    current = service(session, readonly=True)
    content = current.transaction(
        actor,
        "timetable.read",
        lambda fresh: calendar_content(current, fresh, student_id, date_from, date_to),
    )
    return calendar_response(content, if_none_match, attachment=True)


@router.get(
    "/calendar-feed.ics",
    name="calendar_subscription_feed",
    response_class=Response,
    responses=CALENDAR_RESPONSES,
)
def calendar_subscription_feed(
    session: SessionDep,
    credentials: Annotated[HTTPBasicCredentials | None, Depends(calendar_auth)],
    if_none_match: str | None = Header(default=None),
) -> Response:
    if credentials is None or credentials.password:
        raise AccessError("not_found", "Odběr není dostupný.")
    token = credentials.username
    if len(token) != 43 or not all(
        c.isascii() and (c.isalnum() or c in "-_") for c in token
    ):
        raise AccessError("not_found", "Odběr není dostupný.")
    current = service(session, readonly=True)
    try:
        current.access.repo.lock_authorization()
        current.repo.lock_school(shared=True)
        hashed = hashlib.sha256(token.encode("ascii")).hexdigest()
        rows = current.repo.rows("timetable_calendar_subscriptions", token_hash=hashed)
        if not rows or rows[0]["revoked_at"] is not None:
            raise AccessError("not_found", "Odběr není dostupný.")
        subscription = rows[0]
        user = current.access.repo.user(subscription["owner_id"])
        if not user.is_active:
            raise AccessError("not_found", "Odběr není dostupný.")
        synthetic = AuthSession.model_construct(
            user_id=user.id, active_role_code=subscription["role_code"]
        )
        actor = current.access.context(user, synthetic)
        current.access.require(actor, "timetable.read")
        actor = replace(actor, permissions={"timetable.read"})
        today = utcnow().astimezone(school_zone(current.repo)).date()
        content = calendar_content(
            current,
            actor,
            subscription["student_id"],
            today - timedelta(days=30),
            today + timedelta(days=63),
        )
        current.repo.commit()
        return calendar_response(content, if_none_match)
    except Exception:
        current.repo.rollback()
        raise
