from collections import Counter
from typing import Any

from bod_core.access.repository import AccessError

from .checks import (
    TimetableIssue,
    block_occurrence_issues,
    lesson_issues,
    summarize_issues,
)
from .lunch import evaluate_lunch
from .preferences import (
    assignment_structure_issues,
    consecutive_occurrence_issues,
    preference_issues,
)
from .repository import assignment_workloads, referenced_rows, resolved_lessons
from .room_selection import requires_room, room_equipment_matches, room_type_matches
from .service import TimetableService


def version_issues(
    current: TimetableService,
    version: dict[str, Any],
    *,
    include_preferences: bool = True,
    include_warnings: bool = True,
) -> list[TimetableIssue]:
    repo = current.repo
    version_id = version["id"]
    entries = repo.rows("timetable_entries", timetable_version_id=version_id)
    assignments = repo.rows(
        "teaching_assignments", teaching_plan_id=version["teaching_plan_id"]
    )
    weeks = repo.rows(
        "teaching_cycle_weeks", teaching_plan_id=version["teaching_plan_id"]
    )
    required = assignment_workloads(repo, {a["id"] for a in assignments})
    counts = Counter((e["teaching_assignment_id"], e["cycle_week_id"]) for e in entries)
    issues = []
    for assignment in assignments:
        if not any(key[0] == assignment["id"] for key in required):
            issues.append(
                TimetableIssue(
                    code="workload_mismatch",
                    message="Zadání nemá žádné úvazky.",
                    teaching_assignment_ids=[assignment["id"]],
                )
            )
        for week in weeks:
            key = (assignment["id"], week["id"])
            if key not in required:
                issues.append(
                    TimetableIssue(
                        code="workload_missing",
                        message=(
                            "Pro typ týdne není zadána dotace. Nula znamená bez výuky."
                        ),
                        teaching_assignment_ids=[assignment["id"]],
                        cycle_week_id=week["id"],
                    )
                )
            expected, scheduled = required.get(key, 0), counts[key]
            if expected != scheduled:
                issues.append(
                    TimetableIssue(
                        code="workload_mismatch",
                        message=(
                            f"Úvazek vyžaduje {expected} hodin, "
                            f"rozvrženo je {scheduled}."
                        ),
                        expected_periods=expected,
                        scheduled_periods=scheduled,
                        teaching_assignment_ids=[assignment["id"]],
                        cycle_week_id=week["id"],
                        entry_ids=[
                            e["id"]
                            for e in entries
                            if (e["teaching_assignment_id"], e["cycle_week_id"]) == key
                        ],
                    )
                )
    for block in repo.rows("teaching_blocks"):
        if block["cycle_week_id"] not in {w["id"] for w in weeks}:
            continue
        members = repo.rows("teaching_block_members", block_id=block["id"])
        block_context: dict[str, Any] = dict(
            block_id=block["id"],
            cycle_week_id=block["cycle_week_id"],
            teaching_assignment_ids=sorted(
                [m["teaching_assignment_id"] for m in members], key=str
            ),
        )
        if len(members) < 2:
            issues.append(
                TimetableIssue(
                    code="block_members",
                    message="Synchronizační blok musí mít alespoň dvě zadání.",
                    **block_context,
                )
            )
        loads = {
            required.get((m["teaching_assignment_id"], block["cycle_week_id"]))
            for m in members
        }
        if len(loads) > 1:
            issues.append(
                TimetableIssue(
                    code="block_workload",
                    message="Členové synchronizačního bloku musí mít stejnou dotaci.",
                    **block_context,
                )
            )
        terms = [
            {
                (e["day_of_week"], e["time_slot_id"])
                for e in entries
                if e["teaching_assignment_id"] == member["teaching_assignment_id"]
                and e["cycle_week_id"] == block["cycle_week_id"]
            }
            for member in members
        ]
        if terms and any(term != terms[0] for term in terms):
            issues.append(
                TimetableIssue(
                    code="block_terms",
                    message=(
                        "Výuky v synchronizačním bloku mají různé termíny nebo délku."
                    ),
                    **block_context,
                )
            )
    valid_entries = True
    for entry in entries:
        try:
            current.validate_entry(
                entry, check_room_active=False, check_room_type=False
            )
        except AccessError as error:
            valid_entries = False
            issues.append(
                TimetableIssue(
                    code="entry_integrity",
                    message=error.message,
                    entry_ids=[entry["id"]],
                    teaching_assignment_ids=[entry["teaching_assignment_id"]],
                    cycle_week_id=entry["cycle_week_id"],
                )
            )
    all_lessons = (
        resolved_lessons(repo, [version], include_cancelled=True)
        if valid_entries
        else []
    )
    lessons = [r for r in all_lessons if r["change_type"] != "cancelled"]
    lunch_findings, lunch_breaks = evaluate_lunch(repo, lessons)
    issues.extend(
        lesson_issues(
            repo,
            lessons,
            include_warnings=include_warnings,
            lunch_findings=lunch_findings,
        )
    )
    issues.extend(block_occurrence_issues(repo, all_lessons))
    if valid_entries:
        issues.extend(consecutive_occurrence_issues(repo, lessons))
    issues.extend(assignment_structure_issues(repo, version))
    if valid_entries and include_preferences:
        issues.extend(
            preference_issues(
                repo, version, lessons, summarized=True, lunch_breaks=lunch_breaks
            )
        )
    from bod_school.repository import division_completeness

    plan = repo.one("teaching_plans", id=version["teaching_plan_id"])
    year = repo.one("school_years", id=plan["school_year_id"])
    groups = {g["id"]: g for g in repo.rows("teaching_groups")}
    for division_id in {groups[a["group_id"]]["division_id"] for a in assignments} - {
        None
    }:
        for interval in division_completeness(
            repo,
            division_id,
            version["valid_from"] or year["starts_on"],
            version["valid_to"] or year["ends_on"],
        ):
            issues.append(
                TimetableIssue(
                    code="division_incomplete",
                    division_id=division_id,
                    first_date=interval["valid_from"],
                    student_ids=sorted(
                        set(
                            interval["missing_student_ids"]
                            + interval["extra_student_ids"]
                            + interval["duplicate_student_ids"]
                        ),
                        key=str,
                    ),
                    message="Dělení skupin není úplné pro celou platnost rozvrhu.",
                )
            )
    resolved_ids = {row["timetable_entry_id"] for row in lessons}
    assignment_by_id = {a["id"]: a for a in assignments}
    rooms = referenced_rows(
        repo, "rooms", {e["room_id"] for e in entries if e["room_id"]}
    )
    for entry in entries:
        if entry["id"] in resolved_ids:
            continue
        assignment = assignment_by_id.get(entry["teaching_assignment_id"], {})
        required_type = assignment.get("required_room_type_code")
        context: dict[str, Any] = dict(
            entry_ids=[entry["id"]],
            teaching_assignment_ids=[entry["teaching_assignment_id"]],
            cycle_week_id=entry["cycle_week_id"],
            room_id=entry["room_id"],
        )
        if entry["room_id"] is None:
            issues.append(
                TimetableIssue(
                    code="room_missing",
                    severity="error"
                    if assignment and requires_room(assignment)
                    else "warning",
                    message="Výuka nemá přiřazenou místnost.",
                    **context,
                )
            )
        else:
            room = rooms[entry["room_id"]]
            if not room["is_active"]:
                issues.append(
                    TimetableIssue(
                        code="room_inactive",
                        message="Místnost není aktivní.",
                        **context,
                    )
                )
            if assignment and not room_equipment_matches(
                current.repo, assignment, room
            ):
                issues.append(
                    TimetableIssue(
                        code="room_equipment",
                        message="Učebna nemá požadované pevné vybavení.",
                        required_fixed_equipment=assignment.get(
                            "required_fixed_equipment", {}
                        ),
                        **context,
                    )
                )
            if assignment and not room_type_matches(assignment, room):
                issues.append(
                    TimetableIssue(
                        code="room_type",
                        message="Nesprávný typ místnosti.",
                        required_room_type_code=required_type,
                        actual_room_type_code=room["room_type_code"],
                        **context,
                    )
                )
    return summarize_issues(issues)
