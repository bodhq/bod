from datetime import datetime
from uuid import UUID

from pydantic import Field

from bod_core.domain.schemas import DomainRead
from bod_core.operations.schemas import RevisionCommand


class PolicyRead(DomainRead):
    dataset: str
    purpose: str | None = None
    lawful_basis: str | None = None
    source: str | None = None
    recipients: list[str] = Field(default_factory=list)
    retention_days: int | None = None
    retention_rule: str | None = None
    reviewed_at: datetime | None = None
    reviewed_by: UUID | None = None
    configured: bool
    revision: str


class PolicyWrite(RevisionCommand):
    purpose: str = Field(min_length=1, max_length=2000)
    lawful_basis: str = Field(min_length=1, max_length=2000)
    source: str = Field(min_length=1, max_length=2000)
    recipients: list[str] = Field(min_length=1, max_length=100)
    retention_days: int | None = Field(default=None, ge=1, le=36500, strict=True)
    retention_rule: str = Field(min_length=1, max_length=2000)
