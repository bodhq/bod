from datetime import UTC, date, datetime, timedelta
from typing import Literal
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.services import require
from bod_core.domain.workflows import service
from bod_core.operations.service import digest
from fastapi import APIRouter, Depends
from pydantic import Field

from .models import ReservableResource
from .router import access_permission, availability_details

router = APIRouter(
    prefix="/reservations",
    tags=["reservation series"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class SeriesPreviewInput(DomainInput):
    resource_id: UUID
    starts_at: datetime
    ends_at: datetime
    timezone: str = Field(min_length=1, max_length=100)
    repeat_count: int = Field(ge=1, le=52, strict=True)
    quantity: int = Field(default=1, ge=1, le=10000, strict=True)
    excluded_dates: list[date] = Field(default_factory=list, max_length=52)


class SeriesPreviewEntry(DomainRead):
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
    confirmation_available: Literal[False] = False
    entries: list[SeriesPreviewEntry]


def resolve_local(naive: datetime, zone: ZoneInfo) -> datetime | None:
    candidates = []
    for fold in (0, 1):
        candidate = naive.replace(tzinfo=zone, fold=fold)
        back = candidate.astimezone(UTC).astimezone(zone)
        if back.replace(tzinfo=None) == naive and back.fold == fold:
            candidates.append(candidate)
    return candidates[0] if len(candidates) == 1 else None


@router.post("/series-preview", response_model=SeriesPreview)
def preview_series(
    payload: SeriesPreviewInput, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "reservable_resources", ReservableResource, "reservations.use"
    )

    def read(_fresh: AccessContext) -> SeriesPreview:
        require(
            payload.starts_at.tzinfo is not None
            and payload.ends_at.tzinfo is not None
            and payload.starts_at
            < payload.ends_at
            <= payload.starts_at + timedelta(days=31),
            "Neplatný interval rezervace.",
        )
        require(
            len(payload.excluded_dates) == len(set(payload.excluded_dates)),
            "Výjimka je zadána vícekrát.",
        )
        try:
            zone = ZoneInfo(payload.timezone)
        except (ValueError, ZoneInfoNotFoundError):
            require(
                False,
                "Neznámé časové pásmo.",
                reason="reservation_series_timezone_invalid",
            )
            raise
        resource = current.repo.one("reservable_resources", id=payload.resource_id)
        first_start = payload.starts_at.astimezone(zone).replace(tzinfo=None)
        first_end = payload.ends_at.astimezone(zone).replace(tzinfo=None)
        require(
            first_start < first_end <= first_start + timedelta(days=7),
            "Týdenní série vyžaduje místní interval dlouhý nejvýše sedm dní.",
            reason="reservation_series_interval_invalid",
        )
        exclusions = set(payload.excluded_dates)
        valid_dates = {
            (first_start + timedelta(weeks=index)).date()
            for index in range(payload.repeat_count)
        }
        require(exclusions <= valid_dates, "Výjimka musí odpovídat termínu série.")
        result = []
        for index in range(payload.repeat_count):
            local_start = first_start + timedelta(weeks=index)
            local_end = first_end + timedelta(weeks=index)
            start = resolve_local(local_start, zone)
            end = resolve_local(local_end, zone)
            if local_start.date() in exclusions:
                result.append(
                    SeriesPreviewEntry(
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
                and not current.repo.one("rooms", id=resource["room_id"])["is_active"]
            ):
                available, verified, reasons = 0, False, ["room_inactive"]
            else:
                available, verified, reasons = availability_details(
                    current.repo, resource, start, end
                )
            if available < payload.quantity:
                reasons.append("quantity_unavailable")
            result.append(
                SeriesPreviewEntry(
                    local_date=local_start.date(),
                    starts_at=start,
                    ends_at=end,
                    status="available"
                    if available >= payload.quantity
                    else "unavailable",
                    verified=verified,
                    available_quantity=available,
                    reasons=reasons,
                )
            )
        revision = digest(
            {
                "request": payload.model_dump(mode="json"),
                "resource": resource,
                "entries": [item.model_dump(mode="json") for item in result],
            }
        )
        return SeriesPreview(
            resource_id=payload.resource_id,
            timezone=payload.timezone,
            preview_revision=revision,
            entries=result,
        )

    return current.transaction(actor, access_permission(actor), read)
