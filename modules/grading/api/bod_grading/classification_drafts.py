from datetime import date, datetime
from typing import Any, Literal
from uuid import UUID

from bod_core.domain.schemas import DomainRead
from bod_core.operations.schemas import IdempotentCommand
from pydantic import Field


class CreateClassificationDraft(IdempotentCommand):
    student_id: UUID
    group_id: UUID
    subject_id: UUID
    period_from: date
    period_to: date
    proposed_value: str = Field(min_length=1, max_length=100)
    justification: str = Field(min_length=1, max_length=10000)
    source_grade_ids: list[UUID] = Field(min_length=1, max_length=200)


class ClassificationDraftRead(DomainRead):
    id: UUID
    student_id: UUID
    group_id: UUID
    subject_id: UUID
    period_from: date
    period_to: date
    proposed_value: str
    justification: str
    source_grades: list[dict[str, Any]]
    created_by: UUID
    created_at: datetime
    status: Literal["draft"] = "draft"
    official_decision: Literal[False] = False
