"""Shared, read-only resource checks for publication and editor diagnostics."""

import json
from collections.abc import Iterator
from datetime import date, datetime, time
from typing import Any, Literal
from uuid import UUID

from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainRead
from bod_core.domain.service import instant, overlaps
from pydantic import Field

from .room_selection import requires_room, room_equipment_matches, room_type_matches

IssueCode = Literal[
    "lunch_break_missing",
    "lunch_rule_invalid",
    "transfer_time_insufficient",
    "transfer_time_unknown",
    "teacher_qualification_unknown",
    "teacher_not_qualified",
    "reservation_collision",
    "teacher_collision",
    "room_collision",
    "group_collision",
    "student_collision",
    "teacher_unavailable",
    "room_unavailable",
    "room_missing",
    "room_capacity",
    "room_type",
    "room_equipment",
    "room_inactive",
    "empty_group",
    "workload_mismatch",
    "block_members",
    "block_terms",
    "entry_integrity",
    "division_incomplete",
    "block_substitution",
    "gaps",
    "late_end",
    "subject_distribution",
    "consecutive_periods",
    "consecutive_substitution",
    "preferred_start",
    "teacher_preference",
    "office_distance",
    "home_room",
    "room_transfer",
    "preference_invalid",
    "teaching_time_preference",
    "room_preference",
    "workload_missing",
    "block_workload",
    "group_composition_unknown",
    "suitable_room_missing",
    "calendar_no_teaching_dates",
]


COLLISION_MESSAGES: dict[IssueCode, str] = {
    "teacher_collision": "Učitel má současně více hodin.",
    "room_collision": "Místnost je současně obsazena více hodinami.",
    "group_collision": "Skupina má současně více hodin.",
    "student_collision": "Souběžné skupiny obsahují stejné žáky.",
}


def collision_codes(
    first: dict[str, Any], second: dict[str, Any], shared_students: int
) -> tuple[IssueCode, ...]:
    codes: list[IssueCode] = []
    if first["teacher_id"] == second["teacher_id"]:
        codes.append("teacher_collision")
    if first["room_id"] is not None and first["room_id"] == second["room_id"]:
        codes.append("room_collision")
    if first["group_id"] == second["group_id"]:
        codes.append("group_collision")
    elif shared_students > 0:
        codes.append("student_collision")
    return tuple(codes)


PREFERENCE_OBSERVATION_FIELDS = (
    "gap_intervals",
    "gap_count",
    "gap_limit",
    "actual_end",
    "timezone",
)


class TimetableGapInterval(DomainRead):
    starts_at: datetime
    ends_at: datetime
    free_periods: int
    overlaps_lunch_window: bool = False


class TimetableIssue(DomainRead):
    code: IssueCode
    severity: Literal["error", "warning"] = "error"
    message: str
    entry_ids: list[UUID] = Field(default_factory=list)
    extra_lesson_ids: list[UUID] = Field(default_factory=list)
    teaching_assignment_ids: list[UUID] = Field(default_factory=list)
    cycle_week_id: UUID | None = None
    block_id: UUID | None = None
    teacher_id: UUID | None = None
    room_id: UUID | None = None
    first_date: date | None = None
    occurrences: int = 1
    shared_student_count: int = 0
    division_id: UUID | None = None
    student_ids: list[UUID] = Field(default_factory=list)
    preference_id: UUID | None = None
    penalty: float = 0
    preference_weight: int | None = None
    violation_units: float = 0
    recommendation: str | None = None
    recommendation_code: str | None = None
    expected_periods: int | None = None
    scheduled_periods: int | None = None
    room_capacity: int | None = None
    student_count: int | None = None
    required_fixed_equipment: dict[str, int] | None = None
    required_room_type_code: str | None = None
    actual_room_type_code: str | None = None
    required_consecutive_periods: int | None = None
    actual_consecutive_periods: int | None = None
    required_lunch_minutes: int | None = None
    preferred_start_position: int | None = None
    actual_start_position: int | None = None
    actual_gaps: int | None = None
    allowed_gaps: int | None = None
    preferred_room_id: UUID | None = None
    preferred_latest_end: time | None = None
    actual_latest_end: time | None = None
    actual_daily_periods: int | None = None
    max_daily_periods: int | None = None
    actual_day_distance: int | None = None
    min_day_distance: int | None = None
    from_room_id: UUID | None = None
    to_room_id: UUID | None = None
    required_transfer_seconds: int | None = None
    available_transfer_seconds: int | None = None
    gap_intervals: list[TimetableGapInterval] = Field(default_factory=list)
    gap_count: int | None = None
    gap_limit: int | None = None
    preferred_end: time | None = None
    actual_end: datetime | None = None
    timezone: str | None = None


