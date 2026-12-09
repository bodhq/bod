"""Timetable invariants contributed to mutations of prerequisite agendas."""

from datetime import date
from typing import Any

from bod_core.domain.repository import DomainRepository
from bod_core.domain.services import conflict
from bod_core.users.models import utcnow
from bod_school.validation import validate_group_source

from .repository import SCHOOL_ZONE
from .services import validate_published


def roster_changed(repo: DomainRepository, rows: list[dict[str, Any]]) -> None:
    start = min(row["valid_from"] for row in rows)
    end = max(row["valid_to"] or date.max for row in rows)
    # Membership changes protect history; current room properties affect today onward.
    validate_published(repo, date_from=start, date_to=end, check_resources=False)
    validate_published(
        repo, date_from=max(start, utcnow().astimezone(SCHOOL_ZONE).date()), date_to=end
    )


def rooms_changed(repo: DomainRepository) -> None:
    validate_published(repo, date_from=utcnow().astimezone(SCHOOL_ZONE).date())


def school_before_write(
    repo: DomainRepository, table: str, data: dict[str, Any], old: dict[str, Any] | None
) -> None:
    if old is None:
        return
    if table == "school_years" and any(
        plan["frozen_at"] is not None
        for plan in repo.rows("teaching_plans", school_year_id=old["id"])
    ):
        conflict(
            data["starts_on"] != old["starts_on"] or data["ends_on"] != old["ends_on"],
            "Školní rok zmrazeného plánu nesmí změnit své hranice.",
        )
    if table == "teaching_groups" and repo.rows(
        "teaching_assignments", group_id=old["id"]
    ):
        validate_group_source(data, old)


def teaches_group(
    repo: DomainRepository, actor: Any, group_id: Any, day: Any, subject_id: Any
) -> bool:
    plans = {p["id"]: p for p in repo.rows("teaching_plans")}
    years = {y["id"]: y for y in repo.rows("school_years")}
    return any(
        a["teacher_id"] == actor.user.id
        and a["group_id"] == group_id
        and (subject_id is None or a["subject_id"] == subject_id)
        and years[plans[a["teaching_plan_id"]]["school_year_id"]]["starts_on"]
        <= day
        < years[plans[a["teaching_plan_id"]]["school_year_id"]]["ends_on"]
        for a in repo.rows("teaching_assignments")
    )


def room_occupancy(
    repo: DomainRepository, room_id: Any, start: Any, end: Any
) -> dict[str, bool]:
    from datetime import timedelta
    from zoneinfo import ZoneInfo

    from bod_core.domain.services import overlaps

    from .repository import resolved_lessons

    versions = [
        v
        for v in repo.rows("timetable_versions")
        if v["status"] in {"published", "archived"}
        and not v.get("is_fully_replaced", False)
    ]
    plans = {p["id"]: p for p in repo.rows("teaching_plans")}
    years = {y["id"]: y for y in repo.rows("school_years")}
    lessons = []
    coverage = False
    for version in versions:
        plan = plans[version["teaching_plan_id"]]
        year = years[plan["school_year_id"]]
        zone = ZoneInfo(plan["timezone"])
        first = start.astimezone(zone).date()
        last = (end - timedelta(microseconds=1)).astimezone(zone).date()
        lessons.extend(
            resolved_lessons(
                repo, [version], date_from=first, date_to=last + timedelta(days=1)
            )
        )
        coverage = coverage or (
            max(version["valid_from"], year["starts_on"])
            <= first
            <= last
            < min(version["valid_to"] or year["ends_on"], year["ends_on"])
        )
    return {
        "occupied": any(
            r["room_id"] == room_id
            and overlaps(start, end, r["starts_at"], r["ends_at"])
            for r in lessons
        )
        or any(
            row["room_id"] == room_id
            and overlaps(start, end, row["starts_at"], row["ends_at"])
            for row in repo.rows("timetable_extra_lessons", status="published")
        ),
        "coverage_complete": coverage,
    }


def acknowledge_command(
    repo: DomainRepository, actor: Any, command_id: Any
) -> list[dict[str, Any]]:
    return repo.rows(
        "timetable_commands", actor_id=actor.user.id, command_id=command_id
    )
