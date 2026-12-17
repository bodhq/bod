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


class ReservableResource(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "reservable_resources"
    __table_args__ = (ForeignKeyConstraint(["room_id"], ["rooms.id"]),)
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    name: str
    kind: str
    room_id: UUID | None = Field(default=None, unique=True)
    capacity: int = 1
    is_active: bool = True


class ReservationSeries(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "reservation_series"
    __table_args__ = (
        ForeignKeyConstraint(["resource_id"], ["reservable_resources.id"]),
        ForeignKeyConstraint(["reserved_by"], ["users.id"]),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    resource_id: UUID
    reserved_by: UUID
    definition: dict[str, Any] = Field(sa_column=Column(JSONB, nullable=False))
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class ResourceReservation(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "resource_reservations"
    __table_args__ = (
        ForeignKeyConstraint(["resource_id"], ["reservable_resources.id"]),
        ForeignKeyConstraint(["reserved_by"], ["users.id"]),
        ForeignKeyConstraint(
            ["series_id"], ["reservation_series.id"], name="fk_reservation_series"
        ),
        UniqueConstraint(
            "series_id", "series_position", name="uq_reservation_series_position"
        ),
        CheckConstraint(
            "(series_id IS NULL AND series_position IS NULL) OR "
            "(series_id IS NOT NULL AND series_position IS NOT NULL "
            "AND series_position >= 0)",
            name="reservation_series_identity",
        ),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    resource_id: UUID = Field(index=True)
    event_occurrence_id: UUID | None = Field(default=None, index=True)
    series_id: UUID | None = Field(default=None, index=True)
    series_position: int | None = None
    reserved_by: UUID
    starts_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False)
    )
    ends_at: datetime = Field(sa_column=Column(DateTime(timezone=True), nullable=False))
    quantity: int = 1
    purpose: str
    status: str = "active"
    availability_verified: bool = False
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )
    cancelled_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )
