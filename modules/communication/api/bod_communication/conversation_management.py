from typing import Any, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.service import authorize, require
from bod_core.domain.workflows import audit, service
from bod_core.operations.service import execute
from bod_core.people.cards import account_card
from sqlalchemy import and_, case, exists, func, or_, select
from sqlmodel import Session

from .history import visible_messages
from .message_origins import message_origins
from .models import (
    Conversation,
    ConversationMember,
    ConversationRead,
)
from .schemas import (
    ChangeMember,
    ConversationChannel,
    ConversationView,
    NewConversation,
    ReadMessages,
)
from .service import (
    apply_change_member,
    member,
    unread_condition,
)


def create(
    *, payload: NewConversation, actor: AccessContext, session: Session
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            users = set(payload.member_ids) | {fresh.user.id}
            require(
                len(payload.member_ids) == len(set(payload.member_ids)),
                "Člen je zadán vícekrát.",
            )
            require(
                payload.kind != "direct" or len(users) == 2,
                "Přímá konverzace má právě dva členy.",
            )
            for identity in users:
                require(
                    current.repo.one("users", id=identity)["is_active"],
                    "Člen musí mít aktivní účet.",
                )
            if payload.kind == "direct":
                from bod_core.modules import run_hooks

                run_hooks("communication.direct", current.repo, set(users))
                conversations = current.repo.table("conversations")
                memberships = current.repo.table("conversation_members")
                own = memberships.alias("own_member")
                other = memberships.alias("other_member")
                other_id = next(
                    identity for identity in users if identity != fresh.user.id
                )
                existing = (
                    current.repo.db.execute(
                        select(conversations)
                        .join(
                            own,
                            and_(
                                own.c.conversation_id == conversations.c.id,
                                own.c.user_id == fresh.user.id,
                                own.c.removed_at.is_(None),
                            ),
                        )
                        .join(
                            other,
                            and_(
                                other.c.conversation_id == conversations.c.id,
                                other.c.user_id == other_id,
                                other.c.removed_at.is_(None),
                            ),
                        )
                        .where(conversations.c.kind == "direct")
                        .order_by(conversations.c.created_at, conversations.c.id)
                        .limit(1)
                    )
                    .mappings()
                    .first()
                )
                if existing is not None:
                    return ConversationView.model_validate(dict(existing)).model_dump(
                        mode="json"
                    )
            entity = Conversation(
                kind=payload.kind, title=payload.title, created_by=fresh.user.id
            )
            current.repo.add(entity)
            current.repo.flush()
            for identity in users:
                current.repo.add(
                    ConversationMember(conversation_id=entity.id, user_id=identity)
                )
            current.repo.flush()
            audit(current, fresh, "communication.conversation_created", entity)
            return ConversationView.model_validate(entity).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "communication.create", None, apply
        )

    return current.transaction(actor, "communication.use", action)


