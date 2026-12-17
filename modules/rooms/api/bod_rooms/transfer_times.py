from datetime import datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import require
from bod_core.domain.workflows import audit, record_revision
from bod_core.modules import hook_results
from bod_core.operations.schemas import RevisionCommand
from bod_core.operations.service import digest, execute, preview_validation, reject
from bod_core.users.models import utcnow
from pydantic import Field
from sqlmodel import Session

from .models import RoomTransferTimes
from .resources import RESOURCES
from .schemas import RoomConnectionsCreate, RoomConnectionsPatch
from .service import RoomsDomainService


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


class Direction(DomainInput):
    from_room_id: UUID
    to_room_id: UUID


class TimeChange(Direction):
    seconds: int | None = Field(ge=0, le=86400, strict=True)
    source: str | None = Field(default=None, min_length=1, max_length=1000)


class EdgeChange(Direction):
    relative_cost: Decimal | None = Field(gt=0, max_digits=10, decimal_places=3)


class TimeSelection(DomainInput):
    changes: list[TimeChange] = Field(min_length=1, max_length=500)


class EdgeSelection(DomainInput):
    distance_model_id: UUID
    changes: list[EdgeChange] = Field(min_length=1, max_length=500)


class RoomBatch(RevisionCommand):
    selection: TimeSelection | EdgeSelection


class RoomImpact(DomainRead):
    preview_revision: str
    changes: list[TimeChange | EdgeChange]
    confirmation_available: bool
    blocked_row: int | None
    reason: str | None
    affected_entry_ids: list[UUID]


def room_batch(
    selection: TimeSelection | EdgeSelection,
    actor: AccessContext,
    session: Session,
    command: RoomBatch | None = None,
) -> object:
    current = RoomsDomainService(
        session, next(r for r in RESOURCES if r.name == "room_connections")
    )
    repo = current.repo

    def action(fresh: AccessContext) -> dict[str, Any]:
        def plan() -> dict[str, Any]:
            model = (
                selection.distance_model_id
                if isinstance(selection, EdgeSelection)
                else None
            )
            table = "room_connections" if model else "room_transfer_times"
            evidence: list[Any] = [fresh.user.id, selection.model_dump()]
            if model:
                evidence.append(repo.one("room_distance_models", id=model))
            changed: list[TimeChange | EdgeChange] = []
            seen = set()
            row_number = 0
            rooms: set[UUID] = set()

            def write() -> None:
                nonlocal row_number
                for item in selection.changes:
                    row_number += 1
                    pair = (item.from_room_id, item.to_room_id)
                    require(
                        pair[0] != pair[1] and pair not in seen,
                        "Vyberte různé místnosti a neopakujte směr.",
                        reason="room_direction_invalid",
                        context={"row": row_number},
                    )
                    seen.add(pair)
                    for identity in pair:
                        repo.one("rooms", id=identity)
                    key = {"from_room_id": pair[0], "to_room_id": pair[1]}
                    if model:
                        key["distance_model_id"] = model
                    old = repo.rows(table, **key)
                    evidence.append(old)
                    if isinstance(item, EdgeChange):
                        if item.relative_cost is None:
                            if not old:
                                continue
                            current.apply_delete(fresh, key)
                        elif not old:
                            current.apply_create(
                                fresh,
                                RoomConnectionsCreate.model_validate(
                                    key | {"relative_cost": item.relative_cost}
                                ),
                            )
                        elif old[0]["relative_cost"] != item.relative_cost:
                            current.apply_patch(
                                fresh,
                                key,
                                RoomConnectionsPatch(relative_cost=item.relative_cost),
                            )
                        else:
                            continue
                    else:
                        require(
                            (item.seconds is None) == (item.source is None),
                            "Uveďte čas i zdroj, nebo obě hodnoty vymažte.",
                            reason="room_time_source_required",
                        )
                        if item.seconds is None:
                            if not old:
                                continue
                            entity = repo.entity(RoomTransferTimes, key)
                            audit(
                                current,
                                fresh,
                                "rooms.transfer_time_removed",
                                entity,
                                old[0],
                            )
                            repo.remove(entity)
                        else:
                            if old and (old[0]["seconds"], old[0]["source"]) == (
                                item.seconds,
                                item.source,
                            ):
                                continue
                            entity = (
                                repo.entity(RoomTransferTimes, key)
                                if old
                                else RoomTransferTimes.model_validate(
                                    key
                                    | {
                                        "seconds": item.seconds,
                                        "source": item.source,
                                        "updated_by": fresh.user.id,
                                    }
                                )
                            )
                            entity.seconds = item.seconds
                            entity.source = item.source or ""
                            entity.updated_at = utcnow()
                            entity.updated_by = fresh.user.id
                            repo.add(entity)
                            audit(
                                current,
                                fresh,
                                "rooms.transfer_time_updated",
                                entity,
                                old[0] if old else None,
                            )
                        repo.flush()
                    changed.append(item)
                    rooms.update(pair)

            if command:
                write()
                error = None
            else:
                error = preview_validation(repo, write)
            affected = sorted(
                {
                    identity
                    for values in hook_results(
                        "rooms.transfer_impact", repo, fresh, rooms, model
                    )
                    for identity in values
                }
            )
            revision = digest([evidence, affected])
            if command and command.expected_revision != revision:
                reject("stale_revision", "Obnovte náhled přesunů.")
            return RoomImpact(
                preview_revision=revision,
                changes=changed,
                confirmation_available=not error,
                blocked_row=row_number if error else None,
                reason=(error.reason or "room_change_invalid") if error else None,
                affected_entry_ids=affected,
            ).model_dump(mode="json")

        if command:
            return execute(repo, fresh, command, "rooms.transfer_batch", None, plan)
        return plan()

    return current.transaction(actor, "rooms.manage", action)
