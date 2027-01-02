from datetime import datetime
from typing import Any, ClassVar
from uuid import UUID, uuid4

from bod_core.users.models import utcnow
from sqlalchemy import (
    CheckConstraint,
    Column,
    DateTime,
    ForeignKeyConstraint,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlmodel import Field, SQLModel


class SchoolEvent(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "school_events"
    __table_args__ = (ForeignKeyConstraint(["organizer_id"], ["users.id"]),)
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    title: str
    description: str | None = None
    organizer_id: UUID
    starts_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False)
    )
    ends_at: datetime = Field(sa_column=Column(DateTime(timezone=True), nullable=False))
    all_day: bool = False
    timezone: str = "Europe/Prague"
    location: str | None = None
    teaching: dict[str, Any] | None = Field(
        default=None, sa_column=Column(JSONB, nullable=True)
    )
    target_group_ids: list[str] = Field(sa_column=Column(JSONB, nullable=False))
    recipient_ids: list[str] = Field(sa_column=Column(JSONB, nullable=False))
    status: str = "active"
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )
    updated_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )


class EventRegistrationSettings(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "event_registration_settings"
    __table_args__ = (
        ForeignKeyConstraint(["event_id"], ["school_events.id"]),
        CheckConstraint("capacity > 0", name="event_registration_capacity"),
    )
    event_id: UUID = Field(primary_key=True)
    capacity: int
    created_by: UUID = Field(foreign_key="users.id")
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class EventRegistration(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "event_registrations"
    __table_args__ = (
        ForeignKeyConstraint(["event_id"], ["school_events.id"]),
        ForeignKeyConstraint(["student_id"], ["persons.id"]),
        UniqueConstraint("event_id", "student_id"),
        CheckConstraint(
            "status IN ('registered', 'waiting', 'cancelled')",
            name="event_registration_status",
        ),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    event_id: UUID
    student_id: UUID
    status: str = "registered"
    updated_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class EventSeries(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "school_event_series"
    __table_args__ = (
        ForeignKeyConstraint(["event_id"], ["school_events.id"]),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        CheckConstraint(
            "status IN ('active', 'cancelled')", name="calendar_series_status"
        ),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    event_id: UUID
    starts_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False)
    )
    ends_at: datetime = Field(sa_column=Column(DateTime(timezone=True), nullable=False))
    timezone: str
    repeat_count: int
    status: str = "active"
    excluded_dates: list[str] = Field(
        default_factory=list, sa_column=Column(JSONB, nullable=False)
    )
    created_by: UUID
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
    updated_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class EventOccurrence(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "school_event_occurrences"
    __table_args__ = (
        ForeignKeyConstraint(["event_id"], ["school_events.id"]),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        ForeignKeyConstraint(["series_id"], ["school_event_series.id"]),
        UniqueConstraint("series_id", "series_position"),
        CheckConstraint(
            "(series_id IS NULL AND series_position IS NULL) OR "
            "(series_id IS NOT NULL AND series_position IS NOT NULL "
            "AND series_position >= 0)",
            name="calendar_occurrence_series_identity",
        ),
        CheckConstraint("starts_at < ends_at", name="calendar_occurrence_interval"),
        CheckConstraint(
            "status IN ('scheduled', 'cancelled')", name="calendar_occurrence_status"
        ),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    event_id: UUID
    series_id: UUID | None = None
    series_position: int | None = None
    is_exception: bool = False
    starts_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False)
    )
    ends_at: datetime = Field(sa_column=Column(DateTime(timezone=True), nullable=False))
    status: str = "scheduled"
    created_by: UUID
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
    updated_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
