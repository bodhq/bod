from collections import defaultdict
from dataclasses import dataclass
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
from bod_core.modules import definitions, hook_results
from bod_core.operations.service import (
    IdempotentCommand,
    RevisionCommand,
    execute,
    reject,
)
from bod_core.users.models import utcnow
from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import select

from .models import ReservableResource, ResourceReservation

router = APIRouter(
    prefix="/reservations",
    tags=["reservations"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


def access_permission(actor: AccessContext) -> str:
    return (
        "reservations.use"
        if "reservations.use" in actor.permissions
        else "reservations.manage"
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
    revision: str | None = None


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
            row = entity.model_dump()
            return ResourceRead.model_validate(
                row | {"revision": record_revision(row)}
            ).model_dump(mode="json")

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
        access_permission(actor),
        lambda _fresh: [
            row | {"revision": record_revision(row)}
            for row in sorted(
                current.repo.rows("reservable_resources"),
                key=lambda r: (r["name"], str(r["id"])),
            )[offset : offset + limit]
        ],
    )


class UpdateResource(RevisionCommand):
    name: str = Field(min_length=1, max_length=200)
    capacity: int = Field(ge=1, le=10000, strict=True)
    is_active: bool


@router.patch("/resources/{resource_id}", response_model=ResourceRead)
def update_resource(
    resource_id: UUID,
    payload: UpdateResource,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "reservable_resources", ReservableResource, "reservations.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            entity = current.repo.entity(ReservableResource, {"id": resource_id})
            old = entity.model_dump()
            check_revision(payload, old)
            require(
                entity.kind != "room" or payload.capacity == 1,
                "Učebna se rezervuje jako jeden celek.",
                reason="reservation_room_quantity_invalid",
            )
            if payload.is_active and entity.room_id is not None:
                require(
                    current.repo.one("rooms", id=entity.room_id)["is_active"],
                    "Místnost není aktivní.",
                    reason="reservation_room_inactive",
                )
            now = utcnow()
            points: list[tuple[datetime, int]] = []
            for row in current.repo.rows(
                "resource_reservations", resource_id=resource_id
            ):
                if row["status"] == "active" and instant(row["ends_at"]) > now:
                    points.append(
                        (max(now, instant(row["starts_at"])), row["quantity"])
                    )
                    points.append((instant(row["ends_at"]), -row["quantity"]))
            occupied = 0
            for _time, delta in sorted(points, key=lambda point: (point[0], point[1])):
                occupied += delta
                if occupied > payload.capacity:
                    reject(
                        "reservation_capacity_conflict",
                        "Nové množství je v rozporu s existujícími rezervacemi.",
                        required_quantity=occupied,
                        proposed_quantity=payload.capacity,
                    )
            entity.name = payload.name
            entity.capacity = payload.capacity
            entity.is_active = payload.is_active
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "reservations.resource_updated", entity, old)
            row = entity.model_dump()
            return ResourceRead.model_validate(
                row | {"revision": record_revision(row)}
            ).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "reservations.resource_update",
            resource_id,
            apply,
        )

    return current.transaction(actor, "reservations.manage", action)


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
    resource_name: str | None = None
    reserved_by_name: str | None = None


def availability(
    repo: DomainRepository, resource: dict[str, Any], start: datetime, end: datetime
) -> tuple[int, bool]:
    available, verified, _reasons = availability_details(repo, resource, start, end)
    return available, verified


def room_search_occupancy(
    repo: DomainRepository, room_ids: set[UUID], start: datetime, end: datetime
) -> dict[str, Any]:
    resources = repo.table("reservable_resources")
    reservations = repo.table("resource_reservations")
    occupied = set(
        repo.db.execute(
            select(resources.c.room_id)
            .select_from(
                resources.join(
                    reservations, reservations.c.resource_id == resources.c.id
                )
            )
            .where(
                resources.c.room_id.in_(room_ids),
                reservations.c.status == "active",
                reservations.c.starts_at < end,
                reservations.c.ends_at > start,
            )
        ).scalars()
    )
    return {
        "source": "reservations",
        "rooms": {
            room_id: {"occupied": room_id in occupied, "coverage_complete": True}
            for room_id in room_ids
        },
    }


def room_change_impact(
    repo: DomainRepository,
    old: dict[str, Any],
    proposed: dict[str, Any],
    starts_at: datetime,
    ends_at: datetime,
) -> list[dict[str, Any]]:
    reasons = []
    if not proposed["is_active"]:
        reasons.append("room_inactive")
    elif not old["is_active"]:
        reasons.append("room_reactivated")
    if proposed["capacity"] != old["capacity"]:
        reasons.append("capacity_review")
    if proposed["room_type_code"] != old["room_type_code"]:
        reasons.append("room_type_review")
    if any(
        old.get(key) != proposed.get(key)
        for key in ("floor_id", "x", "y", "width", "height")
    ):
        reasons.append("location_review")
    if not reasons:
        return []
    resource_ids = {
        row["id"] for row in repo.rows("reservable_resources", room_id=old["id"])
    }
    reservations = repo.table("resource_reservations")
    rows = repo.db.execute(
        select(reservations).where(
            reservations.c.resource_id.in_(resource_ids),
            reservations.c.status == "active",
            reservations.c.starts_at < ends_at,
            reservations.c.ends_at > starts_at,
        )
    ).mappings()
    return [
        {
            "source": "reservations",
            "kind": "reservation",
            "object_id": row["id"],
            "occurrence_id": None,
            "starts_at": row["starts_at"],
            "ends_at": row["ends_at"],
            "student_count": None,
            "required_room_type_code": None,
            "reasons": reasons,
        }
        for row in rows
    ]


@dataclass
class AvailabilityInputs:
    reservations: dict[UUID, list[dict[str, Any]]]
    rooms: dict[UUID, dict[str, Any]]
    unavailable_rooms: set[UUID]
    occupancy: dict[UUID, list[dict[str, Any]]] | None


def availability_details(
    repo: DomainRepository,
    resource: dict[str, Any],
    start: datetime,
    end: datetime,
    *,
    exclude_reservation_id: UUID | None = None,
    inputs: AvailabilityInputs | None = None,
) -> tuple[int, bool, list[str]]:
    points = [(start, 0), (end, 0)]
    reservations = (
        inputs.reservations.get(resource["id"], [])
        if inputs is not None
        else repo.rows("resource_reservations", resource_id=resource["id"])
    )
    for row in reservations:
        if (
            row["id"] != exclude_reservation_id
            and row["status"] == "active"
            and overlaps(start, end, instant(row["starts_at"]), instant(row["ends_at"]))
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
    reasons = ["reservation_occupancy"] if maximum else []
    if resource["room_id"]:
        room = (
            inputs.rooms[resource["room_id"]]
            if inputs is not None
            else repo.one("rooms", id=resource["room_id"])
        )
        require(room["is_active"], "Místnost není aktivní.")
        unavailable = (
            resource["room_id"] in inputs.unavailable_rooms
            if inputs is not None
            else any(
                overlaps(start, end, instant(a["starts_at"]), instant(a["ends_at"]))
                for a in repo.rows("room_unavailability", room_id=resource["room_id"])
            )
        )
        if unavailable:
            return 0, True, [*reasons, "room_unavailable"]
        sources = (
            inputs.occupancy.get(resource["room_id"], [])
            if inputs is not None and inputs.occupancy is not None
            else hook_results(
                "reservations.room_occupancy", repo, resource["room_id"], start, end
            )
        )
        if any(source.get("occupied", False) for source in sources):
            return 0, True, [*reasons, "teaching_occupancy"]
        verified = bool(sources) and all(
            source.get("coverage_complete", False) for source in sources
        )
    else:
        verified = True
    if not verified:
        reasons.append("occupancy_unverified")
    return max(0, resource["capacity"] - maximum), verified, reasons


def availability_inputs(
    repo: DomainRepository,
    resources: list[dict[str, Any]],
    start: datetime,
    end: datetime,
) -> AvailabilityInputs:
    resource_ids = {row["id"] for row in resources}
    room_ids = {row["room_id"] for row in resources if row["room_id"] is not None}
    reservations_table = repo.table("resource_reservations")
    reservations: dict[UUID, list[dict[str, Any]]] = defaultdict(list)
    for row in repo.db.execute(
        select(reservations_table).where(
            reservations_table.c.resource_id.in_(resource_ids),
            reservations_table.c.status == "active",
            reservations_table.c.starts_at < end,
            reservations_table.c.ends_at > start,
        )
    ).mappings():
        reservations[row["resource_id"]].append(dict(row))
    rooms_table = repo.table("rooms")
    rooms = {
        row["id"]: dict(row)
        for row in repo.db.execute(
            select(rooms_table).where(rooms_table.c.id.in_(room_ids))
        ).mappings()
    }
    unavailability = repo.table("room_unavailability")
    unavailable_rooms = set(
        repo.db.execute(
            select(unavailability.c.room_id).where(
                unavailability.c.room_id.in_(room_ids),
                unavailability.c.starts_at < end,
                unavailability.c.ends_at > start,
            )
        ).scalars()
    )
    hooks = [
        manifest.get("api", {}).get("hooks", {}) for manifest in definitions.values()
    ]
    can_batch = all(
        ("reservations.room_occupancy" in item)
        == ("reservations.rooms_occupancy" in item)
        for item in hooks
    )
    occupancy: dict[UUID, list[dict[str, Any]]] | None = None
    if can_batch:
        occupancy = {room_id: [] for room_id in room_ids}
        if room_ids:
            for source in hook_results(
                "reservations.rooms_occupancy", repo, room_ids, start, end
            ):
                for room_id in room_ids:
                    occupancy[room_id].append(source.get("rooms", {}).get(room_id, {}))
    return AvailabilityInputs(reservations, rooms, unavailable_rooms, occupancy)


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


@router.get(
    "/resources/{resource_id}/occupancy", response_model=ReservationOccupancyRead
)
def resource_occupancy(
    resource_id: UUID,
    starts_at: datetime,
    ends_at: datetime,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "reservable_resources", ReservableResource, "reservations.use"
    )

    def read(_fresh: AccessContext) -> ReservationOccupancyRead:
        require(
            starts_at.tzinfo is not None
            and ends_at.tzinfo is not None
            and starts_at < ends_at <= starts_at + timedelta(days=31),
            "Neplatný interval obsazenosti.",
            reason="reservation_interval_invalid",
        )
        resource = current.repo.one("reservable_resources", id=resource_id)
        require(
            resource["is_active"],
            "Zdroj není aktivní.",
            reason="reservation_resource_inactive",
        )
        table = current.repo.table("resource_reservations")
        query = select(table.c.starts_at, table.c.ends_at, table.c.quantity).where(
            table.c.resource_id == resource_id,
            table.c.status == "active",
            table.c.starts_at < ends_at,
            table.c.ends_at > starts_at,
        )
        changes: dict[datetime, int] = defaultdict(int)
        for row in current.repo.db.execute(query):
            changes[max(instant(starts_at), instant(row.starts_at))] += row.quantity
            changes[min(instant(ends_at), instant(row.ends_at))] -= row.quantity
        intervals: list[ReservationOccupancyInterval] = []
        occupied = 0
        previous: datetime | None = None
        for point, delta in sorted(changes.items()):
            if previous is not None and previous < point and occupied > 0:
                if (
                    intervals
                    and intervals[-1].ends_at == previous
                    and intervals[-1].reserved_quantity == occupied
                ):
                    intervals[-1].ends_at = point
                else:
                    intervals.append(
                        ReservationOccupancyInterval(
                            starts_at=previous,
                            ends_at=point,
                            reserved_quantity=occupied,
                        )
                    )
            occupied += delta
            previous = point
        return ReservationOccupancyRead(
            resource_id=resource_id,
            starts_at=starts_at,
            ends_at=ends_at,
            capacity=resource["capacity"],
            intervals=intervals,
        )

    return current.transaction(actor, access_permission(actor), read)


class AvailableResource(DomainRead):
    id: UUID
    name: str
    kind: Literal["room", "equipment"]
    room_id: UUID | None
    available_quantity: int
    verified: bool
    reasons: list[str]


@router.get("/resources/available", response_model=list[AvailableResource])
def available_resources(
    starts_at: datetime,
    ends_at: datetime,
    actor: CurrentContextDep,
    session: SessionDep,
    quantity: int = Query(1, ge=1, le=10000),
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session, "reservable_resources", ReservableResource, "reservations.use"
    )

    def read(_fresh: AccessContext) -> list[AvailableResource]:
        require(
            starts_at.tzinfo is not None
            and ends_at.tzinfo is not None
            and starts_at < ends_at <= starts_at + timedelta(days=31),
            "Neplatný interval dostupnosti.",
            reason="reservation_interval_invalid",
        )
        resources = sorted(
            (
                row
                for row in current.repo.rows("reservable_resources")
                if row["is_active"] and row["capacity"] >= quantity
            ),
            key=lambda row: (row["name"], str(row["id"])),
        )
        if not resources:
            return []
        inputs = availability_inputs(current.repo, resources, starts_at, ends_at)
        result = []
        for resource in resources:
            if (
                resource["room_id"]
                and not inputs.rooms[resource["room_id"]]["is_active"]
            ):
                continue
            available, verified, reasons = availability_details(
                current.repo, resource, starts_at, ends_at, inputs=inputs
            )
            if available >= quantity:
                result.append(
                    AvailableResource(
                        id=resource["id"],
                        name=resource["name"],
                        kind=resource["kind"],
                        room_id=resource["room_id"],
                        available_quantity=available,
                        verified=verified,
                        reasons=reasons,
                    )
                )
        return result[offset : offset + limit]

    return current.transaction(actor, access_permission(actor), read)


@router.get("/resources/{resource_id}/availability", response_model=AvailabilityRead)
def resource_availability(
    resource_id: UUID,
    starts_at: datetime,
    ends_at: datetime,
    actor: CurrentContextDep,
    session: SessionDep,
    quantity: int = Query(1, ge=1, le=10000),
    reservation_id: UUID | None = None,
) -> object:
    current = service(
        session, "reservable_resources", ReservableResource, "reservations.use"
    )

    def read(fresh: AccessContext) -> AvailabilityRead:
        require(
            starts_at.tzinfo is not None
            and ends_at.tzinfo is not None
            and starts_at < ends_at <= starts_at + timedelta(days=31),
            "Neplatný interval dostupnosti.",
            reason="reservation_interval_invalid",
        )
        resource = current.repo.one("reservable_resources", id=resource_id)
        if reservation_id is not None:
            reservation = current.repo.one("resource_reservations", id=reservation_id)
            authorize(
                reservation["reserved_by"] == fresh.user.id
                or "reservations.manage" in fresh.permissions,
                "Rezervace patří jinému uživateli.",
            )
            require(
                reservation["resource_id"] == resource_id
                and reservation["status"] == "active",
                "Rezervace nepatří aktivnímu zdroji.",
                reason="reservation_preview_target_invalid",
            )
        if not resource["is_active"]:
            available, verified, reasons = 0, False, ["resource_inactive"]
        elif (
            resource["room_id"]
            and not current.repo.one("rooms", id=resource["room_id"])["is_active"]
        ):
            available, verified, reasons = 0, False, ["room_inactive"]
        else:
            available, verified, reasons = availability_details(
                current.repo,
                resource,
                starts_at,
                ends_at,
                exclude_reservation_id=reservation_id,
            )
        if quantity > available:
            reasons.append("quantity_unavailable")
        return AvailabilityRead(
            resource_id=resource_id,
            starts_at=starts_at,
            ends_at=ends_at,
            requested_quantity=quantity,
            available_quantity=available,
            available=quantity <= available,
            verified=verified,
            reasons=reasons,
        )

    return current.transaction(actor, access_permission(actor), read)


@router.post("", response_model=ReservationRead, status_code=201)
def reserve(payload: Reserve, actor: CurrentContextDep, session: SessionDep) -> object:
    current = service(
        session, "resource_reservations", ResourceReservation, "reservations.use"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            require(
                payload.starts_at.tzinfo is not None
                and payload.ends_at.tzinfo is not None
                and payload.starts_at
                < payload.ends_at
                <= payload.starts_at + timedelta(days=31),
                "Rezervace musí mít časové pásmo a délku nejvýše 31 dnů.",
                reason="reservation_interval_invalid",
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
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    resource_id: UUID | None = None,
    status: Literal["active", "cancelled"] | None = None,
) -> object:
    current = service(
        session, "resource_reservations", ResourceReservation, "reservations.use"
    )

    def read(fresh: AccessContext) -> list[dict[str, Any]]:
        require(
            (date_from is None and date_to is None)
            or (
                date_from is not None
                and date_to is not None
                and date_from.tzinfo is not None
                and date_to.tzinfo is not None
                and date_from < date_to <= date_from + timedelta(days=366)
            ),
            "Neplatný interval rezervací.",
            reason="reservation_interval_invalid",
        )
        table = current.repo.table("resource_reservations")
        query = select(table)
        if "reservations.manage" not in fresh.permissions:
            query = query.where(table.c.reserved_by == fresh.user.id)
        if resource_id is not None:
            query = query.where(table.c.resource_id == resource_id)
        if status is not None:
            query = query.where(table.c.status == status)
        if date_from is not None and date_to is not None:
            query = query.where(
                table.c.starts_at < date_to, table.c.ends_at > date_from
            )
        rows = [
            dict(row)
            for row in current.repo.db.execute(
                query.order_by(table.c.starts_at, table.c.id)
                .offset(offset)
                .limit(limit)
            ).mappings()
        ]
        if not rows:
            return []
        resources = current.repo.table("reservable_resources")
        users = current.repo.table("users")
        names = {
            row.id: row.name
            for row in current.repo.db.execute(
                select(resources.c.id, resources.c.name).where(
                    resources.c.id.in_({r["resource_id"] for r in rows})
                )
            )
        }
        people = current.repo.db.execute(
            select(
                users.c.id,
                users.c.display_name,
                users.c.first_name,
                users.c.last_name,
                users.c.username,
            ).where(users.c.id.in_({r["reserved_by"] for r in rows}))
        ).mappings()
        person_names = {
            person["id"]: person["display_name"]
            or " ".join(
                part for part in (person["first_name"], person["last_name"]) if part
            )
            or person["username"]
            for person in people
        }
        return [
            row
            | {
                "revision": record_revision(row),
                "resource_name": names.get(row["resource_id"]),
                "reserved_by_name": person_names.get(row["reserved_by"]),
            }
            for row in rows
        ]

    return current.transaction(actor, access_permission(actor), read)


class UpdateReservation(RevisionCommand):
    starts_at: datetime
    ends_at: datetime
    quantity: int = Field(default=1, ge=1, le=10000, strict=True)
    purpose: str = Field(min_length=1, max_length=1000)


@router.patch("/{reservation_id}", response_model=ReservationRead)
def update_reservation(
    reservation_id: UUID,
    payload: UpdateReservation,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "resource_reservations", ResourceReservation, "reservations.use"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        existing = current.repo.one("resource_reservations", id=reservation_id)
        authorize(
            existing["reserved_by"] == fresh.user.id
            or "reservations.manage" in fresh.permissions,
            "Rezervace patří jinému uživateli.",
        )

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(ResourceReservation, {"id": reservation_id})
            old = entity.model_dump()
            authorize(
                entity.reserved_by == fresh.user.id
                or "reservations.manage" in fresh.permissions,
                "Rezervace patří jinému uživateli.",
            )
            check_revision(payload, old)
            require(
                entity.status == "active",
                "Zrušenou rezervaci nelze změnit.",
                reason="reservation_inactive",
            )
            require(
                payload.starts_at.tzinfo is not None
                and payload.ends_at.tzinfo is not None
                and payload.starts_at
                < payload.ends_at
                <= payload.starts_at + timedelta(days=31),
                "Neplatný interval rezervace.",
                reason="reservation_interval_invalid",
            )
            resource = current.repo.one("reservable_resources", id=entity.resource_id)
            require(
                resource["is_active"],
                "Zdroj není aktivní.",
                reason="reservation_resource_inactive",
            )
            available, verified, _reasons = availability_details(
                current.repo,
                resource,
                payload.starts_at,
                payload.ends_at,
                exclude_reservation_id=entity.id,
            )
            if available < payload.quantity:
                reject(
                    "reservation_capacity_exceeded",
                    "Zdroj není v požadovaném intervalu dostupný.",
                    available_quantity=available,
                    requested_quantity=payload.quantity,
                )
            entity.starts_at = payload.starts_at
            entity.ends_at = payload.ends_at
            entity.quantity = payload.quantity
            entity.purpose = payload.purpose
            entity.availability_verified = verified
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "reservations.updated", entity, old)
            row = entity.model_dump()
            return ReservationRead.model_validate(
                row | {"revision": record_revision(row)}
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "reservations.update", reservation_id, apply
        )

    return current.transaction(actor, access_permission(actor), action)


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
        existing = current.repo.one("resource_reservations", id=reservation_id)
        authorize(
            existing["reserved_by"] == fresh.user.id
            or "reservations.manage" in fresh.permissions,
            "Rezervace patří jinému uživateli.",
        )

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(ResourceReservation, {"id": reservation_id})
            old = entity.model_dump()
            authorize(
                entity.reserved_by == fresh.user.id
                or "reservations.manage" in fresh.permissions,
                "Rezervace patří jinému uživateli.",
            )
            check_revision(payload, old)
            require(
                entity.status == "active",
                "Rezervace je již zrušená.",
                reason="reservation_inactive",
            )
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

    return current.transaction(actor, access_permission(actor), action)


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


def timetable_change_impacts(
    repo: DomainRepository,
    before: list[dict[str, Any]],
    after: list[dict[str, Any]],
    actor: AccessContext | None,
) -> list[dict[str, Any]]:
    resources = {
        row["id"]: row["room_id"]
        for row in repo.rows("reservable_resources")
        if row["room_id"] is not None
    }
    result: dict[tuple[UUID, UUID], dict[str, Any]] = {}
    for lesson, proposed in [(row, False) for row in before] + [
        (row, True) for row in after
    ]:
        if lesson["room_id"] is None:
            continue
        for reservation in repo.rows("resource_reservations", status="active"):
            if resources.get(reservation["resource_id"]) != lesson[
                "room_id"
            ] or not overlaps(
                lesson["starts_at"],
                lesson["ends_at"],
                reservation["starts_at"],
                reservation["ends_at"],
            ):
                continue
            key = (lesson["lesson_occurrence_id"], reservation["id"])
            blocking = proposed and lesson["change_type"] != "cancelled"
            result[key] = {
                "occurrence_id": key[0],
                "source_type": "resource_reservations",
                "source_id": key[1],
                "disposition": "conflict"
                if blocking or result.get(key, {}).get("blocking")
                else "review",
                "blocking": blocking or result.get(key, {}).get("blocking", False),
            }
    return list(result.values())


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
