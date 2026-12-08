from datetime import datetime
from typing import Any, ClassVar
from uuid import UUID, uuid4

from bod_core.users.models import utcnow
from sqlalchemy import Column, DateTime, ForeignKeyConstraint, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlmodel import Field, SQLModel


class SchoolForm(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "school_forms"
    __table_args__ = (ForeignKeyConstraint(["created_by"], ["users.id"]),)
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    title: str
    created_by: UUID
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )


class FormVersion(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "form_versions"
    __table_args__ = (
        ForeignKeyConstraint(["form_id"], ["school_forms.id"]),
        UniqueConstraint("form_id", "number"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    form_id: UUID
    number: int
    fields: list[dict[str, Any]] = Field(sa_column=Column(JSONB, nullable=False))
    recipient_ids: list[str] = Field(sa_column=Column(JSONB, nullable=False))
    due_at: datetime = Field(sa_column=Column(DateTime(timezone=True), nullable=False))
    status: str = "draft"
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )
    published_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )


class FormResponse(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "form_responses"
    __table_args__ = (
        ForeignKeyConstraint(["version_id"], ["form_versions.id"]),
        ForeignKeyConstraint(["responded_by"], ["users.id"]),
        UniqueConstraint("version_id", "responded_by"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    version_id: UUID
    responded_by: UUID
    answers: dict[str, Any] = Field(sa_column=Column(JSONB, nullable=False))
    submitted_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )
