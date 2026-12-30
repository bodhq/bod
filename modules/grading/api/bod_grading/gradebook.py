from datetime import date
from typing import Literal
from uuid import UUID

from bod_core.domain.schemas import DomainRead
from pydantic import Field

from .assessment_outcomes import OutcomeRead
from .assessments import AssessmentRead
from .schemas import GradeContribution, GradeRead


class ClassificationSummary(DomainRead):
    average: str | None
    contributions: list[GradeContribution]


class GradebookStudent(DomainRead):
    student_id: UUID
    name: str
    name_source: Literal["registry", "account"]
    grades: list[GradeRead]
    outcomes: list[OutcomeRead]
    classification_summary: ClassificationSummary | None = None


class GradebookRead(DomainRead):
    group_id: UUID
    group_name: str
    school_year_id: UUID
    subject_id: UUID
    subject_name: str
    period_from: date
    period_to: date
    roster_on: date
    roster_scope: Literal["on_date", "period"] = Field(
        description="Členství k datu nebo zaznamenané členství kdykoliv v období."
    )
    grade_scope: Literal["all", "own_and_authorized_published"]
    assessment_scope: Literal["all", "own"]
    assessment_grade_links_available: Literal[True] = True
    outcome_scope: Literal["assessment_page"] = Field(
        default="assessment_page",
        description=(
            "Výsledky bez známky jsou omezeny na zobrazenou stránku zadání a žáků."
        ),
    )
    student_total: int
    student_offset: int
    student_limit: int
    students: list[GradebookStudent]
    grade_offset: int
    grade_limit: int
    grades_truncated: bool = Field(
        description="Za touto stránkou známek pro zvolenou stránku žáků existují další."
    )
    assessment_offset: int
    assessment_limit: int
    assessments_have_more: bool
    assessments: list[AssessmentRead]
