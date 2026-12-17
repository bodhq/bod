from datetime import date, datetime
from typing import Any, Literal
from uuid import UUID

from bod_core.domain.schemas import DomainRead
from bod_core.domain.workflows import record_revision
from bod_core.operations.schemas import IdempotentCommand
from pydantic import Field


class PolicyDraftCreate(IdempotentCommand):
    previous_id: UUID | None = None
    expected_previous_revision: str | None = Field(
        default=None, pattern=r"^[0-9a-f]{64}$"
    )
    school_year_id: UUID
    subject_id: UUID | None = None
    title: str = Field(min_length=1, max_length=200)
    source_document_reference: str = Field(min_length=1, max_length=500)
    policy_text: str = Field(min_length=1, max_length=50000)
    effective_from: date
    effective_to: date


class PolicyDraftRead(DomainRead):
    id: UUID
    series_id: UUID
    version: int
    previous_id: UUID | None
    school_year_id: UUID
    subject_id: UUID | None
    title: str
    source_document_reference: str
    policy_text: str
    effective_from: date
    effective_to: date
    created_by: UUID
    created_at: datetime
    revision: str
    status: Literal["draft"] = "draft"
    enforced: Literal[False] = False


def view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {"revision": record_revision(row)}
