"""Room constraints shared by planning, placement and publication."""

from datetime import date
from typing import Any

from bod_core.domain.repository import DomainRepository
from bod_school.repository import RosterSnapshot


def room_type_matches(assignment: dict[str, Any], room: dict[str, Any]) -> bool:
    required_type = assignment["required_room_type_code"]
    return required_type is None or room["room_type_code"] == required_type


def requires_room(assignment: dict[str, Any]) -> bool:
    return assignment["required_room_type_code"] is not None or bool(
        assignment.get("required_fixed_equipment", {})
    )


def room_equipment_matches(
    repo: DomainRepository, assignment: dict[str, Any], room: dict[str, Any]
) -> bool:
    requirements = assignment.get("required_fixed_equipment", {})
    if not requirements:
        return True
    active = {
        row["code"] for row in repo.rows("room_equipment_types") if row["is_active"]
    }
    quantities = {
        row["equipment_code"]: row["quantity"]
        for row in repo.rows("room_fixed_equipment", room_id=room["id"])
    }
    return all(
        code in active and quantities.get(code, 0) >= quantity
        for code, quantity in requirements.items()
    )


def suitable_rooms(
    assignment: dict[str, Any],
    rooms: list[dict[str, Any]],
    student_count: int,
    *,
    repo: DomainRepository | None = None,
) -> list[dict[str, Any]]:
    """Return candidates; a planner must still check time collisions and absences."""
    return sorted(
        (
            room
            for room in rooms
            if room["is_active"]
            and room["capacity"] >= student_count
            and room_type_matches(assignment, room)
            and (
                not assignment.get("required_fixed_equipment")
                or repo is not None
                and room_equipment_matches(repo, assignment, room)
            )
        ),
        key=lambda room: (room["code"], str(room["id"])),
    )


def roster_boundaries(repo: DomainRepository, start: date, end: date) -> set[date]:
    """Membership is constant between enrollment and membership boundaries."""
    return {start} | {
        day
        for row in [
            *repo.rows("class_enrollments"),
            *repo.rows("teaching_group_memberships"),
        ]
        for day in (row["valid_from"], row["valid_to"])
        if day is not None and start <= day < end
    }


def assignment_rooms(
    repo: DomainRepository, version: dict[str, Any], assignment: dict[str, Any]
) -> list[dict[str, Any]]:
    plan = repo.one("teaching_plans", id=version["teaching_plan_id"])
    year = repo.one("school_years", id=plan["school_year_id"])
    start = version["valid_from"] or year["starts_on"]
    end = version["valid_to"] or year["ends_on"]
    roster = RosterSnapshot(repo)
    size = max(
        len(roster.students(assignment["group_id"], day))
        for day in roster_boundaries(repo, start, end)
    )
    return suitable_rooms(assignment, repo.rows("rooms"), size, repo=repo)
