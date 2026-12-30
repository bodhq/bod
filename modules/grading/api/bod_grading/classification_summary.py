from datetime import date
from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import authorize
from sqlalchemy import select

from .calculations import weighted_summary
from .classification import ClassificationScope, staff_scope
from .gradebook import ClassificationSummary


def roster_summaries(
    repo: DomainRepository,
    actor: AccessContext,
    group_id: UUID,
    subject_id: UUID,
    period_from: date,
    period_to: date,
    students: set[UUID],
) -> dict[UUID, ClassificationSummary]:
    """Podklady klasifikace za celé období bez stránkování známek."""
    scope = ClassificationScope(
        group_id=group_id,
        subject_id=subject_id,
        period_from=period_from,
        period_to=period_to,
    )
    authorize(
        staff_scope(repo, actor, scope), "K podkladům klasifikace nemáte přístup."
    )
    grades = repo.table("student_grades").c
    query = (
        select(
            grades.id,
            grades.student_id,
            grades.status,
            grades.published_at,
            grades.value,
            grades.weight,
            grades.scale_values,
        )
        .where(
            grades.group_id == group_id,
            grades.subject_id == subject_id,
            grades.student_id.in_(students),
            grades.graded_on >= period_from,
            grades.graded_on < period_to,
            grades.status == "published",
            grades.published_at.is_not(None),
        )
        .order_by(grades.id)
    )
    by_student: dict[UUID, list[dict[str, Any]]] = {student: [] for student in students}
    owners: dict[UUID, UUID] = {}
    for row in repo.db.execute(query).mappings():
        owners[row["id"]] = row["student_id"]
        by_student[row["student_id"]].append(dict(row))
    replaced: set[UUID] = set()
    if owners:
        plans = repo.table("grade_retake_plans").c
        pairs = select(plans.original_grade_id, plans.retake_grade_id).where(
            plans.status == "applied",
            plans.mode == "replace",
            plans.original_grade_id.in_(list(owners)),
        )
        replaced = {
            original
            for original, retake in repo.db.execute(pairs)
            if owners[original] == owners.get(retake)
        }
    result = {}
    for student, rows in by_student.items():
        summary = weighted_summary(rows, replaced)
        result[student] = ClassificationSummary(
            average=summary["average"], contributions=summary["contributions"]
        )
    return result
