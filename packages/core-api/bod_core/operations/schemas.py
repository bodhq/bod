from datetime import datetime
from typing import ClassVar, Literal
from uuid import UUID

from pydantic import Field

from bod_core.domain.schemas import DomainInput, DomainRead


class IdempotentCommand(DomainInput):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset()
    legacy_default_field_sets: ClassVar[tuple[frozenset[str], ...]] = ()
    command_id: UUID


class RevisionCommand(IdempotentCommand):
    expected_revision: str = Field(pattern=r"^[0-9a-f]{64}$")


class CommandAcknowledgement(DomainRead):
    command_id: UUID
    namespace: Literal["core", "timetable"]
    status: Literal["committed", "unknown"]
    committed_at: datetime | None = None
    operation: str | None = None
    request_fingerprint: str | None = None
