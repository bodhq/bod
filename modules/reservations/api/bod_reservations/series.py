from datetime import date, datetime, timedelta
from typing import Any, Literal
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import authorize, instant, local_instant, require
from bod_core.domain.workflows import record_revision
from bod_core.operations.schemas import IdempotentCommand
from bod_core.operations.service import digest, preview_validation
from pydantic import Field, ValidationInfo, field_validator

from .schemas import ReservationRead, Reserve
from .service import availability_details, persist_reservation


def require_timezone(value: datetime, field: str) -> None:
    require(
        value.tzinfo is not None,
        "Termín rezervace musí obsahovat časové pásmo.",
        reason="reservation_series_timezone_required",
        context={"path": [field]},
    )


class SeriesIntervalInput(DomainInput):
    @field_validator("starts_at", "ends_at", check_fields=False)
    @classmethod
    def validate_timezone(
        cls, value: datetime | None, info: ValidationInfo
    ) -> datetime | None:
        if value is not None:
            require_timezone(value, info.field_name or "starts_at")
        return value


class SeriesPreviewInput(SeriesIntervalInput):
    resource_id: UUID
    purpose: str | None = Field(default=None, min_length=1, max_length=1000)
    starts_at: datetime
    ends_at: datetime
    timezone: str = Field(min_length=1, max_length=100)
    repeat_count: int = Field(ge=1, le=52, strict=True)
    quantity: int = Field(default=1, ge=1, le=10000, strict=True)
    excluded_dates: list[date] = Field(default_factory=list, max_length=52)


class SeriesPreviewEntry(DomainRead):
    position: int
    local_date: date
    starts_at: datetime | None
    ends_at: datetime | None
    status: Literal["excluded", "available", "unavailable", "time_unresolved"]
    verified: bool
    available_quantity: int | None
    reasons: list[str]


class SeriesPreview(DomainRead):
    resource_id: UUID
    timezone: str
    preview_revision: str
    confirmation_available: bool
    blockers: list[str]
    resource_name: str
    quantity: int
    purpose: str | None
    created_count: int
    excluded_count: int
    recurrence: Literal["weekly_local_time"] = "weekly_local_time"
    coverage: Literal["all_nonexcluded_planned_occurrences"] = (
        "all_nonexcluded_planned_occurrences"
    )
    entries: list[SeriesPreviewEntry]


def validate_aware_interval(starts_at: datetime, ends_at: datetime) -> None:
    for field, value in (("starts_at", starts_at), ("ends_at", ends_at)):
        require_timezone(value, field)
    require(
        starts_at < ends_at and ends_at - starts_at <= timedelta(days=31),
        "Neplatný interval rezervace.",
        reason="reservation_series_interval_invalid",
        context={"path": ["ends_at"], "fields": ["starts_at", "ends_at"]},
    )


def validate_local_interval(starts_at: datetime, ends_at: datetime) -> None:
    require(
        starts_at < ends_at and ends_at - starts_at <= timedelta(days=7),
        "Týdenní série vyžaduje místní interval dlouhý nejvýše sedm dní.",
        reason="reservation_series_interval_invalid",
        context={
            "path": ["ends_at"],
            "fields": ["starts_at", "ends_at"],
            "maximum_local_days": 7,
        },
    )


def validate_recurrence_range(ends_at: datetime, weeks: int, field: str) -> None:
    require(
        timedelta(weeks=weeks) <= datetime.max - ends_at,
        "Série překračuje podporovaný rozsah dat.",
        reason="reservation_series_date_out_of_range",
        context={"path": [field]},
    )


def preview_resource(
    repo: DomainRepository, resource: dict[str, Any]
) -> dict[str, Any]:
    # A room booking consumes one resource unit regardless of its seating capacity.
    # A seat count change still requires the organizer to review the series.
    if resource["room_id"] is None:
        return resource
    room = repo.one("rooms", id=resource["room_id"])
    return resource | {
        "room_capacity": room["capacity"],
        "room_active": room["is_active"],
    }