def lesson_issues(
    repo: DomainRepository,
    lessons: list[dict[str, Any]],
    *,
    check_unavailability: bool = True,
    check_resources: bool = True,
    include_warnings: bool = False,
    lunch_findings: list[TimetableIssue] | None = None,
) -> Iterator[TimetableIssue]:
    from bod_core.modules import hook_results

    from .extra_lessons import extra_row, regular_extra_collisions
    from .lunch import evaluate_lunch

    yield from (
        evaluate_lunch(repo, lessons)[0] if lunch_findings is None else lunch_findings
    )
    yield from regular_extra_collisions(repo, lessons)

    if check_resources:
        for findings in hook_results("timetable.additional_issues", repo, lessons):
            for finding in findings:
                yield TimetableIssue.model_validate(finding)
    from bod_core.operations.configuration import school_zone
    from bod_school.repository import RosterSnapshot

    from .mobility import qualification_issues, transfer_issues

    zone = school_zone(repo)
    days = {instant(row["starts_at"]).astimezone(zone).date() for row in lessons}
    relevant_extras = [
        row
        for row in repo.rows("timetable_extra_lessons", status="published")
        if instant(row["starts_at"]).astimezone(zone).date() in days
    ]
    extra_mobility = []
    if relevant_extras:
        roster = RosterSnapshot(repo)
        extra_mobility = [
            extra_row(repo, row, roster=roster, zone=zone) for row in relevant_extras
        ]
    yield from transfer_issues(
        repo, [*lessons, *extra_mobility], include_warnings=include_warnings
    )
    if include_warnings:
        yield from qualification_issues(repo, lessons)
    rooms = {r["id"]: r for r in repo.rows("rooms")}
    assignments = {a["id"]: a for a in repo.rows("teaching_assignments")}
    entries = {e["id"]: e for e in repo.rows("timetable_entries")}
    teacher_absences = (
        repo.rows("teacher_unavailability") if check_unavailability else []
    )
    room_absences = repo.rows("room_unavailability") if check_unavailability else []
    ordered = sorted(lessons, key=lambda row: row["starts_at"])
    for index, row in enumerate(ordered):
        entry = entries[row["timetable_entry_id"]]
        assignment = assignments[entry["teaching_assignment_id"]]
        required_type = assignment["required_room_type_code"]
        context: dict[str, Any] = dict(
            entry_ids=[entry["id"]],
            teaching_assignment_ids=[assignment["id"]],
            cycle_week_id=entry["cycle_week_id"],
            first_date=row["starts_at"].date(),
            teacher_id=row["teacher_id"],
            room_id=row["room_id"],
        )
        if row["room_id"] is None and check_resources:
            if requires_room(assignment) or include_warnings:
                yield TimetableIssue(
                    code="room_missing",
                    severity="error" if requires_room(assignment) else "warning",
                    message="Výuka nemá přiřazenou místnost.",
                    **context,
                )
        elif check_resources:
            room = rooms[row["room_id"]]
            resource_checks: list[tuple[bool, IssueCode, str]] = [
                (
                    not room_equipment_matches(repo, assignment, room),
                    "room_equipment",
                    "Učebna nemá požadované pevné vybavení.",
                ),
                (not room["is_active"], "room_inactive", "Místnost není aktivní."),
                (
                    room["capacity"] < len(row["students"]),
                    "room_capacity",
                    "Místnost nemá kapacitu.",
                ),
                (
                    not room_type_matches(assignment, room),
                    "room_type",
                    "Nesprávný typ místnosti.",
                ),
            ]
            for invalid, code, message in resource_checks:
                if invalid:
                    yield TimetableIssue(
                        code=code,
                        message=message,
                        required_fixed_equipment=assignment.get(
                            "required_fixed_equipment", {}
                        )
                        if code == "room_equipment"
                        else None,
                        room_capacity=room["capacity"]
                        if code == "room_capacity"
                        else None,
                        student_count=len(row["students"])
                        if code == "room_capacity"
                        else None,
                        required_room_type_code=required_type
                        if code == "room_type"
                        else None,
                        actual_room_type_code=room["room_type_code"]
                        if code == "room_type"
                        else None,
                        **context,
                    )
        if include_warnings and not row["students"]:
            yield TimetableIssue(
                code="empty_group",
                severity="warning",
                message="Skupina nemá k datu výuky žádné žáky.",
                **context,
            )
        absence_checks: list[tuple[list[dict[str, Any]], str, IssueCode, str]] = [
            (
                teacher_absences,
                "teacher_id",
                "teacher_unavailable",
                "Učitel je v tomto termínu nedostupný.",
            ),
            (
                room_absences,
                "room_id",
                "room_unavailable",
                "Místnost je v tomto termínu nedostupná.",
            ),
        ]
        for absences, key, code, message in absence_checks:
            if row[key] is not None and any(
                absence[key] == row[key]
                and overlaps(
                    row["starts_at"],
                    row["ends_at"],
                    instant(absence["starts_at"]),
                    instant(absence["ends_at"]),
                )
                for absence in absences
            ):
                yield TimetableIssue(code=code, message=message, **context)
        for next_index in range(index + 1, len(ordered)):
            other = ordered[next_index]
            if other["starts_at"] >= row["ends_at"]:
                break
            unknown_composition = (
                include_warnings
                and row["group_id"] != other["group_id"]
                and (not row["students"] or not other["students"])
            )
            shared_students = len(row["students"] & other["students"])
            codes = collision_codes(row, other, shared_students)
            # vetsina soubeznych hodin nema spolecne osoby ani ucebnu
            if not codes and not unknown_composition:
                continue
            pair_context: dict[str, Any] = context | dict(
                entry_ids=sorted([entry["id"], other["timetable_entry_id"]], key=str),
                teaching_assignment_ids=sorted(
                    {
                        assignment["id"],
                        entries[other["timetable_entry_id"]]["teaching_assignment_id"],
                    },
                    key=str,
                ),
                shared_student_count=shared_students,
                teacher_id=row["teacher_id"]
                if row["teacher_id"] == other["teacher_id"]
                else None,
                room_id=row["room_id"] if row["room_id"] == other["room_id"] else None,
            )
            if unknown_composition:
                yield TimetableIssue(
                    code="group_composition_unknown",
                    severity="warning",
                    message=(
                        "U souběžné výuky nelze doložit disjunkci skupin "
                        "bez známého složení obou skupin."
                    ),
                    **pair_context,
                )
            for code in codes:
                yield TimetableIssue(
                    code=code, message=COLLISION_MESSAGES[code], **pair_context
                )


