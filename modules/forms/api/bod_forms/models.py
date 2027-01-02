from datetime import datetime
from typing import Any, ClassVar
from uuid import UUID, uuid4

from bod_core.users.models import utcnow
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKeyConstraint,
    String,
    UniqueConstraint,
    text,
)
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
    allow_response_edit: bool = Field(
        default=False,
        sa_column=Column(Boolean, nullable=False, server_default=text("false")),
    )
    allow_response_withdrawal: bool = Field(
        default=False,
        sa_column=Column(Boolean, nullable=False, server_default=text("false")),
    )
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )
    published_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )


class FormContextLink(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "form_context_links"
    __table_args__ = (
        ForeignKeyConstraint(["version_id"], ["form_versions.id"]),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        UniqueConstraint("version_id"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    version_id: UUID
    lesson_occurrence_id: UUID | None = None
    channel_id: UUID | None = None
    created_by: UUID
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class FormResponse(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "form_responses"
    audit_fields: ClassVar[frozenset[str]] = frozenset(
        {"version_id", "status", "submitted_at"}
    )
    __table_args__ = (
        ForeignKeyConstraint(["version_id"], ["form_versions.id"]),
        ForeignKeyConstraint(["responded_by"], ["users.id"]),
        UniqueConstraint("version_id", "responded_by"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    version_id: UUID
    responded_by: UUID
    answers: dict[str, Any] = Field(sa_column=Column(JSONB, nullable=False))
    status: str = Field(
        default="submitted",
        sa_column=Column(String, nullable=False, server_default=text("'submitted'")),
    )
    submitted_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )


class FormResponseDraft(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "form_response_drafts"
    __table_args__ = (
        ForeignKeyConstraint(["version_id"], ["form_versions.id"]),
        ForeignKeyConstraint(["responded_by"], ["users.id"]),
        UniqueConstraint("version_id", "responded_by"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    version_id: UUID
    responded_by: UUID
    answers: dict[str, Any] = Field(sa_column=Column(JSONB, nullable=False))
    updated_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )


class FormResponseRevision(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "form_response_revisions"
    __table_args__ = (
        ForeignKeyConstraint(["response_id"], ["form_responses.id"]),
        ForeignKeyConstraint(["changed_by"], ["users.id"]),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    response_id: UUID
    changed_by: UUID
    action: str
    data: dict[str, Any] = Field(sa_column=Column(JSONB, nullable=False))
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )
