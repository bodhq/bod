from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.schemas import DomainRead
from bod_core.domain.service import require
from bod_core.domain.workflows import record_revision, service
from bod_core.operations.schemas import IdempotentCommand
from bod_core.operations.service import execute, reject
from pydantic import Field
from sqlmodel import Session

from .history import readable
from .models import CommunicationChange, Conversation, ThreadPreference
from .service import member


class ThreadSettings(DomainRead):
    root_id: UUID
    through_sequence: int
    following: bool
    muted: bool
    revision: str


class ThreadUpdate(IdempotentCommand):
    through_sequence: int | None = Field(default=None, ge=0, strict=True)
    following: bool | None = None
    muted: bool | None = None
    expected_revision: str = Field(pattern=r"^[0-9a-f]{64}$")


def settings(
    root_id: UUID,
    actor: AccessContext,
    session: Session,
    payload: ThreadUpdate | None,
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")
    repo = current.repo

    def action(fresh: AccessContext) -> dict[str, Any]:
        root = readable(repo, fresh.user.id, root_id)
        cid = root["conversation_id"]
        member(repo, fresh, cid)
        require(
            root["thread_root_id"] is None,
            "Vyberte hlavní příspěvek.",
            reason="message_thread_root_required",
        )
        key = {"root_id": root_id, "user_id": fresh.user.id}
        entity = repo.db.get(ThreadPreference, key) or ThreadPreference(
            root_id=root_id, user_id=fresh.user.id
        )

        def view() -> dict[str, Any]:
            return ThreadSettings.model_validate(
                entity.model_dump() | {"revision": record_revision(entity.model_dump())}
            ).model_dump(mode="json")

        if payload is None:
            return view()

        def apply() -> dict[str, Any]:
            if payload.expected_revision != record_revision(entity.model_dump()):
                reject("stale_revision", "Obnovte stav vlákna.")
            if payload.through_sequence:
                rows = repo.rows(
                    "messages", conversation_id=cid, sequence=payload.through_sequence
                )
                require(
                    bool(rows)
                    and (rows[0]["thread_root_id"] or rows[0]["id"]) == root_id,
                    "Zpráva nepatří do vlákna.",
                    reason="message_thread_sequence_invalid",
                )
                entity.through_sequence = max(
                    entity.through_sequence, payload.through_sequence
                )
            if payload.following is not None:
                entity.following = payload.following
            if payload.muted is not None:
                entity.muted = payload.muted
            repo.add(entity)
            repo.add(
                CommunicationChange(
                    conversation_id=cid,
                    message_id=root_id,
                    event_type="read_changed",
                    actor_id=fresh.user.id,
                    private_to=fresh.user.id,
                )
            )
            repo.flush()
            return view()

        return execute(repo, fresh, payload, "communication.thread", root_id, apply)

    return current.transaction(actor, "communication.use", action)


class PersonalThread(DomainRead):
    root_id: UUID
    conversation_id: UUID
    channel_name: str | None
    last_sequence: int
    last_activity: datetime
    unread_count: int
    following: bool
    muted: bool


class ThreadPage(DomainRead):
    items: list[PersonalThread]
    next_cursor: int | None


def personal_threads(
    actor: AccessContext,
    session: Session,
    scope: Literal["all", "following", "unread"],
    before: int | None,
    limit: int,
) -> object:
    from sqlalchemy import and_, case, func, or_, select

    from .history import visible_messages
    from .service import unread_condition

    current = service(session, "conversations", Conversation, "communication.use")
    repo = current.repo

    def read(fresh: AccessContext) -> ThreadPage:
        uid = fresh.user.id
        messages = visible_messages(repo, uid)
        roots = messages.alias()
        prefs = repo.table("communication_thread_preferences")
        channels = repo.table("communication_channels")
        root = func.coalesce(messages.c.thread_root_id, messages.c.id)
        activity = (
            select(
                root.label("root_id"),
                func.max(messages.c.sequence).label("last_sequence"),
                func.sum(
                    case(
                        (
                            and_(
                                messages.c.thread_root_id.is_not(None),
                                unread_condition(repo, uid, messages),
                            ),
                            1,
                        ),
                        else_=0,
                    )
                ).label("unread_count"),
            )
            .where(messages.c.deleted_at.is_(None))
            .group_by(root)
            .subquery()
        )
        last = repo.table("messages")
        query = (
            select(
                activity,
                roots.c.conversation_id,
                channels.c.name.label("channel_name"),
                last.c.created_at.label("last_activity"),
                func.coalesce(prefs.c.following, False).label("following"),
                func.coalesce(prefs.c.muted, False).label("muted"),
            )
            .select_from(
                activity.join(roots, roots.c.id == activity.c.root_id)
                .join(last, last.c.sequence == activity.c.last_sequence)
                .outerjoin(
                    prefs, and_(prefs.c.root_id == roots.c.id, prefs.c.user_id == uid)
                )
                .outerjoin(
                    channels, channels.c.conversation_id == roots.c.conversation_id
                )
            )
            .where(roots.c.deleted_at.is_(None))
        )
        followed = prefs.c.following.is_(True)
        unread = activity.c.unread_count > 0
        query = query.where(
            {"all": or_(followed, unread), "following": followed, "unread": unread}[
                scope
            ]
        )
        if before is not None:
            query = query.where(activity.c.last_sequence < before)
        rows = (
            repo.db.execute(
                query.order_by(activity.c.last_sequence.desc()).limit(limit + 1)
            )
            .mappings()
            .all()
        )
        items = [PersonalThread.model_validate(row) for row in rows[:limit]]
        return ThreadPage(
            items=items,
            next_cursor=items[-1].last_sequence if len(rows) > limit else None,
        )

    return current.transaction(actor, "communication.use", read)
