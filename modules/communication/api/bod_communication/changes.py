import asyncio
import json
import time
from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from bod_core.access.repository import AccessError, AccessRepository
from bod_core.access.services import AccessContext, AccessService
from bod_core.audit.models import AuditEvent
from bod_core.auth.dependencies import CurrentContextDep, SessionDep, no_store
from bod_core.database import engine
from bod_core.domain.repository import DomainRepository
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainRead
from bod_core.domain.services import require
from bod_core.domain.workflows import service
from fastapi import APIRouter, Depends, Header, Query, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from sqlalchemy import and_, exists, or_, select
from sqlmodel import Session

from .models import CommunicationChange, Conversation

router = APIRouter(
    prefix="/communication",
    tags=["communication changes"],
    dependencies=[Depends(no_store)],
    responses=ERROR_RESPONSES,
)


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
        "read_changed",
    ]
    actor_id: UUID | None
    target_user_id: UUID | None
    created_at: datetime


class ChangePage(DomainRead):
    changes: list[ChangeRead]
    next_cursor: int


def change_page(
    repo: DomainRepository, actor: AccessContext, after: int, limit: int
) -> ChangePage:
    changes = repo.table("communication_changes")
    members = repo.table("conversation_members")
    active = exists(
        select(1).where(
            members.c.conversation_id == changes.c.conversation_id,
            members.c.user_id == actor.user.id,
            members.c.removed_at.is_(None),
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


@router.get("/changes", response_model=ChangePage)
def changes(
    actor: CurrentContextDep,
    session: SessionDep,
    after: int = Query(0, ge=0, le=9223372036854775807),
    limit: int = Query(100, ge=1, le=100),
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")
    return current.transaction(
        actor,
        "communication.use",
        lambda fresh: change_page(current.repo, fresh, after, limit),
    )


@router.get(
    "/changes/stream",
    response_class=StreamingResponse,
    responses={200: {"content": {"text/event-stream": {"schema": {"type": "string"}}}}},
)
def stream_changes(
    request: Request,
    actor: CurrentContextDep,
    session: SessionDep,
    after: int = Query(0, ge=0, le=9223372036854775807),
    last_event_id: str | None = Header(
        default=None, alias="Last-Event-ID", max_length=20
    ),
) -> StreamingResponse:
    require(
        last_event_id is None or last_event_id.isascii() and last_event_id.isdigit(),
        "Neplatný kurzor změn.",
        reason="communication_cursor_invalid",
    )
    require(
        last_event_id is None or int(last_event_id) <= 9223372036854775807,
        "Neplatný kurzor změn.",
        reason="communication_cursor_invalid",
    )
    cursor = max(after, int(last_event_id)) if last_event_id else after
    session_id = actor.session.id
    session.close()

    def fetch(position: int) -> ChangePage:
        with Session(engine) as db:
            access = AccessService(AccessRepository(db))
            fresh = access.refresh_actor(actor, domain=True)
            require(fresh.session.id == session_id, "Přihlášení se změnilo.")
            access.require(fresh, "communication.use")
            return change_page(DomainRepository(db), fresh, position, 100)

    async def events() -> Any:
        nonlocal cursor
        deadline = time.monotonic() + 55
        while time.monotonic() < deadline and not await request.is_disconnected():
            try:
                page = await run_in_threadpool(fetch, cursor)
            except AccessError:
                yield "event: access_revoked\ndata: {}\n\n"
                return
            if page.changes:
                for item in page.changes:
                    cursor = item.sequence
                    data = json.dumps(
                        item.model_dump(mode="json"), separators=(",", ":")
                    )
                    yield f"id: {item.sequence}\nevent: change\ndata: {data}\n\n"
            else:
                yield ": keepalive\n\n"
            await asyncio.sleep(2)

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )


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
