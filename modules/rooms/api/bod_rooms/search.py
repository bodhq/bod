from datetime import datetime, timedelta
from typing import Annotated, Literal
from uuid import UUID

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
from bod_core.modules import enabled, hook_results
from bod_core.operations.service import digest
from bod_core.users.models import utcnow
from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import select

from .domain_service import RoomsDomainService
from .equipment import (
    EquipmentChoice,
    authorize_room_read,
    equipment_by_room,
    room_read_permission,
)
from .resources import RESOURCES
from .schemas import RoomsCreate, RoomsPatch, RoomsRead

router = APIRouter(
    prefix="/rooms",
    tags=["room availability"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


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


@router.post("/{room_id}/impact-preview", response_model=RoomImpactPreview)
def room_impact_preview(
    room_id: UUID,
    payload: RoomImpactRequest,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = RoomsDomainService(
        session, next(item for item in RESOURCES if item.name == "rooms")
    )

    def read(fresh: AccessContext) -> RoomImpactPreview:
        require(
            payload.starts_at.tzinfo is not None
            and payload.ends_at.tzinfo is not None
            and payload.starts_at
            < payload.ends_at
            <= payload.starts_at + timedelta(days=366)
            and payload.ends_at > utcnow(),
            "Neplatný interval náhledu dopadu.",
            reason="room_impact_interval_invalid",
        )
        require(
            bool(payload.changes.model_fields_set),
            "Zadej alespoň jednu změnu.",
            reason="room_impact_changes_missing",
        )
        old = current.repo.one("rooms", id=room_id)
        proposed = old | payload.changes.model_dump(exclude_unset=True)
        RoomsCreate.model_validate(
            {
                key: value
                for key, value in proposed.items()
                if key in RoomsCreate.model_fields
            }
        )
        current.repo.one("room_types", code=proposed["room_type_code"])
        current.validate(proposed, old, fresh)
        require(
            not any(
                row["id"] != room_id and row["code"] == proposed["code"]
                for row in current.repo.rows("rooms")
            ),
            "Kód místnosti se již používá.",
            reason="room_code_conflict",
        )
        starts_at = max(payload.starts_at, utcnow())
        impacts = [
            RoomImpactItem.model_validate(item)
            for source in hook_results(
                "rooms.change_impact",
                current.repo,
                old,
                proposed,
                starts_at,
                payload.ends_at,
            )
            for item in source
        ]
        impacts.sort(
            key=lambda item: (item.starts_at, item.source, str(item.object_id))
        )
        checked = [name for name in ("timetable", "reservations") if enabled(name)]
        return RoomImpactPreview(
            room=RoomsRead.model_validate(old),
            proposed=RoomsRead.model_validate(proposed),
            starts_at=starts_at,
            ends_at=payload.ends_at,
            preview_revision=digest(
                {
                    "room": old,
                    "proposed": proposed,
                    "starts_at": starts_at,
                    "ends_at": payload.ends_at,
                    "impacts": [item.model_dump(mode="json") for item in impacts],
                }
            ),
            sources_checked=checked,
            impacts=impacts,
        )

    return current.transaction(actor, "rooms.manage", read)


@router.get("/availability", response_model=list[RoomAvailabilityRead])
def room_availability(
    starts_at: datetime,
    ends_at: datetime,
    actor: CurrentContextDep,
    session: SessionDep,
    minimum_capacity: int = Query(1, ge=1, le=10000),
    room_type_code: str | None = Query(None, min_length=1, max_length=50),
    equipment_code: Annotated[list[str] | None, Query(max_length=20)] = None,
    minimum_equipment_quantity: int = Query(
        1,
        ge=1,
        le=10000,
        description="Stejné minimální množství pro každý vybraný druh vybavení.",
    ),
    q: str = Query("", max_length=100),
    available_only: bool = False,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    resource = next(item for item in RESOURCES if item.name == "rooms")
    current = RoomsDomainService(session, resource)

    def read(fresh: AccessContext) -> list[RoomAvailabilityRead]:
        authorize_room_read(fresh)
        require(
            starts_at.tzinfo is not None
            and ends_at.tzinfo is not None
            and starts_at < ends_at <= starts_at + timedelta(days=31),
            "Neplatný interval dostupnosti.",
            reason="room_availability_interval_invalid",
        )
        types = {row["code"]: row["name"] for row in current.repo.rows("room_types")}
        require(
            room_type_code is None or room_type_code in types,
            "Neznámý typ učebny.",
            reason="room_type_unknown",
        )
        query = q.strip().casefold()
        rooms = sorted(
            (
                row
                for row in current.repo.rows("rooms")
                if row["is_active"]
                and row["capacity"] >= minimum_capacity
                and (room_type_code is None or row["room_type_code"] == room_type_code)
                and (
                    not query
                    or query in row["code"].casefold()
                    or query in (row["name"] or "").casefold()
                )
            ),
            key=lambda row: (row["code"], str(row["id"])),
        )
        required_equipment = set(equipment_code or [])
        require(
            bool(required_equipment) or minimum_equipment_quantity == 1,
            "Minimální množství vyžaduje filtr druhu vybavení.",
            reason="room_equipment_quantity_without_type",
        )
        require(
            len(required_equipment) == len(equipment_code or []),
            "Typ vybavení je ve filtru uveden vícekrát.",
            reason="room_equipment_filter_duplicate",
        )
        known_equipment = {
            row["code"]
            for row in current.repo.rows("room_equipment_types")
            if row["is_active"]
        }
        require(
            required_equipment <= known_equipment,
            "Filtr obsahuje neznámý nebo neaktivní typ vybavení.",
            reason="room_equipment_filter_invalid",
        )
        equipment = equipment_by_room(current.repo, {row["id"] for row in rooms})
        rooms = [
            room
            for room in rooms
            if required_equipment
            <= {
                item.code
                for item in equipment[room["id"]]
                if item.is_active and item.quantity >= minimum_equipment_quantity
            }
        ]
        identities = {row["id"] for row in rooms}
        sources = (
            {
                item["source"]: item["rooms"]
                for item in hook_results(
                    "rooms.occupancy", current.repo, identities, starts_at, ends_at
                )
            }
            if identities
            else {}
        )
        unavailability = current.repo.table("room_unavailability")
        unavailable = set(
            current.repo.db.execute(
                select(unavailability.c.room_id).where(
                    unavailability.c.room_id.in_(identities),
                    unavailability.c.starts_at < ends_at,
                    unavailability.c.ends_at > starts_at,
                )
            ).scalars()
        )
        output = []
        for room in rooms:
            reasons = []
            if room["id"] in unavailable:
                reasons.append("room_unavailable")
            timetable = sources.get("timetable", {}).get(room["id"])
            reservations = sources.get("reservations", {}).get(room["id"])
            if timetable and timetable["occupied"]:
                reasons.append("timetable_occupied")
            if reservations and reservations["occupied"]:
                reasons.append("reservation_occupied")
            if not timetable or not timetable["coverage_complete"]:
                reasons.append("timetable_coverage_missing")
            if enabled("reservations") and (
                not reservations or not reservations["coverage_complete"]
            ):
                reasons.append("reservation_coverage_missing")
            occupied = bool(
                set(reasons)
                & {"room_unavailable", "timetable_occupied", "reservation_occupied"}
            )
            unverified = bool(
                set(reasons)
                & {"timetable_coverage_missing", "reservation_coverage_missing"}
            )
            status = (
                "occupied" if occupied else "unverified" if unverified else "available"
            )
            if available_only and status != "available":
                continue
            output.append(
                RoomAvailabilityRead.model_validate(
                    room
                    | {
                        "room_type_name": types[room["room_type_code"]],
                        "equipment": equipment[room["id"]],
                        "status": status,
                        "reasons": reasons,
                    }
                )
            )
        return output[offset : offset + limit]

    return current.transaction(actor, room_read_permission(actor), read)
