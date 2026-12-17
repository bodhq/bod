from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.schemas import DomainRead
from bod_core.domain.service import instant
from bod_core.domain.workflows import audit
from bod_core.operations.schemas import RevisionCommand
from bod_core.users.models import utcnow
from pydantic import Field

from .models import EventRegistration


def reconcile_waiting(
    current: Any, actor: AccessContext, event: dict[str, Any], capacity: int
) -> None:
    rows = current.repo.rows("event_registrations", event_id=event["id"])
    recipients = set(event["recipient_ids"])
    for row in rows:
        if row["status"] != "cancelled" and str(row["student_id"]) not in recipients:
            entity = current.repo.entity(EventRegistration, {"id": row["id"]})
            before = entity.model_dump(mode="json")
            entity.status, entity.updated_at = "cancelled", utcnow()
            current.repo.add(entity)
            current.repo.flush()
            audit(
                current, actor, "calendar.event_registration_cancelled", entity, before
            )
            row["status"] = "cancelled"
    if event["status"] != "active" or instant(event["starts_at"]) <= utcnow():
        return
    available = capacity - sum(row["status"] == "registered" for row in rows)
    waiting = sorted(
        (row for row in rows if row["status"] == "waiting"),
        key=lambda row: (instant(row["updated_at"]), str(row["id"])),
    )
    users = {u["id"]: u for u in current.repo.rows("people")}
    eligible_students = {
        role["user_id"]
        for role in current.repo.rows("user_roles")
        if current.access.repo.role_context(role["role_code"]) == "student"
    }
    for row in waiting:
        if available <= 0:
            break
        if (
            not users.get(row["student_id"], {}).get("is_active", False)
            or row["student_id"] not in eligible_students
        ):
            continue
        entity = current.repo.entity(EventRegistration, {"id": row["id"]})
        before = entity.model_dump(mode="json")
        entity.status, entity.updated_at = "registered", utcnow()
        current.repo.add(entity)
        current.repo.flush()
        audit(current, actor, "calendar.event_registration_promoted", entity, before)
        available -= 1


class SetRegistration(RevisionCommand):
    capacity: int = Field(ge=1, le=10000, strict=True)


class SettingsRead(DomainRead):
    event_id: UUID
    capacity: int
    created_by: UUID
    created_at: datetime
    waiting_list_available: Literal[True] = True
    revision: str


class RegistrationRead(DomainRead):
    id: UUID
    event_id: UUID
    student_id: UUID
    status: Literal["registered", "waiting", "cancelled"]
    updated_at: datetime


class RegistrationParticipant(RegistrationRead):
    student_name: str


class RegistrationOverview(DomainRead):
    event_id: UUID
    capacity: int
    registered_count: int
    my_status: Literal["registered", "waiting", "cancelled"] | None
    waiting_count: int
    my_waiting_position: int | None
    registration_open: bool
    waiting_list_available: Literal[True] = True