def conversations(
    *,
    actor: AccessContext,
    session: Session,
    q: str,
    scope: Literal["all", "chats", "channels"],
    unread_only: bool,
    offset: int,
    limit: int,
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def read(fresh: AccessContext) -> object:
        conversations = current.repo.table("conversations")
        members = current.repo.table("conversation_members")
        messages = visible_messages(current.repo, fresh.user.id)
        reads = current.repo.table("conversation_reads")
        query = (
            select(conversations)
            .join(members, members.c.conversation_id == conversations.c.id)
            .where(members.c.user_id == fresh.user.id, members.c.removed_at.is_(None))
        )
        channels = current.repo.table("communication_channels")
        is_channel = exists(
            select(1).where(channels.c.conversation_id == conversations.c.id)
        )
        if scope != "all":
            query = query.where(is_channel if scope == "channels" else ~is_channel)
        unread = unread_condition(current.repo, fresh.user.id, messages)
        if unread_only:
            query = query.where(
                exists(
                    select(1).where(
                        messages.c.conversation_id == conversations.c.id, unread
                    )
                )
            )
        if q.strip():
            candidates = members.alias("candidate_member")
            candidate_users = current.repo.table("users").alias("candidate_user")
            full_name = func.trim(
                func.coalesce(candidate_users.c.first_name, "")
                + " "
                + func.coalesce(candidate_users.c.last_name, "")
            )
            participant_match = exists(
                select(1)
                .select_from(
                    candidates.join(
                        candidate_users, candidate_users.c.id == candidates.c.user_id
                    )
                )
                .where(
                    candidates.c.conversation_id == conversations.c.id,
                    candidates.c.removed_at.is_(None),
                    or_(
                        candidate_users.c.display_name.icontains(
                            q.strip(), autoescape=True
                        ),
                        full_name.icontains(q.strip(), autoescape=True),
                    ),
                )
            )
            query = query.where(
                or_(
                    conversations.c.title.icontains(q.strip(), autoescape=True),
                    participant_match,
                )
            )
        latest_visible_activity = (
            select(messages.c.created_at)
            .where(
                messages.c.conversation_id == conversations.c.id,
                messages.c.deleted_at.is_(None),
            )
            .order_by(messages.c.sequence.desc())
            .limit(1)
            .correlate(conversations)
            .scalar_subquery()
        )
        query = (
            query.order_by(
                func.coalesce(
                    latest_visible_activity, conversations.c.created_at
                ).desc(),
                conversations.c.id.desc(),
            )
            .offset(offset)
            .limit(limit)
        )
        rows = [dict(r) for r in current.repo.db.execute(query).mappings()]
        if not rows:
            return []
        from .teams import channel_view

        channel_rows = (
            current.repo.db.execute(
                select(channels).where(
                    channels.c.conversation_id.in_([r["id"] for r in rows])
                )
            )
            .mappings()
            .all()
        )
        muted = set(
            current.repo.db.execute(
                select(reads.c.conversation_id).where(
                    reads.c.user_id == fresh.user.id,
                    reads.c.muted.is_(True),
                    reads.c.conversation_id.in_([r["id"] for r in rows]),
                )
            ).scalars()
        )
        contexts = {}
        for channel in channel_rows:
            view = channel_view(current.repo, fresh, dict(channel))
            authorize(view["can_read"], "Kanál není dostupný.")
            team = view["team"]
            contexts[channel["conversation_id"]] = ConversationChannel(
                team_avatar_url=team["avatar_url"],
                team_description=team["description"],
                channel_description=view["description"],
                team_id=team["id"],
                team_name=team["name"],
                channel_id=channel["id"],
                channel_name=channel["name"],
                archived=team["archived_at"] is not None,
                can_write=view["can_write"],
                can_manage=view["can_manage"],
                can_moderate=view["can_moderate"],
                can_pin=view["can_pin"],
            )
        counts = current.repo.db.execute(
            select(
                messages.c.conversation_id,
                func.max(messages.c.sequence).label("latest_sequence"),
                func.max(
                    case(
                        (messages.c.deleted_at.is_(None), messages.c.sequence),
                        else_=None,
                    )
                ).label("latest_visible_sequence"),
                func.sum(
                    case(
                        (
                            unread,
                            1,
                        ),
                        else_=0,
                    )
                ).label("unread_count"),
            )
            .outerjoin(
                reads,
                and_(
                    reads.c.conversation_id == messages.c.conversation_id,
                    reads.c.user_id == fresh.user.id,
                ),
            )
            .where(messages.c.conversation_id.in_([r["id"] for r in rows]))
            .group_by(messages.c.conversation_id)
        ).mappings()
        by_id = {r["conversation_id"]: r for r in counts}
        users = current.repo.table("users")
        participant_rows = current.repo.db.execute(
            select(
                members.c.conversation_id,
                users.c.id,
                users.c.display_name,
                users.c.first_name,
                users.c.last_name,
                users.c.is_active,
                users.c.avatar_url,
            )
            .join(users, users.c.id == members.c.user_id)
            .where(
                members.c.conversation_id.in_([r["id"] for r in rows]),
                members.c.removed_at.is_(None),
            )
            .order_by(users.c.id)
        ).mappings()
        participants: dict[UUID, list[dict[str, Any]]] = {}
        for participant in participant_rows:
            participants.setdefault(participant["conversation_id"], []).append(
                {"id": participant["id"], **account_card(participant, fresh.user.id)}
            )
        latest_sequences = [
            item["latest_visible_sequence"]
            for item in by_id.values()
            if item["latest_visible_sequence"] is not None
        ]
        previews: dict[UUID, dict[str, Any]] = {}
        if latest_sequences:
            latest = current.repo.db.execute(
                select(
                    messages.c.id,
                    messages.c.conversation_id,
                    messages.c.sent_by,
                    messages.c.body,
                    messages.c.created_at,
                    messages.c.deleted_at,
                    users.c.display_name,
                    users.c.first_name,
                    users.c.last_name,
                    users.c.is_active,
                )
                .join(users, users.c.id == messages.c.sent_by)
                .where(messages.c.sequence.in_(latest_sequences))
            ).mappings()
            previews = {
                item["conversation_id"]: {
                    "id": item["id"],
                    "sent_by": item["sent_by"],
                    "sender_name": item["display_name"]
                    or " ".join(
                        part for part in (item["first_name"], item["last_name"]) if part
                    )
                    or "@u" + item["sent_by"].hex[:12],
                    "body": item["body"],
                    "created_at": item["created_at"],
                    "deleted_at": item["deleted_at"],
                    "has_attachments": False,
                }
                for item in latest
            }
            if previews:
                origins = message_origins(
                    current.repo, fresh, [row["id"] for row in previews.values()]
                )
                for preview in previews.values():
                    preview.update(origins.get(preview["id"], {}))
                    preview["has_attachments"] = bool(preview.get("attachments"))
        return [
            r
            | {
                "channel": contexts.get(r["id"]),
                "muted": r["id"] in muted,
                "unread_count": by_id[r["id"]]["unread_count"]
                if r["id"] in by_id
                else 0,
                "latest_sequence": by_id[r["id"]]["latest_sequence"]
                if r["id"] in by_id
                else 0,
                "participants": participants.get(r["id"], []),
                "last_message": previews.get(r["id"]),
                "last_activity_at": previews[r["id"]]["created_at"]
                if r["id"] in previews
                else r["created_at"],
                "display_title": r["title"]
                or ", ".join(
                    p["name"]
                    for p in participants.get(r["id"], [])
                    if p["id"] != fresh.user.id
                )
                or None,
            }
            for r in rows
        ]

    return current.transaction(actor, "communication.use", read)


def mark_read(
    *,
    conversation_id: UUID,
    payload: ReadMessages,
    actor: AccessContext,
    session: Session,
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def action(fresh: AccessContext) -> dict[str, Any]:
        member(current.repo, fresh, conversation_id)

        def apply() -> dict[str, Any]:
            messages = visible_messages(current.repo, fresh.user.id)
            maximum = int(
                current.repo.db.scalar(
                    select(func.coalesce(func.max(messages.c.sequence), 0)).where(
                        messages.c.conversation_id == conversation_id
                    )
                )
                or 0
            )
            require(
                payload.through_sequence <= maximum,
                "Zpráva s tímto pořadím v konverzaci není dostupná.",
            )
            old = current.repo.rows(
                "conversation_reads",
                conversation_id=conversation_id,
                user_id=fresh.user.id,
            )
            entity = (
                current.repo.entity(
                    ConversationRead,
                    {"conversation_id": conversation_id, "user_id": fresh.user.id},
                )
                if old
                else ConversationRead(
                    conversation_id=conversation_id, user_id=fresh.user.id
                )
            )
            before_mute = entity.muted
            if payload.muted is not None:
                entity.muted = payload.muted
            previous_sequence = entity.through_sequence
            roots_only = (
                payload.roots_only
                if payload.roots_only is not None
                else bool(
                    current.repo.rows(
                        "communication_channels", conversation_id=conversation_id
                    )
                )
            )
            before_replies = (
                entity.reply_through_sequence
                if entity.reply_through_sequence is not None
                else previous_sequence
            )
            entity.reply_through_sequence = (
                before_replies
                if roots_only
                else max(before_replies, payload.through_sequence)
            )
            entity.through_sequence = max(
                entity.through_sequence, payload.through_sequence
            )
            current.repo.add(entity)
            if (
                entity.through_sequence != previous_sequence
                or before_mute != entity.muted
                or before_replies != entity.reply_through_sequence
            ):
                current.repo.flush()
                current.access.repo.audit(
                    fresh,
                    "communication.read_changed",
                    "conversation_reads",
                    str(conversation_id),
                    before={"through_sequence": previous_sequence},
                    after={
                        "conversation_id": str(conversation_id),
                        "through_sequence": entity.through_sequence,
                    },
                    operation="updated",
                )
            return {"through_sequence": entity.through_sequence}

        return execute(
            current.repo, fresh, payload, "communication.read", conversation_id, apply
        )

    return current.transaction(actor, "communication.use", action)


def change_member(
    *,
    conversation_id: UUID,
    payload: ChangeMember,
    actor: AccessContext,
    session: Session,
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def action(fresh: AccessContext) -> dict[str, Any]:
        conversation = current.repo.one("conversations", id=conversation_id)
        if "communication.manage" not in fresh.permissions:
            member(current.repo, fresh, conversation_id)
        authorize(
            conversation["created_by"] == fresh.user.id
            or "communication.manage" in fresh.permissions,
            "Členy spravuje zakladatel konverzace.",
        )
        require(conversation["kind"] == "group", "Složení přímé konverzace je neměnné.")
        require(
            not current.repo.rows(
                "communication_channels", conversation_id=conversation_id
            ),
            "Členství kanálu vychází z členství v týmu.",
            reason="communication_channel_membership_managed_by_team",
        )

        def apply() -> dict[str, Any]:
            return apply_change_member(current, fresh, conversation_id, payload)

        return execute(
            current.repo,
            fresh,
            payload,
            "communication.membership",
            conversation_id,
            apply,
        )

    return current.transaction(actor, "communication.use", action)


def members(
    *,
    conversation_id: UUID,
    actor: AccessContext,
    session: Session,
    offset: int,
    limit: int,
) -> object:
    from sqlalchemy import select

    current = service(session, "conversations", Conversation, "communication.use")

    def read(fresh: AccessContext) -> object:
        member(current.repo, fresh, conversation_id)
        members = current.repo.table("conversation_members")
        users = current.repo.table("users")
        rows = session.execute(
            select(
                members.c.user_id,
                members.c.joined_at,
                users.c.display_name,
                users.c.first_name,
                users.c.last_name,
                users.c.is_active,
                users.c.avatar_url,
            )
            .join(users, users.c.id == members.c.user_id)
            .where(
                members.c.conversation_id == conversation_id,
                members.c.removed_at.is_(None),
            )
            .order_by(members.c.joined_at, members.c.user_id)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [
            {
                "user_id": r["user_id"],
                "joined_at": r["joined_at"],
                **account_card(r, fresh.user.id),
            }
            for r in rows
        ]

    return current.transaction(actor, "communication.use", read)
