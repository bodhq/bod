from datetime import date, datetime
from typing import Any, Literal
from uuid import UUID

from bod_core.domain.schemas import DomainRead
from bod_core.domain.workflows import record_revision
from bod_core.operations.schemas import IdempotentCommand
from pydantic import Field

EventType = Literal[
    "started",
    "transfer_in",
    "transfer_out",
    "interrupted",
    "resumed",
    "field_changed",
    "form_changed",
    "ended",
]


class StudyEventCreate(IdempotentCommand):
    student_id: UUID
    institution_id: UUID
    event_type: EventType
    effective_on: date
    reason_code: str | None = Field(default=None, max_length=100)
    field_code: str | None = Field(default=None, max_length=100)
    form_code: str | None = Field(default=None, max_length=100)
    source_reference: str | None = Field(default=None, max_length=1000)
    corrects_event_id: UUID | None = None
    expected_corrected_revision: str | None = Field(
        default=None, pattern=r"^[0-9a-f]{64}$"
    )
    correction_reason: str | None = Field(default=None, max_length=1000)


class StudyEventRead(DomainRead):
    id: UUID
    student_id: UUID
    institution_id: UUID
    event_type: EventType
    effective_on: date
    reason_code: str | None
    field_code: str | None
    form_code: str | None
    source_reference: str | None
    corrects_event_id: UUID | None
    correction_reason: str | None
    recorded_by: UUID
    recorded_at: datetime
    revision: str
    superseded: bool = False
    official_codes_verified: Literal[False] = False


def view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {
        "revision": record_revision({k: v for k, v in row.items() if k != "superseded"})
    }
