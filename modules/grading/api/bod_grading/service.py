from datetime import date, timedelta
from decimal import Decimal
from math import isfinite
from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import authorize, instant, require
from bod_core.domain.workflows import audit, record_revision, service
from bod_core.modules import hook_results
from bod_core.operations.service import preview_validation
from bod_core.users.models import utcnow
from bod_school.audiences import SchoolAudience, teaches_group
from bod_school.repository import group_students
from sqlalchemy import select

from .enforcement import require_open
from .models import StudentGrade


def view(row: dict[str, Any]) -> dict[str, Any]:
    normalized = row | {
        "weight": Decimal(str(row["weight"])).quantize(Decimal("0.0001"))
    }
    return row | {"revision": record_revision(normalized)}


def grade_command_response(result: dict[str, Any]) -> dict[str, Any]:
    return {"weight": "1"} | result


def view_with_assessment(repo: DomainRepository, row: dict[str, Any]) -> dict[str, Any]:
    assessment_id = row.get("assessment_id")
    title = (
        repo.one("grading_assessments", id=assessment_id)["title"]
        if assessment_id
        else None
    )
    return view(row) | {"assessment_title": title}


def editable(actor: AccessContext, row: dict[str, Any]) -> bool:
    return "grading.manage" in actor.permissions or (
        "grading.write" in actor.permissions and row["created_by"] == actor.user.id
    )


def validate_scale_values(scale: list[str], values: dict[str, float]) -> None:
    require(
        set(values) <= set(scale) and all(isfinite(value) for value in values.values()),
        "Číselné hodnoty musí odpovídat položkám škály.",
        reason="grade_scale_values_invalid",
    )


def validate_activity_grade(
    repo: DomainRepository,
    actor: AccessContext,
    attempt: dict[str, Any],
    version: dict[str, Any],
    period_from: date,
    period_to: date,
    graded_on: date,
) -> None:
    authorize(
        "grading.write" in actor.permissions, "Chybí oprávnění zapisovat hodnocení."
    )
    authorize(
        "grading.manage" in actor.permissions
        or teaches_group(
            repo, actor, version["group_id"], graded_on, version["subject_id"]
        ),
        "Hodnocení se týká cizí výuky.",
    )
    require(
        period_from <= graded_on < period_to,
        "Datum hodnocení je mimo období.",
        reason="grade_date_outside_period",
    )
    group = repo.one("teaching_groups", id=version["group_id"])
    year = repo.one("school_years", id=group["school_year_id"])
    require(
        year["starts_on"] <= period_from < period_to <= year["ends_on"],
        "Období je mimo školní rok.",
        reason="grade_period_outside_school_year",
    )
    require(
        attempt["student_id"] in group_students(repo, version["group_id"], graded_on),
        "Žák není členem výuky k datu hodnocení.",
        reason="grade_student_not_in_group",
    )
    require_open(
        repo,
        {
            "group_id": version["group_id"],
            "subject_id": version["subject_id"],
            "graded_on": graded_on,
        },
    )


def activity_grade_capability(
    repo: DomainRepository,
    actor: AccessContext,
    attempt: dict[str, Any],
    version: dict[str, Any],
    graded_on: date,
) -> dict[str, Any]:
    from bod_core.access.repository import AccessError

    group = repo.one("teaching_groups", id=version["group_id"])
    year = repo.one("school_years", id=group["school_year_id"])
    try:
        validate_activity_grade(
            repo, actor, attempt, version, year["starts_on"], year["ends_on"], graded_on
        )
    except AccessError as error:
        return {"allowed": False, "blockers": [error.reason or error.code]}
    proposals = repo.rows("activity_grade_proposals", attempt_id=attempt["id"])
    if proposals and proposals[0]["grade_id"] is None:
        # stejny zapis vcetne politiky, vyjimky a auditu se v nahledu vrati zpet
        issue = preview_validation(
            repo,
            lambda: create_activity_grade(
                repo,
                actor,
                attempt,
                version,
                proposals[0],
                year["starts_on"],
                year["ends_on"],
                graded_on,
            ),
        )
        if issue:
            return {"allowed": False, "blockers": [issue.reason or issue.code]}
    return {"allowed": True, "blockers": []}


