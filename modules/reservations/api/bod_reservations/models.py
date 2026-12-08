from datetime import datetime
from typing import Any, ClassVar
from uuid import UUID, uuid4

from bod_core.users.models import utcnow
from sqlalchemy import Column, DateTime, ForeignKeyConstraint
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


class ResourceReservation(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "resource_reservations"
    __table_args__ = (
        ForeignKeyConstraint(["resource_id"], ["reservable_resources.id"]),
        ForeignKeyConstraint(["reserved_by"], ["users.id"]),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    resource_id: UUID = Field(index=True)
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
