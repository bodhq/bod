"""Timetable invariants contributed to mutations of prerequisite agendas."""

from typing import Any, cast
from uuid import UUID

from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import conflict
from bod_core.users.models import utcnow
from bod_school.validation import validate_group_source

from .repository import SCHOOL_ZONE
from .validation import validate_published


def roster_changed(repo: DomainRepository, rows: list[dict[str, Any]]) -> None:
    years = {row["id"]: row for row in repo.rows("school_years")}
    classes = {row["id"]: row for row in repo.rows("classes")}
    groups = {row["id"]: row for row in repo.rows("teaching_groups")}
    intervals = []
    for row in rows:
        parent = (
            classes[row["class_id"]] if "class_id" in row else groups[row["group_id"]]
        )
        year = years[parent["school_year_id"]]
        intervals.append(
            (
                row["student_id"],
                row.get("class_id"),
                row.get("group_id"),
                max(row["valid_from"], year["starts_on"]),
                min(row["valid_to"] or year["ends_on"], year["ends_on"]),
            )
        )
    # uzavreni otevreneho intervalu hranici roku nemeni skutecne clenstvi
    if len(intervals) == 2 and intervals[0] == intervals[1]:
        return
    relevant = [row for row in intervals if row[3] < row[4]]
    if not relevant:
        return
    start = min(row[3] for row in relevant)
    end = max(row[4] for row in relevant)
    # zmeny clenstvi chrani historii, soucasne vlastnosti uceben plati od dneska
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
        a["teacher_id"] == actor.person_id
        and a["group_id"] == group_id
        and (subject_id is None or a["subject_id"] == subject_id)
        and years[plans[a["teaching_plan_id"]]["school_year_id"]]["starts_on"]
        <= day
        < years[plans[a["teaching_plan_id"]]["school_year_id"]]["ends_on"]
        for a in repo.rows("teaching_assignments")
    )


def teaching_choices(
    repo: DomainRepository, actor: Any, day: Any
) -> list[dict[str, Any]]:
    if actor.context_type != "teacher":
        return []
    plans = {p["id"]: p for p in repo.rows("teaching_plans")}
    years = {y["id"]: y for y in repo.rows("school_years")}
    return [
        {
            "group_id": assignment["group_id"],
            "subject_id": assignment["subject_id"],
            "school_year_id": plans[assignment["teaching_plan_id"]]["school_year_id"],
        }
        for assignment in repo.rows("teaching_assignments", teacher_id=actor.person_id)
        if years[plans[assignment["teaching_plan_id"]]["school_year_id"]]["starts_on"]
        <= day
        < years[plans[assignment["teaching_plan_id"]]["school_year_id"]]["ends_on"]
    ]


def room_occupancy(
    repo: DomainRepository, room_id: Any, start: Any, end: Any
) -> dict[str, bool]:
    result = room_search_occupancy(repo, {room_id}, start, end)
    return cast(dict[str, bool], result["rooms"][room_id])


def room_search_occupancy(
    repo: DomainRepository, room_ids: set[UUID], start: Any, end: Any
) -> dict[str, Any]:
    from datetime import UTC, datetime, time, timedelta
    from zoneinfo import ZoneInfo

    from bod_core.domain.service import instant, overlaps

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
    windows: list[tuple[datetime, datetime]] = []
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
        if version["valid_from"] is None:
            continue
        version_start = max(version["valid_from"], year["starts_on"])
        version_end = min(version["valid_to"] or year["ends_on"], year["ends_on"])
        windows.append(
            (
                datetime.combine(version_start, time.min, zone).astimezone(UTC),
                datetime.combine(version_end, time.min, zone).astimezone(UTC),
            )
        )
    covered_until = instant(start)
    for window_start, window_end in sorted(windows):
        if window_end <= covered_until:
            continue
        if window_start > covered_until:
            break
        covered_until = window_end
        if covered_until >= instant(end):
            break
    coverage = covered_until >= instant(end)
    occupied = {
        row["room_id"]
        for row in [*lessons, *repo.rows("timetable_extra_lessons", status="published")]
        if row["room_id"] in room_ids
        and overlaps(start, end, row["starts_at"], row["ends_at"])
    }
    return {
        "source": "timetable",
        "rooms": {
            room_id: {"occupied": room_id in occupied, "coverage_complete": coverage}
            for room_id in room_ids
        },
    }


