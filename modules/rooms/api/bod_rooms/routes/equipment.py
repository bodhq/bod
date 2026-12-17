from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import require
from bod_core.domain.workflows import audit, check_revision, record_revision, service
from bod_core.modules import run_hooks
from bod_core.operations.service import execute, reject
from bod_core.users.models import utcnow
from fastapi import Query
from sqlalchemy import select

from ..equipment import (
    EquipmentRead,
    EquipmentRemove,
    EquipmentRemoved,
    EquipmentSet,
    EquipmentTypeCreate,
    EquipmentTypeRead,
    EquipmentTypeUpdate,
    authorize_room_read,
    room_read_permission,
    view,
)
from ..models import RoomEquipmentType, RoomFixedEquipment

router = domain_router("/rooms/equipment", "room fixed equipment")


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
            run_hooks("rooms.changed", current.repo)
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
            run_hooks("rooms.changed", current.repo)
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
            run_hooks("rooms.changed", current.repo)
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
