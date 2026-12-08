from datetime import datetime
from typing import Any
from uuid import UUID

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainRead
from bod_core.domain.services import require
from bod_core.domain.workflows import audit, check_revision, record_revision
from bod_core.operations.service import RevisionCommand, execute
from bod_core.users.models import utcnow
from fastapi import APIRouter, Depends, Query
from pydantic import Field

from .domain_service import RoomsDomainService
from .models import RoomTransferTimes
from .resources import RESOURCES

router = APIRouter(
    prefix="/rooms/transfer-times",
    tags=["room transfer times"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class TransferTimeWrite(RevisionCommand):
    seconds: int = Field(ge=0, le=86400, strict=True)
    source: str = Field(min_length=1, max_length=1000)


class TransferTimeRead(DomainRead):
    from_room_id: UUID
    to_room_id: UUID
    seconds: int | None = None
    source: str | None = None
    updated_at: datetime | None = None
    updated_by: UUID | None = None
    known: bool
    revision: str


def view(
    current: RoomsDomainService, origin: UUID, destination: UUID
) -> dict[str, Any]:
    rows = current.repo.rows(
        "room_transfer_times", from_room_id=origin, to_room_id=destination
    )
    row = rows[0] if rows else {"from_room_id": origin, "to_room_id": destination}
    return row | {"known": bool(rows), "revision": record_revision(row)}


@router.get("", response_model=list[TransferTimeRead])
def listing(
    actor: CurrentContextDep,
    session: SessionDep,
    from_room_id: UUID | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = RoomsDomainService(session, RESOURCES[0])

    def read(_fresh: AccessContext) -> object:
        rows = current.repo.rows(
            "room_transfer_times",
            **({"from_room_id": from_room_id} if from_room_id else {}),
        )
        return [
            r | {"known": True, "revision": record_revision(r)}
            for r in sorted(
                rows, key=lambda r: (str(r["from_room_id"]), str(r["to_room_id"]))
            )[offset : offset + limit]
        ]

    return current.transaction(actor, "rooms.manage", read)


@router.get("/{from_room_id}/{to_room_id}", response_model=TransferTimeRead)
def detail(
    from_room_id: UUID, to_room_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = RoomsDomainService(session, RESOURCES[0])

    def read(_fresh: AccessContext) -> object:
        current.repo.one("rooms", id=from_room_id)
        current.repo.one("rooms", id=to_room_id)
        require(from_room_id != to_room_id, "Vyber dvě různé místnosti.")
        return view(current, from_room_id, to_room_id)

    return current.transaction(actor, "rooms.manage", read)


@router.put("/{from_room_id}/{to_room_id}", response_model=TransferTimeRead)
def save(
    from_room_id: UUID,
    to_room_id: UUID,
    payload: TransferTimeWrite,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = RoomsDomainService(session, RESOURCES[0])
    key = {"from_room_id": from_room_id, "to_room_id": to_room_id}

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            require(from_room_id != to_room_id, "Vyber dvě různé místnosti.")
            require(bool(payload.source.strip()), "Uveď zdroj ověřené doby přesunu.")
            for identity in (from_room_id, to_room_id):
                current.repo.one("rooms", id=identity)
            rows = current.repo.rows("room_transfer_times", **key)
            old = rows[0] if rows else key
            check_revision(payload, old)
            entity = (
                current.repo.entity(RoomTransferTimes, key)
                if rows
                else RoomTransferTimes(
                    **key,
                    seconds=payload.seconds,
                    source=payload.source,
                    updated_by=fresh.user.id,
                )
            )
            entity.seconds, entity.source = payload.seconds, payload.source
            entity.updated_by, entity.updated_at = fresh.user.id, utcnow()
            current.repo.add(entity)
            current.repo.flush()
            audit(
                current,
                fresh,
                "rooms.transfer_time_updated",
                entity,
                rows[0] if rows else None,
            )
            return view(current, from_room_id, to_room_id)

        return execute(current.repo, fresh, payload, "rooms.transfer_time", key, apply)

    return current.transaction(actor, "rooms.manage", action)


@router.post("/{from_room_id}/{to_room_id}/remove", response_model=TransferTimeRead)
def remove(
    from_room_id: UUID,
    to_room_id: UUID,
    payload: RevisionCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = RoomsDomainService(session, RESOURCES[0])
    key = {"from_room_id": from_room_id, "to_room_id": to_room_id}

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            entity = current.repo.entity(RoomTransferTimes, key)
            check_revision(payload, entity.model_dump())
            audit(
                current,
                fresh,
                "rooms.transfer_time_removed",
                entity,
                entity.model_dump(),
            )
            current.repo.remove(entity)
            current.repo.flush()
            return view(current, from_room_id, to_room_id)

        return execute(
            current.repo, fresh, payload, "rooms.transfer_time_remove", key, apply
        )

    return current.transaction(actor, "rooms.manage", action)
