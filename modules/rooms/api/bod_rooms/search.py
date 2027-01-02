from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import instant
from bod_core.modules import enabled, hook_results
from bod_core.operations.service import digest
from pydantic import Field

from .equipment import EquipmentChoice
from .schemas import RoomChanges, RoomsRead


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
    changes: RoomChanges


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
        description="Otisk návrhu, období, kontrolovaných agend a jejich dopadů."
    )
    sources_checked: list[str]
    impacts: list[RoomImpactItem]


def room_impact(
    repo: DomainRepository,
    old: dict[str, Any],
    proposed: dict[str, Any],
    starts_at: datetime,
    ends_at: datetime,
) -> RoomImpactPreview:
    impacts = [
        RoomImpactItem.model_validate(item)
        for source in hook_results(
            "rooms.change_impact",
            repo,
            old,
            proposed,
            starts_at,
            ends_at,
        )
        for item in source
    ]
    impacts.sort(
        key=lambda item: (instant(item.starts_at), item.source, str(item.object_id))
    )
    checked = [name for name in ("timetable", "reservations") if enabled(name)]
    return RoomImpactPreview(
        room=RoomsRead.model_validate(old),
        proposed=RoomsRead.model_validate(proposed),
        starts_at=starts_at,
        ends_at=ends_at,
        preview_revision=digest(
            {
                "room": old,
                "proposed": proposed,
                "starts_at": starts_at,
                "ends_at": ends_at,
                "sources_checked": checked,
                "impacts": [item.model_dump() for item in impacts],
            }
        ),
        sources_checked=checked,
        impacts=impacts,
    )