def compact_student_issues(issues: list[TimetableIssue]) -> list[TimetableIssue]:
    combined: dict[str, TimetableIssue] = {}
    result = []
    for issue in issues:
        if (
            issue.severity != "warning"
            or issue.preference_id is None
            or issue.teacher_id is not None
            or not issue.student_ids
        ):
            result.append(issue)
            continue
        identity = issue.model_dump(
            mode="json", exclude={"student_ids", "penalty", "violation_units"}
        )
        identity["entry_ids"] = sorted(identity["entry_ids"])
        identity["teaching_assignment_ids"] = sorted(
            identity["teaching_assignment_ids"]
        )
        key = json.dumps(identity, sort_keys=True)
        previous = combined.get(key)
        if previous is None:
            previous = issue.model_copy(deep=True)
            combined[key] = previous
            result.append(previous)
        else:
            # stejny problem cele skupiny zachovava pocet dnu a scita dopad na zaka
            previous.student_ids = sorted(
                set(previous.student_ids) | set(issue.student_ids), key=str
            )
            previous.penalty += issue.penalty
            previous.violation_units += issue.violation_units
    return result


def summarize_issues(issues: list[TimetableIssue]) -> list[TimetableIssue]:
    """Keep the first date and count repetitions instead of returning a whole year."""
    result: dict[tuple[Any, ...], TimetableIssue] = {}
    for issue in issues:
        key = (
            issue.code,
            issue.severity,
            tuple(issue.entry_ids),
            tuple(issue.extra_lesson_ids),
            tuple(issue.teaching_assignment_ids),
            issue.cycle_week_id,
            issue.block_id,
            issue.teacher_id,
            issue.room_id,
            issue.division_id,
            tuple(issue.student_ids),
            issue.preference_id,
            issue.preferred_end,
            issue.from_room_id,
            issue.to_room_id,
            issue.required_transfer_seconds,
            issue.available_transfer_seconds,
            issue.expected_periods,
            issue.scheduled_periods,
            issue.room_capacity,
            issue.student_count,
            issue.required_room_type_code,
            issue.actual_room_type_code,
            issue.required_consecutive_periods,
            issue.actual_consecutive_periods,
            issue.required_lunch_minutes,
            issue.preferred_start_position,
            issue.actual_start_position,
            issue.actual_gaps,
            issue.allowed_gaps,
            issue.preferred_room_id,
            issue.preferred_latest_end,
            issue.actual_latest_end,
            issue.actual_daily_periods,
            issue.max_daily_periods,
            issue.actual_day_distance,
            issue.min_day_distance,
            issue.recommendation_code,
        )
        if key not in result:
            result[key] = issue.model_copy()
        else:
            existing = result[key]
            existing.occurrences += issue.occurrences
            existing.penalty += issue.penalty
            existing.violation_units += issue.violation_units
            existing.shared_student_count = max(
                existing.shared_student_count, issue.shared_student_count
            )
            if issue.first_date is not None and (
                existing.first_date is None or issue.first_date < existing.first_date
            ):
                existing.first_date = issue.first_date
                for field in PREFERENCE_OBSERVATION_FIELDS:
                    setattr(existing, field, getattr(issue, field))
    return list(result.values())


