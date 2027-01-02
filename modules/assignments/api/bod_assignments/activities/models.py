from datetime import datetime
from decimal import Decimal
from typing import Any, ClassVar
from uuid import UUID, uuid4

from bod_core.users.models import utcnow
from sqlalchemy import (
    CheckConstraint,
    Column,
    DateTime,
    ForeignKeyConstraint,
    Numeric,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlmodel import Field, SQLModel


class ActivityVersion(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "activity_versions"
    __table_args__ = (
        ForeignKeyConstraint(["group_id"], ["teaching_groups.id"]),
        ForeignKeyConstraint(["subject_id"], ["subjects.id"]),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        CheckConstraint(
            "status IN ('draft', 'published')", name="activity_version_status"
        ),
        CheckConstraint("max_attempts BETWEEN 1 AND 20", name="activity_max_attempts"),
        CheckConstraint(
            "delivery_mode IN ('self', 'live')", name="activity_delivery_mode"
        ),
        UniqueConstraint(
            "activity_id", "number", name="activity_version_number_unique"
        ),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    activity_id: UUID
    number: int = 1
    group_id: UUID
    subject_id: UUID
    title: str = Field(max_length=200)
    kind: str = "quiz"
    questions: list[dict[str, Any]] = Field(sa_column=Column(JSONB, nullable=False))
    recipient_ids: list[str] = Field(
        default_factory=list,
        sa_column=Column(JSONB, nullable=False, server_default=text("'[]'::jsonb")),
    )
    due_at: datetime = Field(sa_column=Column(DateTime(timezone=True), nullable=False))
    max_attempts: int = 1
    delivery_mode: str = "self"
    status: str = "draft"
    created_by: UUID
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
    published_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )
    archived_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )


class ActivityContextLink(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "activity_context_links"
    __table_args__ = (
        ForeignKeyConstraint(["version_id"], ["activity_versions.id"]),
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


class ActivityAttempt(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "activity_attempts"
    audit_fields: ClassVar[frozenset[str]] = frozenset(
        {"version_id", "number", "status", "submitted_at"}
    )
    __table_args__ = (
        ForeignKeyConstraint(["version_id"], ["activity_versions.id"]),
        ForeignKeyConstraint(["student_id"], ["persons.id"]),
        UniqueConstraint("version_id", "student_id", "number"),
        CheckConstraint(
            "status IN ('in_progress', 'submitted')", name="activity_attempt_status"
        ),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    version_id: UUID
    student_id: UUID
    number: int
    answers: dict[str, str] = Field(
        default_factory=dict,
        sa_column=Column(JSONB, nullable=False, server_default=text("'{}'::jsonb")),
    )
    status: str = "in_progress"
    points: int | None = None
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
    submitted_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )


class LiveSession(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "activity_live_sessions"
    audit_fields: ClassVar[frozenset[str]] = frozenset(
        {"version_id", "status", "question_index", "updated_at"}
    )
    __table_args__ = (
        ForeignKeyConstraint(["version_id"], ["activity_versions.id"]),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        CheckConstraint(
            "status IN ('lobby', 'started', 'open', 'closed', 'revealed', 'completed')",
            name="activity_live_session_status",
        ),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    version_id: UUID
    created_by: UUID
    join_code: str | None = Field(default=None, max_length=16)
    lesson_occurrence_id: UUID | None = None
    channel_id: UUID | None = None
    show_leaderboard: bool = False
    score_speed: bool = False
    status: str = "lobby"
    question_index: int = -1
    last_revealed_index: int = -1
    question_opened_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )
    question_closes_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
    updated_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class LiveParticipant(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "activity_live_participants"
    __table_args__ = (
        ForeignKeyConstraint(["session_id"], ["activity_live_sessions.id"]),
        ForeignKeyConstraint(["student_id"], ["persons.id"]),
    )
    session_id: UUID = Field(primary_key=True)
    student_id: UUID = Field(primary_key=True)
    joined_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class LiveAnswer(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "activity_live_answers"
    audit_fields: ClassVar[frozenset[str]] = frozenset(
        {"session_id", "question_index", "received_at"}
    )
    __table_args__ = (
        ForeignKeyConstraint(
            ["session_id", "student_id"],
            [
                "activity_live_participants.session_id",
                "activity_live_participants.student_id",
            ],
        ),
        UniqueConstraint("session_id", "student_id", "question_index"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    session_id: UUID
    student_id: UUID
    question_index: int
    answer: str
    correct: bool | None = None
    game_points: int = 0
    received_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class ActivityGradeProposal(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "activity_grade_proposals"
    audit_fields: ClassVar[frozenset[str]] = frozenset({"attempt_id", "grade_id"})
    __table_args__ = (
        ForeignKeyConstraint(["attempt_id"], ["activity_attempts.id"]),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        UniqueConstraint("attempt_id"),
        CheckConstraint("weight > 0", name="activity_grade_proposal_weight"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    attempt_id: UUID
    scale: list[str] = Field(sa_column=Column(JSONB, nullable=False))
    value: str = Field(max_length=100)
    weight: Decimal = Field(sa_column=Column(Numeric(12, 4), nullable=False))
    grade_id: UUID | None = None
    created_by: UUID
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
