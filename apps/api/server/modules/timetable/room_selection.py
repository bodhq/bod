"""Room constraints shared by planning, placement and publication."""

from datetime import date
from typing import Any

from server.core.domain.repository import DomainRepository
from server.modules.school.repository import RosterSnapshot


def room_type_matches(assignment: dict[str, Any], room: dict[str, Any]) -> bool:
    required_type = assignment["required_room_type_code"]
    return required_type is None or room["room_type_code"] == required_type


def suitable_rooms(
    assignment: dict[str, Any], rooms: list[dict[str, Any]], student_count: int
) -> list[dict[str, Any]]:
    """Return candidates; a planner must still check time collisions and absences."""
    return sorted(
        (
            room
            for room in rooms
            if room["is_active"]
            and room["capacity"] >= student_count
            and room_type_matches(assignment, room)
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
    return suitable_rooms(assignment, repo.rows("rooms"), size)
