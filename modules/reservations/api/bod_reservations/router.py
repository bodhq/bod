from collections import defaultdict
from datetime import datetime, timedelta
from typing import Any, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import authorize, instant, require
from bod_core.domain.workflows import audit, check_revision, record_revision, service
from bod_core.operations.schemas import RevisionCommand
from bod_core.operations.service import execute, reject
from bod_core.users.models import utcnow
from fastapi import Query
from sqlalchemy import select

from .models import ReservableResource, ResourceReservation
from .schemas import (
    AvailabilityRead,
    AvailableResource,
    ReservationImpact,
    ReservationOccupancyInterval,
    ReservationOccupancyRead,
    ReservationRead,
    Reserve,
    ResourceCreate,
    ResourceRead,
    UpdateReservation,
    UpdateResource,
)
from .service import (
    access_permission,
    availability_details,
    availability_inputs,
    check_availability,
    event_access,
    persist_reservation,
    reservation_moves,
)

router = domain_router("/reservations", "reservations")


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
            if verified and available >= quantity:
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
            available=verified and quantity <= available,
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
        if payload.event_occurrence_id:
            event_access(current.repo, fresh, payload.event_occurrence_id)

        def apply() -> dict[str, Any]:
            entity = persist_reservation(current.repo, fresh, payload)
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
        if payload.event_occurrence_id:
            event_access(current.repo, fresh, payload.event_occurrence_id)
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
            verified = check_availability(
                current.repo,
                resource,
                payload.starts_at,
                payload.ends_at,
                payload.quantity,
                exclude_reservation_id=entity.id,
            )
            if "event_occurrence_id" in payload.model_fields_set:
                entity.event_occurrence_id = payload.event_occurrence_id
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


@router.get(
    "/event-occurrences/{occurrence_id}/impact", response_model=list[ReservationImpact]
)
def event_impact(
    occurrence_id: UUID,
    starts_at: datetime,
    ends_at: datetime,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "resource_reservations", ResourceReservation, "reservations.use"
    )

    def read(fresh: AccessContext) -> list[ReservationImpact]:
        return reservation_moves(current.repo, fresh, occurrence_id, starts_at, ends_at)

    return current.transaction(actor, access_permission(actor), read)
