from datetime import datetime
from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.service import authorize, require
from bod_core.domain.workflows import service
from sqlalchemy import and_, exists, or_, select
from sqlmodel import Session

from .history import readable, visible_messages
from .message_origins import hidden_preview, message_origins
from .models import Conversation
from .schemas import (
    MessageContextRead,
    MessageSearchResult,
    MessageView,
)
from .service import (
    member,
    project_messages,
)


def search_messages(
    *,
    actor: AccessContext,
    session: Session,
    q: str,
    author_id: UUID | None,
    conversation_id: UUID | None,
    date_from: datetime | None,
    date_to: datetime | None,
    has_attachments: bool | None,
    offset: int,
    limit: int,
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def read(fresh: AccessContext) -> list[MessageSearchResult]:
        require(
            (date_from is None or date_from.tzinfo is not None)
            and (date_to is None or date_to.tzinfo is not None)
            and (date_from is None or date_to is None or date_from < date_to),
            "Neplatné období hledání.",
            reason="message_search_interval_invalid",
        )
        messages = visible_messages(current.repo, fresh.user.id)
        members = current.repo.table("conversation_members")
        users = current.repo.table("users")
        links = current.repo.table("media_links")
        references = current.repo.table("communication_references")
        attached = or_(
            messages.c.attachment_items != [],
            exists(select(1).where(references.c.message_id == messages.c.id)),
            exists(
                select(1).where(
                    links.c.source_type == "messages",
                    links.c.source_id == messages.c.id,
                )
            ),
        )
        query = (
            select(
                messages.c.id,
                messages.c.conversation_id,
                messages.c.sequence,
                messages.c.body,
                messages.c.sent_by,
                messages.c.created_at,
                users.c.display_name,
                users.c.first_name,
                users.c.last_name,
                users.c.is_active,
                attached.label("has_attachments"),
            )
            .join(
                members,
                and_(
                    members.c.conversation_id == messages.c.conversation_id,
                    members.c.user_id == fresh.user.id,
                    members.c.removed_at.is_(None),
                ),
            )
            .join(users, users.c.id == messages.c.sent_by)
            .where(messages.c.deleted_at.is_(None))
        )
        if q.strip():
            query = query.where(messages.c.body.icontains(q.strip(), autoescape=True))
        if author_id is not None:
            query = query.where(messages.c.sent_by == author_id)
        if conversation_id is not None:
            query = query.where(messages.c.conversation_id == conversation_id)
        if date_from is not None:
            query = query.where(messages.c.created_at >= date_from)
        if date_to is not None:
            query = query.where(messages.c.created_at < date_to)
        if has_attachments is not None:
            query = query.where(attached if has_attachments else ~attached)
        rows = list(
            current.repo.db.execute(
                query.order_by(messages.c.sequence.desc()).offset(offset).limit(limit)
            ).mappings()
        )
        origins = message_origins(current.repo, fresh, [row["id"] for row in rows])
        return [
            MessageSearchResult.model_validate(
                dict(row)
                | origins.get(row["id"], {})
                | {
                    "sender_name": row["display_name"]
                    or " ".join(
                        part for part in (row["first_name"], row["last_name"]) if part
                    )
                    or "@u" + row["sent_by"].hex[:12]
                }
            )
            for row in rows
            if not hidden_preview(origins[row["id"]])
        ]

    return current.transaction(actor, "communication.use", read)


def messages(
    *,
    conversation_id: UUID,
    actor: AccessContext,
    session: Session,
    before_sequence: int | None,
    after_sequence: int | None,
    thread_message_id: UUID | None,
    roots_only: bool,
    pinned_only: bool,
    limit: int,
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def read(fresh: AccessContext) -> object:
        member(current.repo, fresh, conversation_id)
        require(
            before_sequence is None or after_sequence is None,
            "Použij pouze jeden směr stránkování.",
            reason="message_cursor_conflict",
        )
        table = visible_messages(current.repo, fresh.user.id)
        query = select(table).where(table.c.conversation_id == conversation_id)
        if roots_only:
            require(
                thread_message_id is None,
                "Vyberte vlákno nebo hlavní příspěvky.",
                reason="message_thread_filter_conflict",
            )
            query = query.where(table.c.thread_root_id.is_(None))
        if thread_message_id is not None:
            target = readable(current.repo, fresh.user.id, thread_message_id)
            authorize(
                target["conversation_id"] == conversation_id,
                "Zpráva patří do jiné konverzace.",
            )
            root_id = target["thread_root_id"] or target["id"]
            query = query.where(
                (table.c.id == root_id) | (table.c.thread_root_id == root_id)
            )
        if pinned_only:
            pins = current.repo.table("message_pins")
            query = query.where(
                exists(select(1).where(pins.c.message_id == table.c.id))
            )
        if before_sequence is not None:
            query = query.where(table.c.sequence < before_sequence)
        if after_sequence is not None:
            query = query.where(table.c.sequence > after_sequence)
        rows = [
            dict(row)
            for row in current.repo.db.execute(
                query.order_by(
                    table.c.sequence.asc()
                    if after_sequence is not None
                    else table.c.sequence.desc()
                ).limit(limit)
            ).mappings()
        ]
        return project_messages(current.repo, fresh, conversation_id, rows)

    return current.transaction(actor, "communication.use", read)


def message_detail(
    *, message_id: UUID, actor: AccessContext, session: Session
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def read(fresh: AccessContext) -> dict[str, Any]:
        row = readable(current.repo, fresh.user.id, message_id)
        member(current.repo, fresh, row["conversation_id"])
        return project_messages(current.repo, fresh, row["conversation_id"], [row])[0]

    return current.transaction(actor, "communication.use", read)


def message_context(
    *, message_id: UUID, actor: AccessContext, session: Session, before: int, after: int
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def read(fresh: AccessContext) -> MessageContextRead:
        target = readable(current.repo, fresh.user.id, message_id)
        conversation_id = target["conversation_id"]
        member(current.repo, fresh, conversation_id)
        table = visible_messages(current.repo, fresh.user.id)
        previous = [
            dict(row)
            for row in current.repo.db.execute(
                select(table)
                .where(
                    table.c.conversation_id == conversation_id,
                    table.c.sequence < target["sequence"],
                )
                .order_by(table.c.sequence.desc())
                .limit(before + 1)
            ).mappings()
        ]
        following = [
            dict(row)
            for row in current.repo.db.execute(
                select(table)
                .where(
                    table.c.conversation_id == conversation_id,
                    table.c.sequence > target["sequence"],
                )
                .order_by(table.c.sequence.asc())
                .limit(after + 1)
            ).mappings()
        ]
        rows = [*reversed(previous[:before]), target, *following[:after]]
        return MessageContextRead(
            message_id=message_id,
            conversation_id=conversation_id,
            messages=[
                MessageView.model_validate(row)
                for row in project_messages(current.repo, fresh, conversation_id, rows)
            ],
            has_more_before=len(previous) > before,
            has_more_after=len(following) > after,
        )

    return current.transaction(actor, "communication.use", read)
