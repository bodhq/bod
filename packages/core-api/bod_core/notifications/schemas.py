from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import Field

from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.operations.schemas import IdempotentCommand


class NotificationRead(DomainRead):
    id: UUID
    sequence: int
    created_at: datetime
    read_at: datetime | None
    event_type: str
    source_type: str
    source_id: str
    parameters: dict[str, Any]


class NotificationPage(DomainRead):
    items: list[NotificationRead]
    unread_count: int
    watermark: int
    next_before_sequence: int | None


class MarkRead(IdempotentCommand):
    through_sequence: int = Field(ge=0, strict=True)


class ReadResult(DomainRead):
    changed_count: int
    unread_count: int


class PreferenceWrite(DomainInput):
    event_type: str = Field(max_length=100)
    enabled: bool


class WorkItem(DomainRead):
    source_type: str
    source_id: UUID
    title: str
    due_at: datetime
    state: str
    action_available: bool


class WorkProvider(DomainRead):
    provider: str
    truncated: bool
    items: list[WorkItem]


class WorkOverview(DomainRead):
    providers: list[WorkProvider]


class PushDeviceCreate(IdempotentCommand):
    endpoint: str = Field(min_length=1, max_length=2000)
    p256dh: str = Field(min_length=1, max_length=512, pattern=r"^[A-Za-z0-9_-]+$")
    auth: str = Field(min_length=1, max_length=512, pattern=r"^[A-Za-z0-9_-]+$")
    label: str = Field(min_length=1, max_length=200)


class PushDeviceRead(DomainRead):
    id: UUID
    label: str
    created_at: datetime
    revoked_at: datetime | None
    delivery_available: bool = False


class PushConfiguration(DomainRead):
    delivery_available: bool
    reason: str
    vapid_public_key: str | None
    registration_method: Literal["push_manager_subscription"]
    registration_path: str
    content_encoding: Literal["aes128gcm"]
    payload_kind: Literal["inbox_signal"]


class PushDeliveryRead(DomainRead):
    id: UUID
    notification_id: UUID
    status: Literal["pending", "sending", "accepted", "failed", "cancelled"]
    attempts: int
    available_at: datetime
    claimed_at: datetime | None
    finished_at: datetime | None
    last_reason: str | None
