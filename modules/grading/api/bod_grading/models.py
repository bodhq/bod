from datetime import date, datetime
from typing import Any, ClassVar
from uuid import UUID, uuid4

from bod_core.users.models import utcnow
from sqlalchemy import Column, DateTime, ForeignKeyConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlmodel import Field, SQLModel


class StudentGrade(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "student_grades"
    __table_args__ = (
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        ForeignKeyConstraint(["student_id"], ["users.id"]),
        ForeignKeyConstraint(["group_id"], ["teaching_groups.id"]),
        ForeignKeyConstraint(["subject_id"], ["subjects.id"]),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    group_id: UUID
    student_id: UUID
    subject_id: UUID
    period_from: date
    period_to: date
    graded_on: date
    scale: list[str] = Field(sa_column=Column(JSONB, nullable=False))
    value: str
    comment: str | None = None
    status: str = "draft"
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


class GradeRevision(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "grade_revisions"
    __table_args__ = (
        ForeignKeyConstraint(["grade_id"], ["student_grades.id"]),
        ForeignKeyConstraint(["changed_by"], ["users.id"]),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    grade_id: UUID
    changed_by: UUID
    reason: str
    data: dict[str, Any] = Field(sa_column=Column(JSONB, nullable=False))
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )
