from datetime import date, datetime
from typing import Any, Literal
from uuid import UUID

from bod_core.domain.schemas import DomainRead
from bod_core.domain.workflows import record_revision
from bod_core.operations.schemas import IdempotentCommand
from pydantic import Field


class DocumentCreate(IdempotentCommand):
    document_id: UUID | None = None
    institution_id: UUID
    document_type: str = Field(min_length=1, max_length=100)
    version_label: str = Field(min_length=1, max_length=100)
    title: str = Field(min_length=1, max_length=250)
    source_reference: str = Field(min_length=1, max_length=1000)
    owner_user_id: UUID
    valid_from: date
    valid_to: date | None = None


class DocumentRead(DomainRead):
    id: UUID
    document_id: UUID
    institution_id: UUID
    document_type: str
    version_label: str
    title: str
    source_reference: str
    owner_user_id: UUID
    valid_from: date
    valid_to: date | None
    created_by: UUID
    created_at: datetime
    revision: str
    approval_id: UUID | None = None
    approved_by: UUID | None = None
    approved_at: datetime | None = None
    signature_verified: Literal[False] = False


class ApproveDocument(IdempotentCommand):
    expected_revision: str = Field(pattern=r"^[0-9a-f]{64}$")
    note: str = Field(min_length=1, max_length=1000)


class ApprovalRead(DomainRead):
    id: UUID
    version_id: UUID
    approved_by: UUID
    approved_at: datetime
    note: str
    signature_verified: Literal[False] = False


def view(row: dict[str, Any]) -> dict[str, Any]:
    base = {
        key: value
        for key, value in row.items()
        if key not in {"approval_id", "approved_by", "approved_at"}
    }
    return row | {"revision": record_revision(base)}
