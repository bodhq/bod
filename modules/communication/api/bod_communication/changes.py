import time
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.audit.models import AuditEvent
from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainRead
from pydantic import Field
from sqlalchemy import and_, exists, func, or_, select
from sqlmodel import Session

from .change_order import lock_change_sequence
from .history import visible_messages
from .models import CommunicationChange


class ChangeRead(DomainRead):
    sequence: int
    conversation_id: UUID
    message_id: UUID | None
    event_type: Literal[
        "message_created",
        "message_edited",
        "message_deleted",
        "reaction_changed",
        "pin_changed",
        "bookmark_changed",
        "attachments_changed",
        "membership_added",
        "membership_removed",
        "conversation_created",
        "identity_changed",
        "permissions_changed",
        "read_changed",
    ]
    actor_id: UUID | None
    target_user_id: UUID | None
    created_at: datetime


class ChangePage(DomainRead):
    changes: list[ChangeRead]
    next_cursor: int


ChangeAfter = Annotated[int, Field(ge=0, le=9223372036854775807)] | Literal["now"]


def stream_deadline() -> float:
    return time.monotonic() + 55


def stream_open(deadline: float) -> bool:
    return time.monotonic() < deadline


def current_cursor(repo: DomainRepository) -> int:
    lock_change_sequence(repo.db.connection())
    table = repo.table("communication_changes")
    return int(
        repo.db.execute(
            select(func.coalesce(func.max(table.c.sequence), 0))
        ).scalar_one()
    )


def change_page(
    repo: DomainRepository, actor: AccessContext, after: int, limit: int
) -> ChangePage:
    changes = repo.table("communication_changes")
    members = repo.table("conversation_members")
    allowed = visible_messages(repo, actor.user.id)
    active = exists(
        select(1).where(
            members.c.conversation_id == changes.c.conversation_id,
            members.c.user_id == actor.user.id,
            members.c.removed_at.is_(None),
            or_(
                members.c.hidden_through == 0,
                changes.c.created_at >= members.c.joined_at,
            ),
            or_(
                changes.c.message_id.is_(None),
                changes.c.message_id.in_(select(allowed.c.id)),
            ),
        )
    )
    removal = and_(
        changes.c.event_type == "membership_removed",
        changes.c.target_user_id == actor.user.id,
    )
    query = (
        select(changes)
        .where(
            changes.c.sequence > after,
            or_(active, removal),
            or_(changes.c.private_to.is_(None), changes.c.private_to == actor.user.id),
        )
        .order_by(changes.c.sequence)
        .limit(limit)
    )
    rows = [
        ChangeRead.model_validate(dict(row))
        for row in repo.db.execute(query).mappings()
    ]
    return ChangePage(changes=rows, next_cursor=rows[-1].sequence if rows else after)


MESSAGE_EVENTS = {
    "communication.message_sent": "message_created",
    "communication.message_edited": "message_edited",
    "communication.message_deleted": "message_deleted",
    "communication.reaction_added": "reaction_changed",
    "communication.reaction_removed": "reaction_changed",
    "communication.message_pin": "pin_changed",
    "communication.message_bookmark": "bookmark_changed",
}


def audit_recorded(session: Session, event: AuditEvent) -> None:
    repo = DomainRepository(session)
    kind = MESSAGE_EVENTS.get(event.event_code)
    message_id: UUID | None = None
    conversation_id: UUID | None = None
    target_user_id: UUID | None = None
    private_to: UUID | None = None
    if kind is not None and event.entity_type == "messages":
        message_id = UUID(event.entity_id)
        rows = repo.rows("messages", id=message_id)
        if not rows:
            return
        conversation_id = rows[0]["conversation_id"]
        if kind == "bookmark_changed":
            private_to = event.actor_user_id
    elif event.event_code in {"media.attached", "media.detached"}:
        data = event.after_data or event.before_data or {}
        if data.get("source_type") != "messages" or not data.get("source_id"):
            return
        message_id = UUID(str(data["source_id"]))
        rows = repo.rows("messages", id=message_id)
        if not rows:
            return
        conversation_id = rows[0]["conversation_id"]
        kind = "attachments_changed"
    elif event.event_code == "communication.membership_changed":
        data = event.after_data or {}
        if not data.get("conversation_id") or not data.get("user_id"):
            return
        conversation_id = UUID(str(data["conversation_id"]))
        target_user_id = UUID(str(data["user_id"]))
        kind = "membership_removed" if data.get("removed_at") else "membership_added"
    elif event.event_code == "communication.conversation_created":
        conversation_id = UUID(event.entity_id)
        kind = "conversation_created"
    elif event.event_code == "communication.read_changed":
        data = event.after_data or {}
        if not data.get("conversation_id") or not event.actor_user_id:
            return
        conversation_id = UUID(str(data["conversation_id"]))
        private_to = event.actor_user_id
        kind = "read_changed"
    if conversation_id is None or kind is None:
        return
    session.add(
        CommunicationChange(
            conversation_id=conversation_id,
            message_id=message_id,
            event_type=kind,
            actor_id=event.actor_user_id,
            target_user_id=target_user_id,
            private_to=private_to,
        )
    )
