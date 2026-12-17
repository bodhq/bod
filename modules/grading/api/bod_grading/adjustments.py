from datetime import date, datetime
from typing import Any, Literal
from uuid import UUID

from bod_core.domain.schemas import DomainRead
from bod_core.domain.workflows import record_revision
from bod_core.operations.schemas import IdempotentCommand, RevisionCommand
from pydantic import Field


class AdjustmentCreate(IdempotentCommand):
    student_id: UUID
    school_year_id: UUID
    subject_id: UUID | None = None
    valid_from: date
    valid_to: date
    instructions: str = Field(
        min_length=1,
        max_length=10000,
        description="Pouze nezbytné pokyny k hodnocení; nevkládat diagnózu.",
    )
    source_reference: str | None = Field(default=None, max_length=1000)


class AdjustmentRead(DomainRead):
    id: UUID
    student_id: UUID
    school_year_id: UUID
    subject_id: UUID | None
    valid_from: date
    valid_to: date
    instructions: str
    source_reference: str | None
    created_by: UUID
    created_at: datetime
    revoked_by: UUID | None
    revoked_at: datetime | None
    revocation_reason: str | None
    revision: str
    automatically_enforced: Literal[False] = False


class RevokeAdjustment(RevisionCommand):
    reason: str = Field(min_length=1, max_length=1000)


class TeachingAdjustment(DomainRead):
    id: UUID
    student_id: UUID
    subject_id: UUID | None
    valid_from: date
    valid_to: date
    instructions: str
    automatically_enforced: Literal[False] = False


def view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {"revision": record_revision(row)}
