from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainRead
from bod_core.domain.service import instant, require
from bod_core.domain.workflows import record_revision
from bod_core.notifications.service import emit
from bod_core.operations.schemas import IdempotentCommand, RevisionCommand
from bod_school.audiences import SchoolAudience
from bod_school.repository import group_students
from pydantic import Field

from .intervals import audience_day
from .notifications import recipients as notification_recipients
from .service import editable


def occurrence_recipient_allowed(
    repo: Any, actor: AccessContext, event: dict[str, Any]
) -> bool:
    day = audience_day(repo, event["starts_at"])
    members = (
        set().union(
            *(
                group_students(repo, UUID(group), day)
                for group in event["target_group_ids"]
            )
        )
        if event["target_group_ids"]
        else set()
    )
    return bool(
        SchoolAudience(repo, actor).students(event, day=day)
        & members
        & {UUID(identity) for identity in event["recipient_ids"]}
    )


def notify_occurrence(
    current: Any, event: dict[str, Any], occurrence: dict[str, Any], command_id: UUID
) -> None:
    if event["status"] != "active":
        return
    effective = event | {
        "starts_at": occurrence["starts_at"],
        "ends_at": occurrence["ends_at"],
    }
    day = audience_day(current.repo, effective["starts_at"])
    members = (
        set().union(
            *(
                group_students(current.repo, UUID(group), day)
                for group in effective["target_group_ids"]
            )
        )
        if effective["target_group_ids"]
        else set()
    )
    effective["recipient_ids"] = [
        identity for identity in effective["recipient_ids"] if UUID(identity) in members
    ]
    emit(
        current.repo,
        recipient_kind="person",
        key=f"calendar:occurrence:{command_id}:{occurrence['id']}:{record_revision(occurrence)}",
        event_type="calendar.occurrence_changed",
        source_type="school_event_occurrences",
        source_id=str(occurrence["id"]),
        parameters={
            "event_id": str(event["id"]),
            "occurrence_id": str(occurrence["id"]),
        },
        recipients=notification_recipients(current.repo, effective),
    )


def view(row: dict[str, Any]) -> dict[str, Any]:
    return (
        row
        | {"revision": record_revision(row)}
        | {
            key: instant(row[key])
            for key in ("starts_at", "ends_at", "created_at", "updated_at")
        }
    )


def validate_interval(starts_at: datetime, ends_at: datetime) -> None:
    require(
        starts_at.tzinfo is not None
        and ends_at.tzinfo is not None
        and starts_at < ends_at,
        "Výskyt vyžaduje platný interval s časovým pásmem.",
        reason="calendar_occurrence_interval_invalid",
    )


def reservation_event(
    repo: DomainRepository, actor: AccessContext, identity: UUID
) -> dict[str, Any] | None:
    occurrence = repo.one("school_event_occurrences", id=identity)
    event = repo.one("school_events", id=occurrence["event_id"])
    if (
        editable(actor, event)
        and occurrence["status"] == "scheduled"
        and event["status"] in {"draft", "active"}
    ):
        return occurrence
    return None


class OccurrenceCreate(IdempotentCommand):
    starts_at: datetime
    ends_at: datetime


class OccurrenceChange(RevisionCommand):
    starts_at: datetime
    ends_at: datetime
    status: Literal["scheduled", "cancelled"]
    reason: str = Field(min_length=1, max_length=1000)


class OccurrenceRead(DomainRead):
    id: UUID
    event_id: UUID
    series_id: UUID | None = None
    series_position: int | None = None
    is_exception: bool = False
    starts_at: datetime
    ends_at: datetime
    status: Literal["scheduled", "cancelled"]
    created_by: UUID
    created_at: datetime
    updated_at: datetime
    revision: str
    notifications_available: bool = True