def room_change_impact(
    repo: DomainRepository,
    old: dict[str, Any],
    proposed: dict[str, Any],
    starts_at: Any,
    ends_at: Any,
) -> list[dict[str, Any]]:
    from datetime import timedelta

    from bod_core.domain.service import instant, overlaps
    from bod_core.operations.configuration import school_zone
    from bod_school.repository import RosterSnapshot

    from .repository import resolved_lessons

    versions = [
        version
        for version in repo.rows("timetable_versions")
        if version["status"] in {"published", "archived"}
        and not version.get("is_fully_replaced", False)
    ]
    entries = {row["id"]: row for row in repo.rows("timetable_entries")}
    assignments = {row["id"]: row for row in repo.rows("teaching_assignments")}
    location_changed = any(
        old.get(key) != proposed.get(key)
        for key in ("floor_id", "x", "y", "width", "height")
    )
    roster = RosterSnapshot(repo)
    zone = school_zone(repo)
    lessons = resolved_lessons(
        repo,
        versions,
        date_from=(starts_at - timedelta(days=2)).date(),
        date_to=(ends_at + timedelta(days=2)).date(),
    )
    candidates = []
    for row in lessons:
        if row["room_id"] != old["id"] or not overlaps(
            starts_at, ends_at, instant(row["starts_at"]), instant(row["ends_at"])
        ):
            continue
        assignment = assignments[
            entries[row["timetable_entry_id"]]["teaching_assignment_id"]
        ]
        candidates.append(
            (row, len(row["students"]), assignment["required_room_type_code"], "lesson")
        )
    for row in repo.rows(
        "timetable_extra_lessons", room_id=old["id"], status="published"
    ):
        if not overlaps(
            starts_at, ends_at, instant(row["starts_at"]), instant(row["ends_at"])
        ):
            continue
        day = instant(row["starts_at"]).astimezone(zone).date()
        candidates.append(
            (
                row,
                len(roster.students(row["group_id"], day)),
                row["required_room_type_code"],
                "extra_lesson",
            )
        )
    result = []
    for row, student_count, required_type, kind in candidates:
        reasons = []
        if not proposed["is_active"]:
            reasons.append("room_inactive")
        elif not old["is_active"]:
            reasons.append("room_reactivated")
        if student_count > proposed["capacity"]:
            reasons.append("capacity_insufficient")
        elif proposed["capacity"] != old["capacity"]:
            reasons.append("capacity_review")
        if required_type is not None and required_type != proposed["room_type_code"]:
            reasons.append("room_type_mismatch")
        elif proposed["room_type_code"] != old["room_type_code"]:
            reasons.append("room_type_review")
        if location_changed:
            reasons.append("location_review")
        if reasons:
            result.append(
                {
                    "source": "timetable",
                    "kind": kind,
                    "object_id": row["id"]
                    if kind == "extra_lesson"
                    else row["timetable_entry_id"],
                    "occurrence_id": row.get("lesson_occurrence_id"),
                    "starts_at": row["starts_at"],
                    "ends_at": row["ends_at"],
                    "student_count": student_count,
                    "required_room_type_code": required_type,
                    "reasons": reasons,
                }
            )
    return result


def acknowledge_command(
    repo: DomainRepository, actor: Any, command_id: Any
) -> list[dict[str, Any]]:
    return repo.rows(
        "timetable_commands", actor_id=actor.user.id, command_id=command_id
    )


def roster_revision(repo: DomainRepository) -> str:
    from bod_core.operations.configuration import school_zone
    from bod_core.operations.service import digest

    from .repository import PlanningSnapshot

    snapshot = PlanningSnapshot(repo)
    return digest(
        {
            "today": utcnow().astimezone(school_zone(repo)).date(),
            "inputs": {
                name: sorted(rows, key=digest) for name, rows in snapshot.data.items()
            },
        }
    )
