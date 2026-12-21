from datetime import datetime
from typing import Any, ClassVar
from uuid import UUID, uuid4

from bod_core.users.models import utcnow
from sqlalchemy import (
    Column,
    DateTime,
    ForeignKeyConstraint,
    Integer,
    String,
    UniqueConstraint,
)
from sqlalchemy import text as sql_text
from sqlalchemy.dialects.postgresql import JSONB
from sqlmodel import Field, SQLModel


class SchoolAssignment(SQLModel, table=True):
    audit_fields: ClassVar[frozenset[str]] = frozenset(
        {"status", "current_version_number", "published_at", "updated_at"}
    )
    __tablename__: ClassVar[Any] = "school_assignments"
    __table_args__ = (
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        ForeignKeyConstraint(["group_id"], ["teaching_groups.id"]),
        ForeignKeyConstraint(["subject_id"], ["subjects.id"]),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    group_id: UUID
    subject_id: UUID
    title: str
    instructions: str
    due_at: datetime = Field(sa_column=Column(DateTime(timezone=True), nullable=False))
    allow_late: bool = False
    allow_resubmission: bool = True
    status: str = "draft"
    current_version_number: int = Field(
        default=0,
        sa_column=Column(Integer, nullable=False, server_default=sql_text("0")),
    )
    recipient_ids: list[str] = Field(
        default_factory=list, sa_column=Column(JSONB, nullable=False)
    )
    created_by: UUID
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )
    updated_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )
    published_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )


class AssignmentSubmission(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "assignment_submissions"
    audit_fields: ClassVar[frozenset[str]] = frozenset(
        {
            "assignment_id",
            "assignment_version_number",
            "attempt",
            "workflow_status",
            "submitted_at",
            "feedback_at",
            "late",
        }
    )
    __table_args__ = (
        ForeignKeyConstraint(["assignment_id"], ["school_assignments.id"]),
        ForeignKeyConstraint(
            ["assignment_id", "assignment_version_number"],
            ["assignment_versions.assignment_id", "assignment_versions.number"],
            name="fk_assignment_submission_version",
        ),
        ForeignKeyConstraint(["student_id"], ["persons.id"]),
        UniqueConstraint("assignment_id", "student_id"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    assignment_id: UUID
    student_id: UUID
    text: str
    attempt: int = 1
    assignment_version_number: int = Field(
        default=1,
        sa_column=Column(Integer, nullable=False, server_default=sql_text("1")),
    )
    submitted_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )
    late: bool = False
    workflow_status: str = Field(
        default="submitted",
        sa_column=Column(
            String, nullable=False, server_default=sql_text("'submitted'")
        ),
    )
    feedback: str | None = None
    feedback_by: UUID | None = None
    feedback_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )


class SubmissionRevision(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "submission_revisions"
    __table_args__ = (
        ForeignKeyConstraint(["submission_id"], ["assignment_submissions.id"]),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    submission_id: UUID
    data: dict[str, Any] = Field(sa_column=Column(JSONB, nullable=False))
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )


class AssignmentVersion(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "assignment_versions"
    __table_args__ = (
        ForeignKeyConstraint(["assignment_id"], ["school_assignments.id"]),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        UniqueConstraint("assignment_id", "number"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    assignment_id: UUID
    number: int
    title: str
    instructions: str
    due_at: datetime = Field(sa_column=Column(DateTime(timezone=True), nullable=False))
    allow_late: bool
    allow_resubmission: bool
    created_by: UUID
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )


class AssignmentAttempt(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "assignment_attempts"
    __table_args__ = (
        ForeignKeyConstraint(["submission_id"], ["assignment_submissions.id"]),
        ForeignKeyConstraint(
            ["assignment_id", "assignment_version_number"],
            ["assignment_versions.assignment_id", "assignment_versions.number"],
        ),
        UniqueConstraint("submission_id", "number"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    submission_id: UUID
    assignment_id: UUID
    number: int
    assignment_version_number: int
    text: str
    submitted_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False)
    )
    late: bool


class AssignmentDraft(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "assignment_drafts"
    __table_args__ = (
        ForeignKeyConstraint(["assignment_id"], ["school_assignments.id"]),
        ForeignKeyConstraint(["student_id"], ["persons.id"]),
        UniqueConstraint("assignment_id", "student_id"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    assignment_id: UUID
    student_id: UUID
    text: str
    updated_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )


class AssignmentLessonLink(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "assignment_lesson_links"
    __table_args__ = (
        ForeignKeyConstraint(["assignment_id"], ["school_assignments.id"]),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        UniqueConstraint("assignment_id"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    assignment_id: UUID
    lesson_occurrence_id: UUID
    created_by: UUID
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )


class AssignmentChannelLink(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "assignment_channel_links"
    __table_args__ = (
        ForeignKeyConstraint(["assignment_id"], ["school_assignments.id"]),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        UniqueConstraint("assignment_id"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    assignment_id: UUID
    channel_id: UUID
    created_by: UUID
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )


class AssignmentWorkGroup(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "assignment_work_groups"
    __table_args__ = (
        ForeignKeyConstraint(["assignment_id"], ["school_assignments.id"]),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    assignment_id: UUID
    name: str = Field(max_length=200)
    student_ids: list[str] = Field(sa_column=Column(JSONB, nullable=False))
    created_by: UUID
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


from .activities import models as _activities_models  # noqa: E402, F401
