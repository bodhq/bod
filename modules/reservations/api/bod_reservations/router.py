from datetime import datetime, timedelta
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
from bod_core.domain.services import authorize, instant, overlaps, require
from bod_core.domain.workflows import audit, check_revision, record_revision, service
from bod_core.modules import hook_results
from bod_core.operations.service import (
    IdempotentCommand,
    RevisionCommand,
    execute,
    reject,
)
from bod_core.users.models import utcnow
from fastapi import APIRouter, Depends, Query
from pydantic import Field

from .models import ReservableResource, ResourceReservation

router = APIRouter(
    prefix="/reservations",
    tags=["reservations"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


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


@router.post("/resources", response_model=ResourceRead, status_code=201)
def create_resource(
    payload: ResourceCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "reservable_resources", ReservableResource, "reservations.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            require(
                (payload.kind == "room") == bool(payload.room_id),
                "Místnost vyžaduje vazbu na evidovanou učebnu.",
            )
            if payload.room_id:
                require(payload.capacity == 1, "Učebna se rezervuje jako jeden celek.")
                require(
                    current.repo.one("rooms", id=payload.room_id)["is_active"],
                    "Místnost není aktivní.",
                )
            entity = ReservableResource(**payload.model_dump(exclude={"command_id"}))
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "reservations.resource_created", entity)
            return ResourceRead.model_validate(entity).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "reservations.resource_create", None, apply
        )

    return current.transaction(actor, "reservations.manage", action)


@router.get("/resources", response_model=list[ResourceRead])
def resources(
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session, "reservable_resources", ReservableResource, "reservations.use"
    )
    return current.transaction(
        actor,
        "reservations.use",
        lambda _fresh: sorted(
            current.repo.rows("reservable_resources"),
            key=lambda r: (r["name"], str(r["id"])),
        )[offset : offset + limit],
    )


class Reserve(IdempotentCommand):
    resource_id: UUID
    starts_at: datetime
    ends_at: datetime
    quantity: int = Field(default=1, ge=1, le=10000, strict=True)
    purpose: str = Field(min_length=1, max_length=1000)


class ReservationRead(DomainRead):
    id: UUID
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


def availability(
    repo: DomainRepository, resource: dict[str, Any], start: datetime, end: datetime
) -> tuple[int, bool]:
    points = [(start, 0), (end, 0)]
    for row in repo.rows("resource_reservations", resource_id=resource["id"]):
        if row["status"] == "active" and overlaps(
            start, end, instant(row["starts_at"]), instant(row["ends_at"])
        ):
            points.extend(
                [
                    (max(start, instant(row["starts_at"])), row["quantity"]),
                    (min(end, instant(row["ends_at"])), -row["quantity"]),
                ]
            )
    occupied = maximum = 0
    for _time, delta in sorted(points, key=lambda p: (p[0], p[1])):
        occupied += delta
        maximum = max(maximum, occupied)
    if resource["room_id"]:
        room = repo.one("rooms", id=resource["room_id"])
        require(room["is_active"], "Místnost není aktivní.")
        if any(
            overlaps(start, end, instant(a["starts_at"]), instant(a["ends_at"]))
            for a in repo.rows("room_unavailability", room_id=resource["room_id"])
        ):
            return 0, True
        sources = hook_results(
            "reservations.room_occupancy", repo, resource["room_id"], start, end
        )
        if any(source.get("occupied", False) for source in sources):
            return 0, True
        verified = bool(sources) and all(
            source.get("coverage_complete", False) for source in sources
        )
    else:
        verified = True
    return max(0, resource["capacity"] - maximum), verified


@router.post("", response_model=ReservationRead, status_code=201)
def reserve(payload: Reserve, actor: CurrentContextDep, session: SessionDep) -> object:
    current = service(
        session, "resource_reservations", ResourceReservation, "reservations.use"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            require(
                payload.starts_at
                < payload.ends_at
                <= payload.starts_at + timedelta(days=31),
                "Rezervace musí mít kladnou délku nejvýše 31 dnů.",
            )
            resource = current.repo.one("reservable_resources", id=payload.resource_id)
            require(resource["is_active"], "Zdroj není aktivní.")
            available, verified = availability(
                current.repo, resource, payload.starts_at, payload.ends_at
            )
            if available < payload.quantity:
                reject(
                    "reservation_capacity_exceeded",
                    "Zdroj není v požadovaném intervalu dostupný.",
                    available_quantity=available,
                    requested_quantity=payload.quantity,
                )
            entity = ResourceReservation(
                **payload.model_dump(exclude={"command_id"}),
                reserved_by=fresh.user.id,
                availability_verified=verified,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "reservations.created", entity)
            row = entity.model_dump()
            return ReservationRead.model_validate(
                row | {"revision": record_revision(row)}
            ).model_dump(mode="json")

        return execute(current.repo, fresh, payload, "reservations.create", None, apply)

    return current.transaction(actor, "reservations.use", action)


@router.get("", response_model=list[ReservationRead])
def reservations(
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session, "resource_reservations", ResourceReservation, "reservations.use"
    )
    return current.transaction(
        actor,
        "reservations.use",
        lambda fresh: [
            r | {"revision": record_revision(r)}
            for r in sorted(
                current.repo.rows("resource_reservations"),
                key=lambda r: (r["starts_at"], str(r["id"])),
            )
            if r["reserved_by"] == fresh.user.id
            or "reservations.manage" in fresh.permissions
        ][offset : offset + limit],
    )


@router.post("/{reservation_id}/cancel", response_model=ReservationRead)
def cancel(
    reservation_id: UUID,
    payload: RevisionCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "resource_reservations", ResourceReservation, "reservations.use"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            entity = current.repo.entity(ResourceReservation, {"id": reservation_id})
            old = entity.model_dump()
            authorize(
                entity.reserved_by == fresh.user.id
                or "reservations.manage" in fresh.permissions,
                "Rezervace patří jinému uživateli.",
            )
            check_revision(payload, old)
            entity.status = "cancelled"
            entity.cancelled_at = utcnow()
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "reservations.cancelled", entity, old)
            row = entity.model_dump()
            return ReservationRead.model_validate(
                row | {"revision": record_revision(row)}
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "reservations.cancel", reservation_id, apply
        )

    return current.transaction(actor, "reservations.use", action)


def timetable_additional_issues(
    repo: DomainRepository, lessons: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    resources = {
        r["id"]: r["room_id"] for r in repo.rows("reservable_resources") if r["room_id"]
    }
    result = []
    for reservation in repo.rows("resource_reservations"):
        if (
            reservation["status"] != "active"
            or reservation["resource_id"] not in resources
        ):
            continue
        for lesson in lessons:
            if lesson["room_id"] == resources[reservation["resource_id"]] and overlaps(
                lesson["starts_at"],
                lesson["ends_at"],
                instant(reservation["starts_at"]),
                instant(reservation["ends_at"]),
            ):
                result.append(
                    {
                        "code": "reservation_collision",
                        "message": "Učebna je obsazena rezervací.",
                        "entry_ids": [lesson["timetable_entry_id"]],
                        "room_id": lesson["room_id"],
                        "first_date": lesson["starts_at"].date(),
                    }
                )
    return result


def media_authorize(
    repo: DomainRepository,
    actor: AccessContext,
    source_type: str,
    source_id: UUID,
    write: bool,
) -> bool | None:
    if source_type != "resource_reservations":
        return None
    rows = repo.rows(source_type, id=source_id)
    return bool(
        rows
        and (
            "reservations.manage" in actor.permissions
            or "reservations.use" in actor.permissions
            and rows[0]["reserved_by"] == actor.user.id
        )
    )
