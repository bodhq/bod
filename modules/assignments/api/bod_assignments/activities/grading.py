from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal
from uuid import UUID

from bod_core.domain.schemas import DomainRead
from bod_core.domain.workflows import record_revision
from bod_core.operations.schemas import IdempotentCommand
from pydantic import Field


class ActivityResultContext(DomainRead):
    group_id: UUID
    group_name: str
    subject_id: UUID
    subject_name: str
    school_year_id: UUID
    school_year_name: str
    graded_on: date
    period_from: date
    period_to: date


class ActivityResult(DomainRead):
    attempt_id: UUID
    student_id: UUID
    student_name: str
    student_record_code: str
    teaching_context: ActivityResultContext
    grade_proposal_id: UUID | None = None
    can_create_grade_proposal: bool
    can_convert_to_grade: bool
    grade_conversion_blockers: list[str]
    number: int
    points: int
    max_points: int
    submitted_at: datetime
    revision: str
    grade_id: UUID | None = None


class GradeProposalInput(IdempotentCommand):
    attempt_id: UUID
    expected_attempt_revision: str = Field(pattern=r"^[0-9a-f]{64}$")
    scale: list[str] = Field(min_length=1, max_length=20)
    value: str = Field(min_length=1, max_length=100)
    weight: Decimal = Field(gt=0, max_digits=12, decimal_places=4)


class GradeProposalRead(DomainRead):
    id: UUID
    attempt_id: UUID
    scale: list[str]
    value: str
    weight: Decimal
    created_by: UUID
    created_at: datetime
    status: Literal["draft", "converted"]
    grade_created: bool
    grade_id: UUID | None
    revision: str


class ConvertGradeInput(IdempotentCommand):
    period_from: date
    period_to: date
    graded_on: date


class ConvertedGrade(DomainRead):
    proposal_id: UUID
    attempt_id: UUID
    grade_id: UUID


def proposal_view(row: dict[str, Any]) -> dict[str, Any]:
    row = row | {"weight": Decimal(str(row["weight"])).quantize(Decimal("0.0001"))}
    return row | {
        "status": "converted" if row["grade_id"] else "draft",
        "grade_created": row["grade_id"] is not None,
        "revision": record_revision(row),
    }
