from typing import Any
from uuid import UUID

from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import authorize, require
from sqlalchemy import func, or_, select

from .models import ConversationMember


def admit(repo: DomainRepository, row: ConversationMember, access: str | None) -> None:
    if access == "all":
        row.hidden_through = 0
    else:
        messages = repo.table("messages")
        row.hidden_through = max(
            row.hidden_through or 0,
            repo.db.scalar(
                select(func.max(messages.c.sequence)).where(
                    messages.c.conversation_id == row.conversation_id
                )
            )
            or 0,
        )


def visible_messages(repo: DomainRepository, user_id: UUID) -> Any:
    messages = repo.table("messages")
    members = repo.table("conversation_members").alias()
    root = messages.alias()
    quote = messages.alias()
    quote_root = messages.alias()
    # odpoved na starsi vlakno nesmi prozradit ani puvodni kontext
    return (
        select(messages)
        .join(members, members.c.conversation_id == messages.c.conversation_id)
        .outerjoin(root, root.c.id == messages.c.thread_root_id)
        .outerjoin(quote, quote.c.id == messages.c.reply_to_id)
        .outerjoin(quote_root, quote_root.c.id == quote.c.thread_root_id)
        .where(
            members.c.user_id == user_id,
            members.c.removed_at.is_(None),
            messages.c.sequence > members.c.hidden_through,
            or_(
                messages.c.reply_to_id.is_(None),
                (quote.c.conversation_id == messages.c.conversation_id)
                & (quote.c.sequence > members.c.hidden_through),
            ),
            or_(
                quote.c.thread_root_id.is_(None),
                quote_root.c.sequence > members.c.hidden_through,
            ),
            or_(
                messages.c.thread_root_id.is_(None),
                root.c.sequence > members.c.hidden_through,
            ),
        )
        .subquery()
    )


def visible(repo: DomainRepository, user_id: UUID, identity: UUID) -> bool:
    table = visible_messages(repo, user_id)
    return repo.db.scalar(select(table.c.id).where(table.c.id == identity)) is not None


def readable(repo: DomainRepository, user_id: UUID, identity: UUID) -> dict[str, Any]:
    table = visible_messages(repo, user_id)
    row = (
        repo.db.execute(select(table).where(table.c.id == identity)).mappings().first()
    )
    authorize(row is not None, "Zpráva není dostupná.")
    return dict(row or {})


def destination_root(
    repo: DomainRepository,
    user_id: UUID,
    conversation_id: UUID,
    destination: str | None,
    thread_root_id: UUID | None,
    reply_to_id: UUID | None,
) -> UUID | None:
    require(
        (destination == "thread") == (thread_root_id is not None),
        "Zkontrolujte cíl zprávy.",
        reason="message_destination_invalid",
    )
    if reply_to_id is not None:
        quote = readable(repo, user_id, reply_to_id)
        require(
            quote["conversation_id"] == conversation_id,
            "Citace patří do jiné konverzace.",
            reason="message_reply_conversation_mismatch",
        )
        require(
            quote["deleted_at"] is None,
            "Citace není dostupná.",
            reason="message_quote_unavailable",
        )
        if destination is None:
            thread_root_id = quote["thread_root_id"] or quote["id"]
    if thread_root_id is not None:
        root = readable(repo, user_id, thread_root_id)
        require(
            root["conversation_id"] == conversation_id
            and root["thread_root_id"] is None
            and root["deleted_at"] is None,
            "Vlákno není dostupné.",
            reason="message_thread_unavailable",
        )
    return thread_root_id
