from collections import defaultdict
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import authorize, instant, overlaps, require
from bod_core.modules import definitions, hook_results
from bod_core.operations.service import reject
from sqlalchemy import select

from .models import ResourceReservation
from .schemas import AvailabilityInputs, ReservationImpact, Reserve


def access_permission(actor: AccessContext) -> str:
    return (
        "reservations.use"
        if "reservations.use" in actor.permissions
        else "reservations.manage"
    )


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
            reservations.c.starts_at < instant(ends_at).astimezone(UTC),
            reservations.c.ends_at > instant(starts_at).astimezone(UTC),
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


def check_availability(
    repo: DomainRepository,
    resource: dict[str, Any],
    starts_at: datetime,
    ends_at: datetime,
    quantity: int,
    *,
    exclude_reservation_id: UUID | None = None,
    series: bool = False,
) -> bool:
    require(
        resource["is_active"],
        "Zdroj není aktivní.",
        reason="reservation_resource_inactive",
    )
    available, verified, reasons = availability_details(
        repo,
        resource,
        starts_at,
        ends_at,
        exclude_reservation_id=exclude_reservation_id,
    )
    if available < quantity:
        reject(
            "reservation_capacity_exceeded",
            "Zdroj není v požadovaném intervalu dostupný.",
            available_quantity=available,
            requested_quantity=quantity,
            reasons=reasons,
        )
    require(
        verified,
        "Pokrytí obsazenosti není ověřené.",
        reason="reservation_series_coverage_unverified"
        if series
        else "reservation_coverage_unverified",
        context={"reasons": reasons},
    )
    return verified


def persist_reservation(
    repo: DomainRepository,
    fresh: AccessContext,
    payload: Reserve,
    *,
    series_id: UUID | None = None,
    series_position: int | None = None,
) -> ResourceReservation:
    require(
        payload.starts_at.tzinfo is not None
        and payload.ends_at.tzinfo is not None
        and payload.starts_at
        < payload.ends_at
        <= payload.starts_at + timedelta(days=31),
        "Rezervace musí mít časové pásmo a délku nejvýše 31 dnů.",
        reason="reservation_interval_invalid",
    )
    resource = repo.one("reservable_resources", id=payload.resource_id)
    verified = check_availability(
        repo,
        resource,
        payload.starts_at,
        payload.ends_at,
        payload.quantity,
        series=series_id is not None,
    )
    entity = ResourceReservation(
        **payload.model_dump(exclude={"command_id"}),
        reserved_by=fresh.user.id,
        availability_verified=verified,
        series_id=series_id,
        series_position=series_position,
    )
    repo.add(entity)
    repo.flush()
    return entity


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


def event_access(
    repo: DomainRepository, actor: AccessContext, identity: UUID
) -> dict[str, Any]:
    results = hook_results("reservations.event_occurrence", repo, actor, identity)
    authorize(
        len(results) == 1 and bool(results[0]), "Výskyt není dostupný pořadateli."
    )
    return dict(results[0])


def reservation_moves(
    repo: DomainRepository,
    fresh: AccessContext,
    occurrence_id: UUID,
    starts_at: datetime,
    ends_at: datetime,
) -> list[ReservationImpact]:
    from bod_core.domain.workflows import record_revision

    occurrence = event_access(repo, fresh, occurrence_id)
    require(
        starts_at.tzinfo is not None
        and ends_at.tzinfo is not None
        and starts_at < ends_at,
        "Zkontrolujte termín akce.",
        reason="reservation_interval_invalid",
    )
    result = []
    for row in repo.rows(
        "resource_reservations", event_occurrence_id=occurrence_id, status="active"
    ):
        if (
            row["reserved_by"] != fresh.user.id
            and "reservations.manage" not in fresh.permissions
        ):
            continue
        start = instant(starts_at) + (
            instant(row["starts_at"]) - instant(occurrence["starts_at"])
        )
        end = instant(ends_at) + (
            instant(row["ends_at"]) - instant(occurrence["ends_at"])
        )
        require(
            start < end <= start + timedelta(days=31),
            "Zkontrolujte délku rezervace.",
            reason="reservation_interval_invalid",
        )
        resource = repo.one("reservable_resources", id=row["resource_id"])
        quantity, verified, reasons = availability_details(
            repo, resource, start, end, exclude_reservation_id=row["id"]
        )
        result.append(
            ReservationImpact(
                reservation_id=row["id"],
                resource_id=row["resource_id"],
                starts_at=row["starts_at"],
                ends_at=row["ends_at"],
                proposed_start=start,
                proposed_end=end,
                available_quantity=quantity,
                verified=verified,
                reasons=reasons,
                can_move=resource["is_active"] and quantity >= row["quantity"],
                revision=record_revision(row),
            )
        )
    return result
