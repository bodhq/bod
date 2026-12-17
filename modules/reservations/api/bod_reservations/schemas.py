from dataclasses import dataclass
from datetime import datetime
from typing import Any, ClassVar, Literal
from uuid import UUID

from bod_core.domain.schemas import DomainRead
from bod_core.operations.schemas import IdempotentCommand, RevisionCommand
from pydantic import Field


class ResourceCreate(IdempotentCommand):
    name: str = Field(min_length=1, max_length=200)
    kind: Literal["room", "equipment"]
    room_id: UUID | None = None
    capacity: int = Field(default=1, ge=1, le=10000, strict=True)


class ResourceRead(DomainRead):
    id: UUID
    name: str
    kind: Literal["room", "equipment"]
    room_id: UUID | None
    capacity: int
    is_active: bool
    revision: str | None = None


class UpdateResource(RevisionCommand):
    name: str = Field(min_length=1, max_length=200)
    capacity: int = Field(ge=1, le=10000, strict=True)
    is_active: bool


class Reserve(IdempotentCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset({"event_occurrence_id"})
    event_occurrence_id: UUID | None = None
    resource_id: UUID
    starts_at: datetime
    ends_at: datetime
    quantity: int = Field(default=1, ge=1, le=10000, strict=True)
    purpose: str = Field(min_length=1, max_length=1000)


class ReservationRead(DomainRead):
    event_occurrence_id: UUID | None = None
    id: UUID
    series_id: UUID | None = None
    series_position: int | None = None
    resource_id: UUID
    reserved_by: UUID
    starts_at: datetime
    ends_at: datetime
    quantity: int
    purpose: str
    status: Literal["active", "cancelled"]
    availability_verified: bool
    created_at: datetime
    cancelled_at: datetime | None
    revision: str
    resource_name: str | None = None
    reserved_by_name: str | None = None


@dataclass
class AvailabilityInputs:
    reservations: dict[UUID, list[dict[str, Any]]]
    rooms: dict[UUID, dict[str, Any]]
    unavailable_rooms: set[UUID]
    occupancy: dict[UUID, list[dict[str, Any]]] | None


class AvailabilityRead(DomainRead):
    resource_id: UUID
    starts_at: datetime
    ends_at: datetime
    requested_quantity: int
    available_quantity: int
    available: bool
    verified: bool
    reasons: list[str]


class ReservationOccupancyInterval(DomainRead):
    starts_at: datetime
    ends_at: datetime
    reserved_quantity: int


class ReservationOccupancyRead(DomainRead):
    resource_id: UUID
    starts_at: datetime
    ends_at: datetime
    capacity: int
    intervals: list[ReservationOccupancyInterval]
    scope: Literal["active_reservations"] = Field(
        default="active_reservations",
        description=(
            "Pouze aktivní rezervace; výuka a nedostupnost místnosti se posuzují "
            "v náhledu dostupnosti zdroje."
        ),
    )


class AvailableResource(DomainRead):
    id: UUID
    name: str
    kind: Literal["room", "equipment"]
    room_id: UUID | None
    available_quantity: int
    verified: bool
    reasons: list[str]


class UpdateReservation(RevisionCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset({"event_occurrence_id"})
    event_occurrence_id: UUID | None = None
    starts_at: datetime
    ends_at: datetime
    quantity: int = Field(default=1, ge=1, le=10000, strict=True)
    purpose: str = Field(min_length=1, max_length=1000)


class ReservationImpact(DomainRead):
    reservation_id: UUID
    resource_id: UUID
    starts_at: datetime
    ends_at: datetime
    proposed_start: datetime
    proposed_end: datetime
    available_quantity: int
    verified: bool
    reasons: list[str]
    can_move: bool
    revision: str