def create_activity_grade(
    repo: DomainRepository,
    actor: AccessContext,
    attempt: dict[str, Any],
    version: dict[str, Any],
    proposal: dict[str, Any],
    period_from: date,
    period_to: date,
    graded_on: date,
) -> UUID:
    validate_activity_grade(
        repo, actor, attempt, version, period_from, period_to, graded_on
    )
    entity = StudentGrade(
        group_id=version["group_id"],
        student_id=attempt["student_id"],
        subject_id=version["subject_id"],
        period_from=period_from,
        period_to=period_to,
        graded_on=graded_on,
        scale=proposal["scale"],
        value=proposal["value"],
        weight=proposal["weight"],
        created_by=actor.user.id,
    )
    repo.add(entity)
    repo.flush()
    audit(
        service(repo.db, "student_grades", StudentGrade, "grading.write"),
        actor,
        "grading.grade_created",
        entity,
    )
    return entity.id


def authorize_assignment_attempt(
    repo: DomainRepository,
    actor: AccessContext,
    grade: dict[str, Any],
    attempt_id: UUID,
) -> None:
    authorize(editable(actor, grade), "Hodnocení patří jinému učiteli.")
    results = hook_results(
        "grading.validate_assignment_attempt", repo, actor, grade, attempt_id
    )
    require(
        bool(results) and all(result is True for result in results),
        "Vazba na odevzdání není dostupná.",
        reason="grade_assignment_module_unavailable",
    )


def assignment_attempt_grades(
    repo: DomainRepository,
    actor: AccessContext,
    attempt_id: UUID,
    student_id: UUID,
    group_id: UUID,
    subject_id: UUID,
    assignment_editor: bool,
) -> dict[str, Any]:
    staff = assignment_editor and bool(
        {"grading.write", "grading.manage"} & actor.permissions
    )
    reader = (
        actor.context_type in {"student", "parent"}
        and "grading.read" in actor.permissions
    )
    if not staff and not reader:
        return {"available": False, "grade_ids": []}
    links = repo.table("grade_assignment_links")
    grades = repo.table("student_grades")
    query = (
        select(grades)
        .join(links, links.c.grade_id == grades.c.id)
        .where(
            links.c.attempt_id == attempt_id,
            grades.c.student_id == student_id,
            grades.c.group_id == group_id,
            grades.c.subject_id == subject_id,
        )
    )
    audience = SchoolAudience(repo, actor)
    return {
        "available": True,
        "grade_ids": [
            row["id"]
            for row in repo.db.execute(query).mappings()
            if (staff and editable(actor, dict(row)))
            or (reader and published_to(audience, dict(row)))
        ],
    }


def published_to(audience: SchoolAudience, grade: dict[str, Any]) -> bool:
    return (
        grade["status"] == "published"
        and grade["published_at"] is not None
        and grade["student_id"] in audience.students(grade, day=grade["graded_on"])
    )


def touch_linked_grade(grade: StudentGrade) -> None:
    grade.updated_at = max(
        utcnow(), instant(grade.updated_at) + timedelta(microseconds=1)
    )


def media_authorize(
    repo: DomainRepository,
    actor: AccessContext,
    source_type: str,
    source_id: UUID,
    write: bool,
) -> bool | None:
    if source_type != "student_grades":
        return None
    rows = repo.rows("student_grades", id=source_id)
    if not rows:
        return False
    grade = rows[0]
    return (
        editable(actor, grade)
        or not write
        and "grading.write" in actor.permissions
        and grade["status"] == "published"
        and grade["published_at"] is not None
        and teaches_group(
            repo, actor, grade["group_id"], grade["graded_on"], grade["subject_id"]
        )
        or not write
        and "grading.read" in actor.permissions
        and published_to(SchoolAudience(repo, actor), grade)
    )
