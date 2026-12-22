from datetime import date, datetime
from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainRead
from bod_core.domain.workflows import record_revision
from bod_core.operations.schemas import IdempotentCommand
from bod_core.users.models import utcnow


def grant_view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {"revision": record_revision(row)}


def active_grants(repo: DomainRepository, actor: AccessContext) -> list[dict[str, Any]]:
    now = utcnow()
    return [
        row
        for row in repo.rows("timetable_read_grants", user_id=actor.user.id)
        if row["revoked_at"] is None and row["starts_at"] <= now < row["ends_at"]
    ]


def grant_allows(grants: list[dict[str, Any]], group_id: UUID, day: date) -> bool:
    return any(
        row["group_id"] == group_id and row["valid_from"] <= day < row["valid_to"]
        for row in grants
    )


class ReadGrantCreate(IdempotentCommand):
    user_id: UUID
    group_id: UUID
    valid_from: date
    valid_to: date
    starts_at: datetime
    ends_at: datetime


class ReadGrantRead(DomainRead):
    recipient_name: str | None = None
    group_name: str | None = None
    id: UUID
    user_id: UUID
    group_id: UUID
    valid_from: date
    valid_to: date
    starts_at: datetime
    ends_at: datetime
    created_by: UUID
    created_at: datetime
    revoked_by: UUID | None
    revoked_at: datetime | None
    revision: str