def block_occurrence_issues(
    repo: DomainRepository, lessons: list[dict[str, Any]]
) -> Iterator[TimetableIssue]:
    """Compare effective terms, including cancelled synchronized occurrences."""
    from collections import defaultdict

    entries = {e["id"]: e for e in repo.rows("timetable_entries")}
    members = {
        (m["teaching_assignment_id"], m["cycle_week_id"]): m["block_id"]
        for m in repo.rows("teaching_block_members")
    }
    grouped: dict[tuple[Any, ...], list[dict[str, Any]]] = defaultdict(list)
    for row in lessons:
        entry = entries[row["timetable_entry_id"]]
        block_id = members.get(
            (entry["teaching_assignment_id"], entry["cycle_week_id"])
        )
        if block_id:
            grouped[
                (
                    block_id,
                    row["timetable_version_id"],
                    row["scheduled_date"],
                    row["original_starts_at"],
                    row["original_ends_at"],
                )
            ].append(row)
    for key, rows in grouped.items():
        terms = {
            None if r["change_type"] == "cancelled" else (r["starts_at"], r["ends_at"])
            for r in rows
        }
        if len(terms) > 1:
            yield TimetableIssue(
                code="block_substitution",
                block_id=key[0],
                first_date=key[2],
                message="Suplování rozpojuje termíny synchronizovaného bloku.",
                entry_ids=sorted((r["timetable_entry_id"] for r in rows), key=str),
                teaching_assignment_ids=sorted(
                    {
                        entries[r["timetable_entry_id"]]["teaching_assignment_id"]
                        for r in rows
                    },
                    key=str,
                ),
                cycle_week_id=entries[rows[0]["timetable_entry_id"]]["cycle_week_id"],
            )
