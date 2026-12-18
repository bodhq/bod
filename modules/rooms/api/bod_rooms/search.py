from datetime import datetime
from typing import Literal
from uuid import UUID

from bod_core.domain.schemas import DomainInput, DomainRead
from pydantic import Field

from .equipment import EquipmentChoice
from .schemas import RoomsPatch, RoomsRead


class RoomAvailabilityRead(DomainRead):
    id: UUID
    code: str
    name: str | None
    capacity: int
    room_type_code: str
    room_type_name: str
    floor_id: UUID | None
    equipment: list[EquipmentChoice]
    status: Literal["available", "occupied", "unverified"]
    reasons: list[str]


class RoomImpactRequest(DomainInput):
    starts_at: datetime
    ends_at: datetime
    changes: RoomsPatch


class RoomImpactItem(DomainRead):
    source: Literal["timetable", "reservations"]
    kind: Literal["lesson", "extra_lesson", "reservation"]
    object_id: UUID
    occurrence_id: UUID | None
    starts_at: datetime
    ends_at: datetime
    student_count: int | None
    required_room_type_code: str | None
    reasons: list[str]


class RoomImpactPreview(DomainRead):
    room: RoomsRead
    proposed: RoomsRead
    starts_at: datetime
    ends_at: datetime
    preview_revision: str = Field(
        description="Otisk náhledu; běžná změna místnosti jej automaticky neověřuje."
    )
    sources_checked: list[str]
    impacts: list[RoomImpactItem]
