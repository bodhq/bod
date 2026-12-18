from datetime import datetime
from typing import Literal
from uuid import UUID

from bod_core.domain.schemas import DomainRead
from bod_core.operations.schemas import IdempotentCommand, RevisionCommand
from pydantic import Field


class IncidentCreate(IdempotentCommand):
    person_id: UUID
    person_kind: Literal["student", "employee"]
    occurred_at: datetime
    location: str = Field(min_length=1, max_length=500)


class IncidentRead(DomainRead):
    id: UUID
    person_id: UUID
    person_kind: Literal["student", "employee"]
    occurred_at: datetime
    location: str
    report_assessment: Literal["undetermined", "not_required", "required"]
    assessment_reason: str | None
    assessed_by: UUID | None
    assessed_at: datetime | None
    created_by: UUID
    created_at: datetime
    revision: str
    report_submitted: Literal[False] = False
    legal_assessment_complete: Literal[False] = False


class RecordAssessment(RevisionCommand):
    report_assessment: Literal["undetermined", "not_required", "required"]
    reason: str = Field(min_length=1, max_length=1000)
