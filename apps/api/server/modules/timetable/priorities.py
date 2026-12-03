"""Explainable planning order for a human timetable editor."""

from datetime import timedelta
from typing import Any
from uuid import UUID

from server.core.domain.repository import DomainRepository
from server.core.domain.schemas import DomainRead
from server.modules.school.repository import RosterSnapshot, active_on


class PlanningPriority(DomainRead):
    teaching_assignment_id: UUID
    rank: int
    grade_level: int | None
    synchronized: bool
    suitable_room_count: int
    is_vocational: bool
    consecutive_periods: int
    preferred_start_position: int | None
    reasons: list[str]


def planning_priorities(
    repo: DomainRepository, version: dict[str, Any]
) -> list[PlanningPriority]:
    plan = repo.one("teaching_plans", id=version["teaching_plan_id"])
    year = repo.one("school_years", id=plan["school_year_id"])
    start = version["valid_from"] or year["starts_on"]
    end = version["valid_to"] or year["ends_on"]
    groups = {r["id"]: r for r in repo.rows("teaching_groups")}
    classes = {r["id"]: r for r in repo.rows("classes")}
    divisions = {r["id"]: r for r in repo.rows("group_divisions")}
    subjects = {r["id"]: r for r in repo.rows("subjects")}
    rooms = [r for r in repo.rows("rooms") if r["is_active"]]
    synchronized = {
        r["teaching_assignment_id"] for r in repo.rows("teaching_block_members")
    }
    roster = RosterSnapshot(repo)
    enrollments = repo.rows("class_enrollments")
    boundaries = {start} | {
        day
        for row in [*enrollments, *repo.rows("teaching_group_memberships")]
        for day in (row["valid_from"], row["valid_to"])
        if day is not None and start <= day < end
    }
    if start < end:
        boundaries.add(end - timedelta(days=1))
    group_info: dict[Any, tuple[int | None, int]] = {}
    result = []
    for assignment in repo.rows("teaching_assignments", teaching_plan_id=plan["id"]):
        group = groups[assignment["group_id"]]
        if group["id"] not in group_info:
            source = group["source_class_id"]
            if group["division_id"]:
                source = divisions[group["division_id"]]["class_id"]
            grades = {classes[source]["grade_level"]} if source else set()
            max_size = 0
            for day in boundaries:
                students = roster.students(group["id"], day)
                max_size = max(max_size, len(students))
                grades.update(
                    classes[e["class_id"]]["grade_level"]
                    for e in enrollments
                    if e["student_id"] in students and active_on(e, day)
                )
            known_grades = grades - {None}
            group_info[group["id"]] = (
                max(known_grades) if known_grades else None,
                max_size,
            )
        grade, size = group_info[group["id"]]
        count = sum(
            1
            for room in rooms
            if room["capacity"] >= size
            and (
                assignment["required_room_type_code"] is None
                or room["room_type_code"] == assignment["required_room_type_code"]
            )
        )
        sync = assignment["id"] in synchronized
        vocational = subjects[assignment["subject_id"]]["is_vocational"]
        reasons = [
            f"Ročník: {grade}." if grade is not None else "Ročník není zadaný.",
            f"Vhodných učeben podle typu a kapacity: {count}.",
        ]
        if sync:
            reasons.append("Synchronizované dělené hodiny plánuj společně.")
        if vocational:
            reasons.append("Odborný předmět.")
        if assignment["consecutive_periods"] > 1:
            reasons.append(
                f"Vyžaduje {assignment['consecutive_periods']} navazujících hodin."
            )
        result.append(
            PlanningPriority(
                teaching_assignment_id=assignment["id"],
                rank=0,
                grade_level=grade,
                synchronized=sync,
                suitable_room_count=count,
                is_vocational=vocational,
                consecutive_periods=assignment["consecutive_periods"],
                preferred_start_position=assignment["preferred_start_position"],
                reasons=reasons,
            )
        )
    result.sort(
        key=lambda r: (
            -(r.grade_level or 0),
            -r.synchronized,
            r.suitable_room_count,
            -r.is_vocational,
            -r.consecutive_periods,
            str(r.teaching_assignment_id),
        )
    )
    for rank, row in enumerate(result, 1):
        row.rank = rank
    return result
