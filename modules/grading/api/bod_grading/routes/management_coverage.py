from datetime import date
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import require
from bod_core.domain.workflows import service
from fastapi import Query
from sqlalchemy import select

from ..management_coverage import AssessmentCoverage
from ..models import Assessment

router = domain_router("/grading/management", "grading management")


@router.get("/assessment-coverage", response_model=list[AssessmentCoverage])
def assessment_coverage(
    actor: CurrentContextDep,
    session: SessionDep,
    group_id: UUID,
    subject_id: UUID,
    period_from: date,
    period_to: date,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, "grading_assessments", Assessment, "grading.manage")

    def read(_fresh: AccessContext) -> list[AssessmentCoverage]:
        require(period_from < period_to, "Neplatné období.")
        assessments = current.repo.table("grading_assessments")
        rows = [
            dict(row)
            for row in current.repo.db.execute(
                select(assessments)
                .where(
                    assessments.c.group_id == group_id,
                    assessments.c.subject_id == subject_id,
                    assessments.c.period_from == period_from,
                    assessments.c.period_to == period_to,
                    assessments.c.status == "published",
                )
                .order_by(assessments.c.graded_on, assessments.c.id)
                .offset(offset)
                .limit(limit)
            ).mappings()
        ]
        ids = [row["id"] for row in rows]
        grades = current.repo.table("student_grades")
        graded: dict[UUID, set[str]] = {}
        for item in current.repo.db.execute(
            select(grades.c.assessment_id, grades.c.student_id).where(
                grades.c.assessment_id.in_(ids), grades.c.status != "withdrawn"
            )
        ).mappings():
            graded.setdefault(item["assessment_id"], set()).add(str(item["student_id"]))
        outcomes = current.repo.table("grading_assessment_outcomes")
        non_grades: dict[UUID, set[str]] = {}
        for item in current.repo.db.execute(
            select(outcomes.c.assessment_id, outcomes.c.student_id).where(
                outcomes.c.assessment_id.in_(ids), outcomes.c.status != "void"
            )
        ).mappings():
            non_grades.setdefault(item["assessment_id"], set()).add(
                str(item["student_id"])
            )
        result = []
        for row in rows:
            expected = set(row["recipient_ids"])
            with_grade = graded.get(row["id"], set()) & expected
            with_outcome = non_grades.get(row["id"], set()) & expected
            result.append(
                AssessmentCoverage(
                    assessment_id=row["id"],
                    title=row["title"],
                    group_id=row["group_id"],
                    subject_id=row["subject_id"],
                    graded_on=row["graded_on"],
                    expected_student_count=len(expected),
                    grade_student_count=len(with_grade),
                    non_grade_student_count=len(with_outcome),
                    missing_student_count=len(expected - with_grade - with_outcome),
                )
            )
        return result

    return current.transaction(actor, "grading.manage", read)
