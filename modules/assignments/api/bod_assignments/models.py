from datetime import datetime
from typing import Any, ClassVar
from uuid import UUID, uuid4

from bod_core.users.models import utcnow
from sqlalchemy import Column, DateTime, ForeignKeyConstraint, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlmodel import Field, SQLModel


class SchoolAssignment(SQLModel, table=True):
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
    __table_args__ = (
        ForeignKeyConstraint(["assignment_id"], ["school_assignments.id"]),
        ForeignKeyConstraint(["student_id"], ["users.id"]),
        UniqueConstraint("assignment_id", "student_id"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    assignment_id: UUID
    student_id: UUID
    text: str
    attempt: int = 1
    submitted_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )
    late: bool = False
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
