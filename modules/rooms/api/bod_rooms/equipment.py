from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainRead
from bod_core.domain.service import authorize
from bod_core.domain.workflows import record_revision
from bod_core.operations.schemas import IdempotentCommand, RevisionCommand
from pydantic import Field, StrictBool
from sqlalchemy import select

ROOM_READ_PERMISSIONS = (
    "rooms.manage",
    "timetable.edit",
    "timetable.substitute",
    "reservations.use",
    "reservations.manage",
    "calendar.write",
    "assignments.write",
    "grading.write",
    "timetable.read",
)


def room_read_permission(actor: AccessContext) -> str:
    return next(
        (code for code in ROOM_READ_PERMISSIONS if code in actor.permissions),
        "rooms.manage",
    )


def authorize_room_read(actor: AccessContext) -> None:
    authorize(
        bool(set(ROOM_READ_PERMISSIONS[:-1]) & actor.permissions)
        or ("timetable.read" in actor.permissions and actor.context_type == "teacher"),
        "Hledání učeben a vybavení není dostupné pro tuto roli.",
    )


class EquipmentTypeRead(DomainRead):
    code: str
    name: str
    is_active: bool
    revision: str | None = None


class EquipmentChoice(DomainRead):
    code: str
    name: str
    quantity: int
    is_active: bool


def equipment_by_room(
    repo: DomainRepository, room_ids: set[UUID]
) -> dict[UUID, list[EquipmentChoice]]:
    if not room_ids:
        return {}
    fixed = repo.table("room_fixed_equipment")
    types = repo.table("room_equipment_types")
    output: dict[UUID, list[EquipmentChoice]] = {room_id: [] for room_id in room_ids}
    for row in repo.db.execute(
        select(
            fixed.c.room_id,
            fixed.c.equipment_code,
            fixed.c.quantity,
            types.c.name,
            types.c.is_active,
        )
        .join(types, types.c.code == fixed.c.equipment_code)
        .where(fixed.c.room_id.in_(room_ids))
        .order_by(fixed.c.room_id, types.c.name, types.c.code)
    ).mappings():
        output[row["room_id"]].append(
            EquipmentChoice(
                code=row["equipment_code"],
                name=row["name"],
                quantity=row["quantity"],
                is_active=row["is_active"],
            )
        )
    return output


def view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {"revision": record_revision(row)}


class EquipmentTypeCreate(IdempotentCommand):
    code: str = Field(min_length=1, max_length=100, pattern=r"^[a-z][a-z0-9_]*$")
    name: str = Field(min_length=1, max_length=200)


class EquipmentTypeUpdate(RevisionCommand):
    name: str = Field(min_length=1, max_length=200)
    is_active: StrictBool
    reason: str = Field(min_length=1, max_length=1000)


class EquipmentSet(IdempotentCommand):
    room_id: UUID
    equipment_code: str = Field(min_length=1, max_length=100)
    quantity: int = Field(ge=1, le=10000, strict=True)
    expected_revision: str | None = Field(default=None, pattern=r"^[0-9a-f]{64}$")
    reason: str = Field(min_length=1, max_length=1000)


class EquipmentRead(DomainRead):
    room_id: UUID
    equipment_code: str
    quantity: int
    updated_by: UUID
    updated_at: datetime
    revision: str
    reservable_resource: Literal[False] = False


class EquipmentRemove(RevisionCommand):
    room_id: UUID
    equipment_code: str = Field(min_length=1, max_length=100)
    reason: str = Field(min_length=1, max_length=1000)


class EquipmentRemoved(DomainRead):
    room_id: UUID
    equipment_code: str
    removed: Literal[True] = True
