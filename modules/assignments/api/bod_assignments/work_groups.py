from datetime import datetime
from typing import Literal
from uuid import UUID

from bod_core.domain.schemas import DomainRead
from bod_core.operations.schemas import IdempotentCommand
from pydantic import Field


class WorkGroupCreate(IdempotentCommand):
    name: str = Field(min_length=1, max_length=200)
    student_ids: list[UUID] = Field(min_length=2, max_length=30)


class WorkGroupRead(DomainRead):
    id: UUID
    assignment_id: UUID
    name: str
    student_ids: list[UUID]
    created_by: UUID
    created_at: datetime
    submission_available: Literal[False] = False
