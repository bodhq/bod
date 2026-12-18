from datetime import date, datetime, timedelta
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from bod_core.access.service import AccessContext
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import instant, local_instant, require
from bod_core.operations.schemas import IdempotentCommand, RevisionCommand
from bod_core.operations.service import digest
from pydantic import Field

from .occurrences import validate_interval


class SeriesFields(DomainInput):
    starts_at: datetime
    ends_at: datetime
    repeat_count: int = Field(ge=1, le=52, strict=True)
    excluded_dates: list[date] = Field(default_factory=list, max_length=52)


class SeriesCreate(IdempotentCommand, SeriesFields):
    pass


class SeriesChange(RevisionCommand, SeriesFields):
    reason: str = Field(min_length=1, max_length=1000)


class SeriesRead(DomainRead):
    id: UUID
    event_id: UUID
    starts_at: datetime
    ends_at: datetime
    timezone: str
    repeat_count: int
    status: str = "active"
    excluded_dates: list[date]
    created_by: UUID
    created_at: datetime
    updated_at: datetime
    revision: str


class SeriesCancel(RevisionCommand):
    reason: str = Field(min_length=1, max_length=1000)


def series_view(repo: Any, row: dict[str, Any]) -> dict[str, Any]:
    occurrences = sorted(
        repo.rows("school_event_occurrences", series_id=row["id"]),
        key=lambda item: (item["series_position"], str(item["id"])),
    )
    return row | {"revision": digest({"series": row, "occurrences": occurrences})}


def plan(payload: SeriesFields, timezone: str) -> dict[int, tuple[datetime, datetime]]:
    validate_interval(payload.starts_at, payload.ends_at)
    zone = ZoneInfo(timezone)
    start = payload.starts_at.astimezone(zone).replace(tzinfo=None)
    end = payload.ends_at.astimezone(zone).replace(tzinfo=None)
    require(
        start < end <= start + timedelta(days=7),
        "Týdenní série vyžaduje místní interval nejvýše sedm dní.",
        reason="calendar_series_interval_invalid",
    )
    dates = {(start + timedelta(weeks=n)).date() for n in range(payload.repeat_count)}
    exclusions = set(payload.excluded_dates)
    require(
        len(exclusions) == len(payload.excluded_dates) and exclusions <= dates,
        "Výjimky musí jednoznačně odpovídat termínům série.",
        reason="calendar_series_exclusions_invalid",
    )
    result = {}
    for n in range(payload.repeat_count):
        local_start = start + timedelta(weeks=n)
        if local_start.date() in exclusions:
            continue
        start_at = local_instant(local_start, zone)
        end_at = local_instant(end + timedelta(weeks=n), zone)
        require(
            start_at is not None
            and end_at is not None
            and instant(start_at) < instant(end_at),
            "Některý místní čas neexistuje nebo je nejednoznačný.",
            reason="calendar_series_local_time_invalid",
            context={"date": local_start.date().isoformat()},
        )
        assert start_at is not None and end_at is not None
        result[n] = (start_at, end_at)
    return result


def check_overlaps(event: dict[str, Any], rows: list[dict[str, Any]]) -> None:
    intervals = [(instant(event["starts_at"]), instant(event["ends_at"]))] + [
        (instant(row["starts_at"]), instant(row["ends_at"]))
        for row in rows
        if row["status"] == "scheduled"
    ]
    intervals.sort()
    require(
        all(
            left[1] <= right[0]
            for left, right in zip(intervals, intervals[1:], strict=False)
        ),
        "Výskyty události se nesmějí překrývat.",
        reason="calendar_occurrence_overlap",
    )


def permission(actor: AccessContext) -> str:
    return (
        "calendar.write" if "calendar.write" in actor.permissions else "calendar.manage"
    )
