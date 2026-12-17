from datetime import date, datetime
from typing import Literal
from uuid import UUID

from bod_core.domain.schemas import DomainRead
from bod_core.operations.schemas import IdempotentCommand
from pydantic import Field


class ClassificationReviewDraftCreate(IdempotentCommand):
    student_id: UUID
    subject_id: UUID
    school_year_id: UUID
    period_from: date
    period_to: date
    classification_announced_on: date | None = None
    external_reference: str | None = Field(default=None, max_length=500)
    assigned_to: UUID | None = None
    note: str | None = Field(default=None, max_length=10000)


class ClassificationReviewDraftRead(DomainRead):
    id: UUID
    student_id: UUID
    subject_id: UUID
    school_year_id: UUID
    period_from: date
    period_to: date
    classification_announced_on: date | None
    external_reference: str | None
    assigned_to: UUID | None
    note: str | None
    created_by: UUID
    created_at: datetime
    status: Literal["draft"] = "draft"
    submitted_through_system: Literal[False] = False
    legal_deadline_calculated: Literal[False] = False
    student_eligibility_verified: Literal[False] = False
    assignee_authority_verified: Literal[False] = False
