from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.repository import DomainRepository
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainRead
from bod_core.domain.services import authorize, require
from bod_core.domain.workflows import audit, check_revision, record_revision, service
from bod_core.operations.service import (
    IdempotentCommand,
    RevisionCommand,
    execute,
    reject,
)
from bod_core.users.models import utcnow
from fastapi import APIRouter, Depends, Query
from pydantic import Field, StrictBool
from sqlalchemy import select

from .models import RoomEquipmentType, RoomFixedEquipment

router = APIRouter(
    prefix="/rooms/equipment",
    tags=["room fixed equipment"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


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


class EquipmentTypeCreate(IdempotentCommand):
    code: str = Field(min_length=1, max_length=100, pattern=r"^[a-z][a-z0-9_]*$")
    name: str = Field(min_length=1, max_length=200)


class EquipmentTypeRead(DomainRead):
    code: str
    name: str
    is_active: bool
    revision: str | None = None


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


@router.post("/types", response_model=EquipmentTypeRead, status_code=201)
def create_equipment_type(
    payload: EquipmentTypeCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "room_equipment_types", RoomEquipmentType, "rooms.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            entity = RoomEquipmentType(code=payload.code, name=payload.name)
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "rooms.equipment_type_created", entity)
            return EquipmentTypeRead.model_validate(
                view(entity.model_dump())
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "rooms.equipment_type_create", None, apply
        )

    return current.transaction(actor, "rooms.manage", action)


@router.get("/types", response_model=list[EquipmentTypeRead])
def list_equipment_types(
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session, "room_equipment_types", RoomEquipmentType, "rooms.manage"
    )

    def read(fresh: AccessContext) -> list[EquipmentTypeRead]:
        authorize_room_read(fresh)
        table = current.repo.table("room_equipment_types")
        rows = current.repo.db.execute(
            select(table)
            .order_by(table.c.name, table.c.code)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [EquipmentTypeRead.model_validate(view(dict(row))) for row in rows]

    return current.transaction(actor, room_read_permission(actor), read)


@router.patch("/types/{equipment_code}", response_model=EquipmentTypeRead)
def update_equipment_type(
    equipment_code: str,
    payload: EquipmentTypeUpdate,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "room_equipment_types", RoomEquipmentType, "rooms.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            entity = current.repo.entity(RoomEquipmentType, {"code": equipment_code})
            before = entity.model_dump()
            check_revision(payload, before)
            entity.name = payload.name
            entity.is_active = payload.is_active
            current.repo.add(entity)
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "rooms.equipment_type_updated",
                "room_equipment_types",
                equipment_code,
                before=before,
                after=entity.model_dump(mode="json") | {"reason": payload.reason},
                operation="updated",
            )
            return EquipmentTypeRead.model_validate(
                view(entity.model_dump())
            ).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "rooms.equipment_type_update",
            equipment_code,
            apply,
        )

    return current.transaction(actor, "rooms.manage", action)


@router.post("/fixed", response_model=EquipmentRead)
def set_fixed_equipment(
    payload: EquipmentSet, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "room_fixed_equipment", RoomFixedEquipment, "rooms.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            current.repo.one("rooms", id=payload.room_id)
            require(
                current.repo.one("room_equipment_types", code=payload.equipment_code)[
                    "is_active"
                ],
                "Druh vybavení není aktivní.",
            )
            rows = current.repo.rows(
                "room_fixed_equipment",
                room_id=payload.room_id,
                equipment_code=payload.equipment_code,
            )
            if rows:
                if payload.expected_revision != record_revision(rows[0]):
                    reject(
                        "stale_revision", "Vybavení se změnilo; načti aktuální stav."
                    )
                entity = current.repo.entity(
                    RoomFixedEquipment,
                    {
                        "room_id": payload.room_id,
                        "equipment_code": payload.equipment_code,
                    },
                )
                before = entity.model_dump(mode="json")
                entity.quantity, entity.updated_by, entity.updated_at = (
                    payload.quantity,
                    fresh.user.id,
                    utcnow(),
                )
            else:
                require(payload.expected_revision is None, "Nové vybavení nemá revizi.")
                entity = RoomFixedEquipment(
                    room_id=payload.room_id,
                    equipment_code=payload.equipment_code,
                    quantity=payload.quantity,
                    updated_by=fresh.user.id,
                )
                before = None
            current.repo.add(entity)
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "rooms.fixed_equipment_set",
                "room_fixed_equipment",
                str(payload.room_id) + ":" + payload.equipment_code,
                before=before,
                after=entity.model_dump(mode="json") | {"reason": payload.reason},
                operation="updated" if before else "created",
            )
            return EquipmentRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo,
            fresh,
            payload,
            "rooms.fixed_equipment_set",
            payload.room_id,
            apply,
        )

    return current.transaction(actor, "rooms.manage", action)


@router.post("/fixed/remove", response_model=EquipmentRemoved)
def remove_fixed_equipment(
    payload: EquipmentRemove, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "room_fixed_equipment", RoomFixedEquipment, "rooms.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            entity = current.repo.entity(
                RoomFixedEquipment,
                {"room_id": payload.room_id, "equipment_code": payload.equipment_code},
            )
            old = entity.model_dump(mode="json")
            if payload.expected_revision != record_revision(entity.model_dump()):
                reject("stale_revision", "Vybavení se změnilo; načti aktuální stav.")
            current.repo.remove(entity)
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "rooms.fixed_equipment_removed",
                "room_fixed_equipment",
                str(payload.room_id) + ":" + payload.equipment_code,
                before=old,
                after={"reason": payload.reason},
                operation="deleted",
            )
            return EquipmentRemoved(
                room_id=payload.room_id, equipment_code=payload.equipment_code
            ).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "rooms.fixed_equipment_remove",
            payload.room_id,
            apply,
        )

    return current.transaction(actor, "rooms.manage", action)


@router.get("/fixed", response_model=list[EquipmentRead])
def list_fixed_equipment(
    room_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session, "room_fixed_equipment", RoomFixedEquipment, "rooms.manage"
    )

    def read(_fresh: AccessContext) -> list[EquipmentRead]:
        table = current.repo.table("room_fixed_equipment")
        rows = current.repo.db.execute(
            select(table)
            .where(table.c.room_id == room_id)
            .order_by(table.c.equipment_code)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [EquipmentRead.model_validate(view(dict(row))) for row in rows]

    return current.transaction(actor, "rooms.manage", read)
