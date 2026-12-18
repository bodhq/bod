from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.service import authorize, require
from bod_core.domain.workflows import service
from bod_core.operations.service import execute
from sqlalchemy import and_, select
from sqlmodel import Session

from .history import readable, visible_messages
from .message_origins import message_origins
from .models import (
    Conversation,
    MessageReaction,
)
from .schemas import (
    SetReaction,
)
from .service import (
    member,
    require_writable_conversation,
)


def saved_messages(
    *, actor: AccessContext, session: Session, offset: int, limit: int
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def read(fresh: AccessContext) -> list[dict[str, Any]]:
        bookmarks = current.repo.table("message_bookmarks")
        table = visible_messages(current.repo, fresh.user.id)
        memberships = current.repo.table("conversation_members")
        query = (
            select(
                table.c.id,
                table.c.conversation_id,
                table.c.sequence,
                table.c.body,
                table.c.deleted_at,
                bookmarks.c.created_at.label("saved_at"),
            )
            .join(bookmarks, bookmarks.c.message_id == table.c.id)
            .join(
                memberships,
                and_(
                    memberships.c.conversation_id == table.c.conversation_id,
                    memberships.c.user_id == fresh.user.id,
                    memberships.c.removed_at.is_(None),
                ),
            )
            .where(bookmarks.c.user_id == fresh.user.id)
            .order_by(bookmarks.c.created_at.desc(), table.c.id.desc())
            .offset(offset)
            .limit(limit)
        )
        rows = [dict(row) for row in current.repo.db.execute(query).mappings()]
        origins = message_origins(current.repo, fresh, [row["id"] for row in rows])
        return [row | origins.get(row["id"], {}) for row in rows]

    return current.transaction(actor, "communication.use", read)


def message_history(
    *, message_id: UUID, actor: AccessContext, session: Session, offset: int, limit: int
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def read(fresh: AccessContext) -> list[dict[str, Any]]:
        message = readable(current.repo, fresh.user.id, message_id)
        member(current.repo, fresh, message["conversation_id"])
        authorize(
            message["sent_by"] == fresh.user.id, "Historie patří autorovi zprávy."
        )
        rows = sorted(
            current.repo.rows("message_revisions", message_id=message_id),
            key=lambda row: (row["created_at"], str(row["id"])),
            reverse=True,
        )[offset : offset + limit]
        return [row | {"previous_body": row["data"]["body"]} for row in rows]

    return current.transaction(actor, "communication.use", read)


def set_reaction(
    *, message_id: UUID, payload: SetReaction, actor: AccessContext, session: Session
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def action(fresh: AccessContext) -> dict[str, Any]:
        message = readable(current.repo, fresh.user.id, message_id)
        member(current.repo, fresh, message["conversation_id"])
        require_writable_conversation(current.repo, fresh, message["conversation_id"])

        def apply() -> dict[str, bool]:
            require(
                not payload.active or message["deleted_at"] is None,
                "Na odstraněnou zprávu nelze reagovat.",
                reason="message_deleted",
            )
            require(
                payload.emoji.strip() == payload.emoji
                and not any(char in payload.emoji for char in "<>\r\n\t"),
                "Neplatná reakce.",
                reason="message_reaction_invalid",
            )
            key = {
                "message_id": message_id,
                "user_id": fresh.user.id,
                "emoji": payload.emoji,
            }
            rows = current.repo.rows("message_reactions", **key)
            if payload.active and not rows:
                current.repo.add(MessageReaction.model_validate(key))
                current.repo.flush()
                current.access.repo.audit(
                    fresh,
                    "communication.reaction_added",
                    "messages",
                    str(message_id),
                    after={"emoji": payload.emoji},
                    operation="updated",
                )
            elif not payload.active and rows:
                current.repo.remove(current.repo.entity(MessageReaction, key))
                current.repo.flush()
                current.access.repo.audit(
                    fresh,
                    "communication.reaction_removed",
                    "messages",
                    str(message_id),
                    before={"emoji": payload.emoji},
                    operation="updated",
                )
            return {"active": payload.active}

        return execute(
            current.repo, fresh, payload, "communication.reaction", message_id, apply
        )

    return current.transaction(actor, "communication.use", action)
