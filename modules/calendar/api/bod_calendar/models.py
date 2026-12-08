from datetime import datetime
from typing import Any, ClassVar
from uuid import UUID, uuid4

from bod_core.users.models import utcnow
from sqlalchemy import Column, DateTime, ForeignKeyConstraint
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