def calculate_series(
    repo: DomainRepository, fresh: AccessContext, payload: SeriesPreviewInput
) -> SeriesPreview:
    validate_aware_interval(payload.starts_at, payload.ends_at)
    exclusions: set[date] = set()
    for index, day in enumerate(payload.excluded_dates):
        require(
            day not in exclusions,
            "Výjimka je zadána vícekrát.",
            reason="reservation_series_exclusion_duplicate",
            context={"path": ["excluded_dates", index]},
        )
        exclusions.add(day)
    try:
        zone = ZoneInfo(payload.timezone)
    except (ValueError, ZoneInfoNotFoundError):
        require(
            False,
            "Neznámé časové pásmo.",
            reason="reservation_series_timezone_invalid",
            context={"path": ["timezone"]},
        )
        raise
    resource = repo.one("reservable_resources", id=payload.resource_id)
    first_start = payload.starts_at.astimezone(zone).replace(tzinfo=None)
    first_end = payload.ends_at.astimezone(zone).replace(tzinfo=None)
    validate_local_interval(first_start, first_end)
    validate_recurrence_range(first_end, payload.repeat_count - 1, "repeat_count")
    valid_dates = {
        (first_start + timedelta(weeks=index)).date()
        for index in range(payload.repeat_count)
    }
    for index, day in enumerate(payload.excluded_dates):
        require(
            day in valid_dates,
            "Výjimka musí odpovídat termínu série.",
            reason="reservation_series_exclusion_invalid",
            context={"path": ["excluded_dates", index]},
        )
    result = []
    for index in range(payload.repeat_count):
        local_start = first_start + timedelta(weeks=index)
        local_end = first_end + timedelta(weeks=index)
        start = local_instant(local_start, zone)
        end = local_instant(local_end, zone)
        if local_start.date() in exclusions:
            result.append(
                SeriesPreviewEntry(
                    position=index,
                    local_date=local_start.date(),
                    starts_at=start,
                    ends_at=end,
                    status="excluded",
                    verified=False,
                    available_quantity=None,
                    reasons=[],
                )
            )
            continue
        if start is None or end is None or start >= end:
            result.append(
                SeriesPreviewEntry(
                    position=index,
                    local_date=local_start.date(),
                    starts_at=start,
                    ends_at=end,
                    status="time_unresolved",
                    verified=False,
                    available_quantity=None,
                    reasons=["local_time_ambiguous_or_nonexistent"],
                )
            )
            continue
        if not resource["is_active"]:
            available, verified, reasons = 0, False, ["resource_inactive"]
        elif (
            resource["room_id"]
            and not repo.one("rooms", id=resource["room_id"])["is_active"]
        ):
            available, verified, reasons = 0, False, ["room_inactive"]
        else:
            available, verified, reasons = availability_details(
                repo, resource, start, end
            )
        if available < payload.quantity:
            reasons.append("quantity_unavailable")
        result.append(
            SeriesPreviewEntry(
                position=index,
                local_date=local_start.date(),
                starts_at=start,
                ends_at=end,
                status="available"
                if verified and available >= payload.quantity
                else "unavailable",
                verified=verified,
                available_quantity=available,
                reasons=reasons,
            )
        )
    blockers = []
    included = [item for item in result if item.status != "excluded"]
    if not included:
        blockers.append("reservation_series_empty")
    if payload.purpose is None:
        blockers.append("reservation_series_purpose_required")
    if any(item.status != "available" for item in included):
        blockers.append("reservation_series_occurrence_unavailable")
    if any(not item.verified for item in included):
        blockers.append("reservation_series_coverage_unverified")
    if not blockers:

        def validate_plan() -> None:
            for item in included:
                assert item.starts_at is not None and item.ends_at is not None
                persist_reservation(
                    repo,
                    fresh,
                    Reserve(
                        command_id=UUID(int=0),
                        resource_id=payload.resource_id,
                        starts_at=item.starts_at,
                        ends_at=item.ends_at,
                        quantity=payload.quantity,
                        purpose=payload.purpose or "",
                    ),
                )

        issue = preview_validation(repo, validate_plan)
        if issue:
            blockers.append(issue.reason or "reservation_series_plan_invalid")
    revision = digest(
        {
            "request": payload.model_dump(mode="json"),
            "resource": preview_resource(repo, resource),
            "entries": [item.model_dump(mode="json") for item in result],
            "blockers": blockers,
        }
    )
    return SeriesPreview(
        resource_id=payload.resource_id,
        timezone=payload.timezone,
        preview_revision=revision,
        entries=result,
        confirmation_available=not blockers,
        blockers=blockers,
        resource_name=resource["name"],
        quantity=payload.quantity,
        purpose=payload.purpose,
        created_count=len(included),
        excluded_count=len(result) - len(included),
    )


class ConfirmSeries(SeriesPreviewInput, IdempotentCommand):
    expected_preview_revision: str = Field(pattern=r"^[0-9a-f]{64}$")


class ReservationSeriesRead(DomainRead):
    id: UUID
    resource_id: UUID
    resource_name: str
    reserved_by: UUID
    created_at: datetime
    definition: SeriesPreviewInput
    revision: str
    status: Literal["active", "cancelled"]
    reservations: list[ReservationRead]
    can_manage: bool


def series_view(
    repo: DomainRepository, actor: AccessContext, identity: UUID
) -> dict[str, Any]:
    row = repo.one("reservation_series", id=identity)
    authorize(
        row["reserved_by"] == actor.user.id
        or "reservations.manage" in actor.permissions,
        "Série patří jinému uživateli.",
    )
    occurrences = sorted(
        repo.rows("resource_reservations", series_id=identity),
        key=lambda item: (item["series_position"], str(item["id"])),
    )
    resource = repo.one("reservable_resources", id=row["resource_id"])
    return row | {
        "created_at": instant(row["created_at"]),
        "resource_name": resource["name"],
        "revision": digest({"series": row, "reservations": occurrences}),
        "status": "active"
        if any(item["status"] == "active" for item in occurrences)
        else "cancelled",
        "reservations": [
            item
            | {
                **{
                    key: instant(item[key])
                    for key in ("starts_at", "ends_at", "created_at", "cancelled_at")
                    if item[key] is not None
                },
                "revision": record_revision(item),
                "resource_name": resource["name"],
            }
            for item in occurrences
        ],
        "can_manage": True,
    }
