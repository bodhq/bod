from datetime import date, datetime
from typing import Literal
from uuid import UUID

from bod_core.domain.schemas import DomainRead
from bod_core.operations.schemas import IdempotentCommand


class SnapshotCreate(IdempotentCommand):
    group_id: UUID
    date_from: date
    date_to: date


class SnapshotEntry(DomainRead):
    id: UUID
    starts_at: datetime
    ends_at: datetime
    topic: str | None
    status: Literal["draft", "signed"]
    signed_by: UUID | None
    updated_by: UUID
    revision: str


class SnapshotRead(DomainRead):
    id: UUID
    group_id: UUID
    date_from: date
    date_to: date
    entries: list[SnapshotEntry]
    created_by: UUID
    created_at: datetime
    period_closed: Literal[False] = False
    attendance_included: Literal[False] = False
    historical_corrections_included: Literal[False] = False
