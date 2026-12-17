from datetime import date
from typing import Literal
from uuid import UUID

from bod_core.domain.schemas import DomainRead


class AssessmentCoverage(DomainRead):
    assessment_id: UUID
    title: str
    group_id: UUID
    subject_id: UUID
    graded_on: date
    expected_student_count: int
    grade_student_count: int
    non_grade_student_count: int
    missing_student_count: int
    audience_basis: Literal["publication_snapshot"] = "publication_snapshot"
    absence_is_failure: Literal[False] = False
