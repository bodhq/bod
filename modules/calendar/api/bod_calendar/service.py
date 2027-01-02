from datetime import date, datetime, time, timedelta
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import authorize, instant, require
from bod_core.domain.workflows import record_revision
from bod_core.modules import table_available
from bod_core.operations.service import digest
from bod_school.audiences import record_recipient_allowed, teaches_group
from bod_school.repository import group_students
from sqlalchemy import select

from .intervals import actual_intervals, audience_day
from .schemas import CreateEvent, TeachingContext


def timetable_change_impacts(
    repo: DomainRepository,
    before: list[dict[str, Any]],
    after: list[dict[str, Any]],
    actor: AccessContext | None,
) -> list[dict[str, Any]]:
    events = actual_intervals(repo, repo.rows("school_events", status="active"))
    result: dict[tuple[UUID, UUID, UUID | None], dict[str, Any]] = {}
    for lesson in [*before, *after]:
        if lesson["change_type"] == "cancelled":
            continue
        for event in events:
            if not (
                instant(event["starts_at"]) < instant(lesson["ends_at"])
                and instant(lesson["starts_at"]) < instant(event["ends_at"])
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
            key = (lesson["lesson_occurrence_id"], event["id"], event["occurrence_id"])
            result[key] = {
                "occurrence_id": key[0],
                "source_type": "school_events",
                "source_id": key[1],
                "source_occurrence_id": key[2],
                "source_title": event.get("title"),
                "source_starts_at": event["starts_at"],
                "source_ends_at": event["ends_at"],
                "disposition": "review",
                "blocking": False,
            }
    return list(result.values())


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


def check_source_day(
    repo: DomainRepository, teaching: dict[str, Any] | None, group_ids: list[UUID]
) -> None:
    if not teaching or not teaching.get("source_date"):
        return
    day = date.fromisoformat(teaching["source_date"])
    groups = repo.table("teaching_groups")
    years = repo.table("school_years")
    covered = (
        select(groups.c.id)
        .join(years, groups.c.school_year_id == years.c.id)
        .where(
            groups.c.id.in_(group_ids), years.c.starts_on <= day, day < years.c.ends_on
        )
    )
    require(
        set(repo.db.scalars(covered)) == set(group_ids),
        "Zdrojový den musí patřit do školního roku všech cílových skupin.",
        reason="calendar_source_date_outside_school_year",
        context={"field": "source_date"},
    )


def checked_teaching(
    repo: DomainRepository, actor: AccessContext, context: TeachingContext
) -> dict[str, Any]:
    require(
        (context.mode == "extra_day") == (context.source_date is not None)
        and (context.activity != "principal_day_off" or context.mode == "day_off"),
        "Mimořádný den vyžaduje zdrojové datum. Ředitelské volno musí mít režim volna.",
        reason="calendar_teaching_mode_invalid",
    )
    if (
        context.workplace_id
        or context.institution_id
        or context.escort_ids
        or context.room_ids
    ):
        authorize(
            "calendar.manage" in actor.permissions,
            "Zdroje akce spravuje správce kalendáře.",
        )
    if context.institution_id:
        repo.one("registry_institutions", id=context.institution_id)
    if context.workplace_id:
        workplace = repo.one("school_workplaces", id=context.workplace_id)
        require(
            context.institution_id == workplace["institution_id"],
            "Pracoviště nepatří vybrané škole.",
            reason="calendar_workplace_mismatch",
        )
    for name, ids in (("people", context.escort_ids), ("rooms", context.room_ids)):
        if not ids:
            continue
        require(
            name == "people" or table_available(name),
            "Evidence místností není dostupná.",
            reason="calendar_rooms_unavailable",
        )
        table = repo.table(name)
        found = set(repo.db.scalars(select(table.c.id).where(table.c.id.in_(ids))))
        require(
            len(found) == len(ids),
            "Neznámý nebo opakovaný doprovod či místnost.",
            reason="calendar_event_resource_invalid",
        )
    return context.model_dump(mode="json")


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
        ZoneInfo(timezone)
    except (ZoneInfoNotFoundError, ValueError):
        require(
            False, "Neznámé časové pásmo události.", reason="calendar_timezone_invalid"
        )
        raise
    day = audience_day(repo, starts_at)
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
