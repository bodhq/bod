from datetime import datetime
from typing import Any, ClassVar
from uuid import UUID

from sqlalchemy import Column, DateTime
from sqlalchemy.dialects.postgresql import JSONB
from sqlmodel import Field, SQLModel

from bod_core.users.models import utcnow


class DataPolicy(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "data_policies"
    audit_fields: ClassVar[frozenset[str]] = frozenset(
        {"dataset", "retention_days", "reviewed_at"}
    )
    dataset: str = Field(primary_key=True, max_length=100)
    purpose: str
    lawful_basis: str
    source: str
    recipients: list[str] = Field(sa_column=Column(JSONB, nullable=False))
    retention_days: int | None = None
    retention_rule: str
    reviewed_by: UUID = Field(foreign_key="users.id")
    reviewed_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
