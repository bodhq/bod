from datetime import datetime
from typing import Any, ClassVar
from uuid import UUID, uuid4

from sqlalchemy import (
    BigInteger,
    Column,
    DateTime,
    ForeignKeyConstraint,
    Identity,
    Index,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlmodel import Field, SQLModel

from bod_core.users.models import utcnow


class NotificationEvent(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "notification_events"
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    deduplication_key: str = Field(max_length=255, unique=True)
    event_type: str = Field(max_length=100)
    source_type: str = Field(max_length=100)
    source_id: str = Field(max_length=255)
    parameters: dict[str, Any] = Field(sa_column=Column(JSONB, nullable=False))
    recipients: list[str] = Field(sa_column=Column(JSONB, nullable=False))
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )


class Notification(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "notifications"
    __table_args__ = (
        ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        ForeignKeyConstraint(
            ["event_id"], ["notification_events.id"], ondelete="CASCADE"
        ),
        UniqueConstraint("user_id", "event_id"),
        Index("ix_notifications_owner_sequence", "user_id", "sequence"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    sequence: int | None = Field(
        default=None,
        sa_column=Column(BigInteger, Identity(), nullable=False, unique=True),
    )
    user_id: UUID
    event_id: UUID
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )
    read_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )


class NotificationPreference(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "notification_preferences"
    __table_args__ = (
        ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
    )
    user_id: UUID = Field(primary_key=True)
    event_type: str = Field(primary_key=True, max_length=100)
    enabled: bool = True


class PushDevice(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "notification_push_devices"
    __table_args__ = (
        ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        UniqueConstraint("endpoint_hash"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    user_id: UUID
    endpoint_hash: str = Field(max_length=64)
    encrypted_payload: str | None = None
    label: str = Field(max_length=200)
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )
    revoked_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )


class PushDelivery(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "notification_push_deliveries"
    __table_args__ = (
        ForeignKeyConstraint(
            ["notification_id"], ["notifications.id"], ondelete="CASCADE"
        ),
        ForeignKeyConstraint(
            ["device_id"], ["notification_push_devices.id"], ondelete="CASCADE"
        ),
        UniqueConstraint("notification_id", "device_id"),
        Index("ix_push_delivery_pending", "status", "available_at"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    notification_id: UUID
    device_id: UUID
    status: str = "pending"
    attempts: int = 0
    available_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
    claimed_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )
    finished_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )
    last_reason: str | None = Field(default=None, max_length=100)
