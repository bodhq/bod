from datetime import datetime
from typing import Any, ClassVar
from uuid import UUID, uuid4

from sqlalchemy import Column, DateTime, ForeignKeyConstraint, Index
from sqlalchemy.dialects.postgresql import JSONB
from sqlmodel import Field, SQLModel

from bod_core.users.models import utcnow


class CommandRecord(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "core_commands"
    __table_args__ = (ForeignKeyConstraint(["actor_id"], ["users.id"]),)
    actor_id: UUID = Field(primary_key=True)
    command_id: UUID = Field(primary_key=True)
    operation: str = Field(max_length=100)
    request_hash: str = Field(max_length=64)
    response: dict[str, Any] = Field(sa_column=Column(JSONB, nullable=False))
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )


class OperationPlan(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "core_operation_plans"
    __table_args__ = (
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        Index("ix_core_operation_plans_owner_kind", "created_by", "kind", "created_at"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    kind: str = Field(max_length=100)
    created_by: UUID
    revision: str = Field(max_length=64)
    data: dict[str, Any] = Field(sa_column=Column(JSONB, nullable=False))
    status: str = "preview"
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )
    expires_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False)
    )
    completed_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )


class SchoolConfiguration(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "school_configuration"
    id: str = Field(default="school", primary_key=True, max_length=20)
    locale: str = "cs"
    timezone: str = "Europe/Prague"
    updated_by: UUID | None = Field(default=None, foreign_key="users.id")
    updated_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
