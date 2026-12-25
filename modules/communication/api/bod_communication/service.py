from typing import Any, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import DomainService, authorize, require
from bod_core.domain.workflows import audit, check_revision, record_revision, service
from bod_core.media.models import MediaLink
from bod_core.notifications.service import emit
from bod_core.operations.schemas import RevisionCommand
from bod_core.operations.service import digest, execute, reject
from bod_core.people.cards import account_card
from bod_core.users.models import utcnow
from sqlalchemy import and_, case, func, select

from .attachments import SENSITIVE, AttachmentRequest, FileItem, confirmed_items
from .history import admit, readable, visible, visible_messages
from .message_origins import message_origins
from .models import (
    Conversation,
    ConversationMember,
    Message,
    MessageBookmark,
    MessagePin,
    MessageRevision,
)
from .schemas import (
    ChangeMember,
    ContentPart,
    EditMessage,
    GroupMention,
    HideMessage,
    MessageContentPart,
    MessageMutationRead,
    SendMessage,
    SetMarker,
    plain_message_body,
)


def group_mentions(
    current: DomainService,
    fresh: AccessContext,
    conversation_id: UUID,
    content: list[ContentPart],
) -> set[UUID]:
    from bod_school.directory import DirectoryFilters, roster_ids

    groups = {
        (part.group_id, part.on_date)
        for part in content
        if isinstance(part, GroupMention)
    }
    if not groups:
        return set()
    current.access.require(fresh, "communication.mention_all")
    repo = current.repo
    require(
        repo.one("conversations", id=conversation_id)["kind"] == "group",
        "Zmínění skupiny je dostupné pouze ve skupinové konverzaci.",
        reason="message_mention_all_invalid",
    )
    people: set[UUID] = set()
    for group_id, day in groups:
        people.update(
            roster_ids(
                repo,
                fresh,
                DirectoryFilters.model_validate({"group_id": group_id, "on_date": day}),
            )
            or set()
        )
    users = repo.table("users")
    members = repo.table("conversation_members")
    return set(
        repo.db.scalars(
            select(users.c.id)
            .join(members, members.c.user_id == users.c.id)
            .where(
                users.c.person_id.in_(people),
                users.c.is_active.is_(True),
                members.c.conversation_id == conversation_id,
                members.c.removed_at.is_(None),
                users.c.id != fresh.user.id,
            )
        )
    )


def audience_revision(
    actor: AccessContext,
    conversation_id: UUID,
    groups: list[GroupMention],
    targets: set[UUID],
) -> str:
    return digest(
        [
            actor.user.id,
            conversation_id,
            [part.model_dump() for part in groups],
            sorted(targets),
        ]
    )


def confirmed_group_mentions(
    current: DomainService,
    actor: AccessContext,
    conversation_id: UUID,
    payload: SendMessage | EditMessage,
    *,
    has_items: bool,
) -> set[UUID]:
    groups = [part for part in payload.content if isinstance(part, GroupMention)]
    targets = group_mentions(current, actor, conversation_id, payload.content)
    expected = payload.expected_audience_revision
    if expected is None and not (groups and has_items):
        return targets
    if expected != audience_revision(actor, conversation_id, groups, targets):
        reject("message_audience_stale", "Obnovte náhled zmínek.")
    return targets


def rendered_content(
    repo: DomainRepository,
    conversation_id: UUID,
    viewer: UUID,
    content: list[ContentPart],
    body: str,
    mentions: set[UUID],
) -> str:
    names: dict[UUID, str] = {}
    if mentions:
        users = repo.table("users")
        members = repo.table("conversation_members")
        rows = repo.db.execute(
            select(users)
            .join(members, members.c.user_id == users.c.id)
            .where(
                members.c.conversation_id == conversation_id,
                members.c.removed_at.is_(None),
                users.c.id.in_(mentions),
                users.c.is_active.is_(True),
            )
        ).mappings()
        names = {row["id"]: account_card(row, viewer)["name"] for row in rows}
        authorize(mentions == set(names), "Zmínit lze pouze aktivní členy konverzace.")
    if not content:
        return body
    require(
        {
            part.user_id
            for part in content
            if isinstance(part, MessageContentPart) and part.user_id
        }
        == mentions,
        "Obsah neodpovídá seznamu zmínek.",
        reason="message_content_invalid",
    )
    rendered = "".join(
        "@skupina"
        if isinstance(part, GroupMention)
        else "@" + names[part.user_id].lstrip("@")
        if part.user_id
        else part.text or ""
        for part in content
    )
    require(
        len(rendered) <= 20000,
        "Obsah zprávy je příliš dlouhý.",
        reason="message_content_invalid",
    )
    try:
        return plain_message_body(rendered)
    except ValueError:
        require(
            False, "Obsah zprávy není prostý text.", reason="message_content_invalid"
        )
        raise


def member(
    repo: DomainRepository, actor: AccessContext, conversation_id: UUID
) -> dict[str, Any]:
    row = repo.one(
        "conversation_members", conversation_id=conversation_id, user_id=actor.user.id
    )
    authorize(row["removed_at"] is None, "Členství v konverzaci bylo odebráno.")
    return row


def require_writable_conversation(
    repo: DomainRepository,
    actor: AccessContext,
    conversation_id: UUID,
    *,
    moderation: bool = False,
    pinning: bool = False,
) -> None:
    if repo.one("conversations", id=conversation_id)["kind"] == "direct":
        from bod_core.modules import run_hooks

        run_hooks(
            "communication.direct",
            repo,
            {
                row["user_id"]
                for row in repo.rows(
                    "conversation_members", conversation_id=conversation_id
                )
            },
        )
    channels = repo.rows("communication_channels", conversation_id=conversation_id)
    if channels:
        require(
            channels[0]["archived_at"] is None,
            "Archivovaný kanál je pouze pro čtení.",
            reason="communication_channel_archived",
        )
        team = repo.one("communication_teams", id=channels[0]["team_id"])
        require(
            team["archived_at"] is None,
            "Archivovaný tým je pouze pro čtení.",
            reason="communication_team_archived",
        )
        settings = repo.rows(
            "communication_channel_permissions",
            channel_id=channels[0]["id"],
            user_id=actor.user.id,
        )
        authorize(
            not settings
            or settings[0]["can_write"]
            or (moderation and settings[0]["can_moderate"])
            or (pinning and settings[0]["can_pin"]),
            "Nemáš právo zapisovat do tohoto kanálu.",
        )


def channel_capability(
    repo: DomainRepository,
    actor: AccessContext,
    conversation_id: UUID,
    permission: Literal["can_pin", "can_moderate"],
) -> bool:
    channels = repo.rows("communication_channels", conversation_id=conversation_id)
    if not channels:
        return False
    settings = repo.rows(
        "communication_channel_permissions",
        channel_id=channels[0]["id"],
        user_id=actor.user.id,
    )
    owners = repo.rows(
        "communication_team_members",
        team_id=channels[0]["team_id"],
        user_id=actor.user.id,
    )
    return bool(
        owners
        and owners[0]["role"] == "owner"
        and owners[0]["removed_at"] is None
        or settings
        and settings[0]["can_read"]
        and settings[0][permission]
    )


def unread_condition(repo: DomainRepository, user_id: UUID, messages: Any) -> Any:
    reads = repo.table("conversation_reads")
    threads = repo.table("communication_thread_preferences")
    cursor = (
        select(
            case(
                (messages.c.thread_root_id.is_(None), reads.c.through_sequence),
                else_=func.coalesce(
                    reads.c.reply_through_sequence, reads.c.through_sequence
                ),
            )
        )
        .where(
            reads.c.conversation_id == messages.c.conversation_id,
            reads.c.user_id == user_id,
        )
        .correlate(messages)
        .scalar_subquery()
    )
    thread_cursor = (
        select(threads.c.through_sequence)
        .where(
            threads.c.root_id == messages.c.thread_root_id, threads.c.user_id == user_id
        )
        .correlate(messages)
        .scalar_subquery()
    )
    return and_(
        messages.c.sent_by != user_id,
        messages.c.deleted_at.is_(None),
        messages.c.sequence > func.coalesce(cursor, 0),
        messages.c.sequence > func.coalesce(thread_cursor, 0),
    )


def project_messages(
    repo: DomainRepository,
    fresh: AccessContext,
    conversation_id: UUID,
    rows: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    if not rows:
        return []
    origins = message_origins(repo, fresh, [row["id"] for row in rows])
    table = visible_messages(repo, fresh.user.id)
    reactions_table = repo.table("message_reactions")
    summaries: dict[UUID, list[dict[str, Any]]] = {}
    for reaction in repo.db.execute(
        select(
            reactions_table.c.message_id,
            reactions_table.c.emoji,
            func.count().label("count"),
            func.max(
                case((reactions_table.c.user_id == fresh.user.id, 1), else_=0)
            ).label("mine"),
        )
        .where(reactions_table.c.message_id.in_([row["id"] for row in rows]))
        .group_by(reactions_table.c.message_id, reactions_table.c.emoji)
        .order_by(reactions_table.c.emoji)
    ).mappings():
        summaries.setdefault(reaction["message_id"], []).append(
            {
                "emoji": reaction["emoji"],
                "count": reaction["count"],
                "mine": bool(reaction["mine"]),
            }
        )
    root_ids = {row["thread_root_id"] or row["id"] for row in rows}
    pins_table = repo.table("message_pins")
    bookmarks_table = repo.table("message_bookmarks")
    message_ids = [row["id"] for row in rows]
    pinned_ids = set(
        repo.db.execute(
            select(pins_table.c.message_id).where(
                pins_table.c.message_id.in_(message_ids)
            )
        ).scalars()
    )
    bookmarked_ids = set(
        repo.db.execute(
            select(bookmarks_table.c.message_id).where(
                bookmarks_table.c.message_id.in_(message_ids),
                bookmarks_table.c.user_id == fresh.user.id,
            )
        ).scalars()
    )
    thread_counts: dict[UUID, dict[str, Any]] = {
        item["thread_root_id"]: dict(item)
        for item in repo.db.execute(
            select(
                table.c.thread_root_id,
                func.count().label("count"),
                func.max(table.c.created_at).label("last_activity"),
                func.sum(
                    case(
                        (
                            unread_condition(repo, fresh.user.id, table),
                            1,
                        ),
                        else_=0,
                    )
                ).label("unread"),
            )
            .where(
                table.c.conversation_id == conversation_id,
                table.c.thread_root_id.in_(root_ids),
            )
            .group_by(table.c.thread_root_id)
        ).mappings()
    }
    return [
        row
        | origins.get(row["id"], {})
        | {
            "attachment_ids": [
                i["file_id"]
                for i in origins[row["id"]]["attachments"]
                if i.get("file_id")
            ],
            "reactions": summaries.get(row["id"], []),
            "revision": record_revision(row),
            "pinned": row["id"] in pinned_ids,
            "bookmarked": row["id"] in bookmarked_ids,
            "thread_reply_count": thread_counts.get(
                row["thread_root_id"] or row["id"], {}
            ).get("count", 0),
            "thread_unread_count": thread_counts.get(
                row["thread_root_id"] or row["id"], {}
            ).get("unread", 0),
            "thread_last_activity": thread_counts.get(
                row["thread_root_id"] or row["id"], {}
            ).get("last_activity"),
        }
        for row in rows
    ]


def change_marker(
    message_id: UUID,
    payload: SetMarker,
    actor: AccessContext,
    session: Any,
    *,
    pin: bool,
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")
    marker = "pin" if pin else "bookmark"

    def action(fresh: AccessContext) -> dict[str, Any]:
        message = readable(current.repo, fresh.user.id, message_id)
        member(current.repo, fresh, message["conversation_id"])
        if pin:
            require_writable_conversation(
                current.repo, fresh, message["conversation_id"], pinning=True
            )
            conversation = current.repo.one(
                "conversations", id=message["conversation_id"]
            )
            authorize(
                (
                    conversation["created_by"] == fresh.user.id
                    and not current.repo.rows(
                        "communication_channels", conversation_id=conversation["id"]
                    )
                )
                or channel_capability(
                    current.repo, fresh, message["conversation_id"], "can_pin"
                )
                or "communication.manage" in fresh.permissions,
                "Nemáš právo připínat zprávy.",
            )

        def apply() -> dict[str, bool]:
            require(
                not payload.active or message["deleted_at"] is None,
                "Odstraněnou zprávu nelze označit.",
                reason="message_deleted",
            )
            table = "message_pins" if pin else "message_bookmarks"
            key = (
                {"message_id": message_id}
                if pin
                else {"message_id": message_id, "user_id": fresh.user.id}
            )
            rows = current.repo.rows(table, **key)
            if payload.active and not rows:
                entity = (
                    MessagePin(message_id=message_id, pinned_by=fresh.user.id)
                    if pin
                    else MessageBookmark(message_id=message_id, user_id=fresh.user.id)
                )
                current.repo.add(entity)
                current.repo.flush()
            elif not payload.active and rows:
                model = MessagePin if pin else MessageBookmark
                current.repo.remove(current.repo.entity(model, key))
                current.repo.flush()
            if bool(rows) != payload.active:
                current.access.repo.audit(
                    fresh,
                    "communication.message_" + marker,
                    "messages",
                    str(message_id),
                    after={"active": payload.active},
                    operation="updated",
                )
            return {"active": payload.active}

        return execute(
            current.repo, fresh, payload, "communication." + marker, message_id, apply
        )

    return current.transaction(actor, "communication.use", action)


def mutate_message(
    message_id: UUID,
    payload: RevisionCommand,
    actor: AccessContext,
    session: Any,
    *,
    body: str | None,
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")
    action_name = "edit" if body is not None else "delete"

    def action(fresh: AccessContext) -> dict[str, Any]:
        existing = readable(current.repo, fresh.user.id, message_id)
        member(current.repo, fresh, existing["conversation_id"])
        cid = existing["conversation_id"]
        hide = isinstance(payload, HideMessage)
        require_writable_conversation(current.repo, fresh, cid, moderation=hide)
        if hide:
            authorize(
                channel_capability(current.repo, fresh, cid, "can_moderate")
                or "communication.manage" in fresh.permissions,
                "Ke skrytí zprávy je potřeba oprávnění moderovat.",
            )
        else:
            authorize(
                existing["sent_by"] == fresh.user.id, "Upravit lze vlastní zprávu."
            )

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(Message, {"id": message_id})
            old = entity.model_dump()
            check_revision(payload, old)
            require(
                entity.deleted_at is None,
                "Zpráva už byla odstraněna.",
                reason="message_deleted",
            )
            rendered = body or ""
            mentions: set[UUID] = set()
            if isinstance(payload, EditMessage):
                mentions = {
                    part.user_id
                    for part in payload.content
                    if isinstance(part, MessageContentPart) and part.user_id
                }
                rendered = rendered_content(
                    current.repo,
                    entity.conversation_id,
                    fresh.user.id,
                    payload.content,
                    payload.body,
                    mentions,
                )
                linked = {
                    link["file_id"]
                    for link in current.repo.rows(
                        "media_links", source_type="messages", source_id=message_id
                    )
                }
                if payload.attachments is not None:
                    require(
                        not current.repo.rows(
                            "communication_system_posts", message_id=message_id
                        ),
                        "Přílohy systémové zprávy nelze měnit.",
                        reason="system_post_attachments",
                    )
                    legacy = current.repo.rows(
                        "communication_references", message_id=message_id
                    )
                    updated = confirmed_items(
                        current,
                        fresh,
                        entity.conversation_id,
                        message_id,
                        AttachmentRequest(
                            attachments=payload.attachments,
                            reply_to_id=entity.reply_to_id,
                            message_id=message_id,
                        ),
                        payload.expected_preview_revision,
                    )
                    selected = {
                        item.file_id
                        for item in payload.attachments
                        if isinstance(item, FileItem)
                    }
                    required = {
                        (r["source_type"], str(r["source_id"]))
                        for r in entity.attachment_items or legacy
                        if r.get("source_type") in SENSITIVE
                    }
                    require(
                        not (linked & selected)
                        or required
                        <= {
                            (r.get("source_type"), r.get("source_id")) for r in updated
                        },
                        "Chráněnou přílohu nelze oddělit od zdroje.",
                        reason="message_attachment_protected",
                    )
                    if legacy:
                        current.repo.remove_rows(
                            "communication_references", message_id=message_id
                        )
                    for file_id in linked - selected:
                        current.repo.remove_rows(
                            "media_links",
                            source_type="messages",
                            source_id=message_id,
                            file_id=file_id,
                        )
                    for file_id in selected - linked:
                        current.repo.add(
                            MediaLink(
                                file_id=file_id,
                                source_type="messages",
                                source_id=message_id,
                                created_by=fresh.user.id,
                            )
                        )
                    has_items = bool(updated)
                else:
                    has_items = bool(
                        entity.attachment_items
                        or linked
                        or current.repo.rows(
                            "communication_references", message_id=message_id
                        )
                    )
                mentions.update(
                    confirmed_group_mentions(
                        current, fresh, cid, payload, has_items=has_items
                    )
                )
                require(
                    bool(rendered.strip()) or has_items,
                    "Zpráva musí obsahovat text nebo přílohu.",
                    reason="message_content_missing",
                )
            current.repo.add(
                MessageRevision(
                    message_id=message_id,
                    changed_by=fresh.user.id,
                    action=action_name,
                    data=entity.model_dump(mode="json")
                    | (
                        {"moderation_reason": payload.reason}
                        if isinstance(payload, HideMessage)
                        else {}
                    ),
                )
            )
            if isinstance(payload, EditMessage) and payload.attachments is not None:
                entity.attachment_items = updated
            added = (
                mentions
                - {UUID(identity) for identity in entity.mention_user_ids}
                - {fresh.user.id}
            )
            entity.mention_user_ids = sorted(map(str, mentions))
            entity.body = rendered
            entity.content = (
                [part.model_dump(mode="json") for part in payload.content]
                if body is not None and isinstance(payload, EditMessage)
                else []
            )
            entity.updated_at = utcnow()
            if body is None:
                entity.deleted_at = entity.updated_at
            current.repo.add(entity)
            current.repo.flush()
            if added and not entity.mention_all:
                emit(
                    current.repo,
                    key=f"communication:mention:{entity.id}:{payload.command_id}",
                    event_type="communication.mentioned",
                    source_type="messages",
                    source_id=str(entity.id),
                    parameters={
                        "message_id": str(entity.id),
                        "conversation_id": str(entity.conversation_id),
                    },
                    recipients=added,
                )
            current.access.repo.audit(
                fresh,
                "communication.message_"
                + ("edited" if body is not None else "deleted"),
                "messages",
                str(entity.id),
                before={"revision": record_revision(old)},
                after={"revision": record_revision(entity.model_dump())},
                operation="updated",
            )
            return {"id": str(entity.id)}

        execute(
            current.repo,
            fresh,
            payload,
            "communication.message_hide"
            if hide
            else "communication.message_" + action_name,
            message_id,
            apply,
        )
        row = readable(current.repo, fresh.user.id, message_id)
        return MessageMutationRead.model_validate(
            row
            | {"revision": record_revision(row)}
            | message_origins(current.repo, fresh, [message_id])[message_id]
        ).model_dump(mode="json")

    return current.transaction(actor, "communication.use", action)


def apply_change_member(
    current: DomainService,
    fresh: AccessContext,
    conversation_id: UUID,
    payload: ChangeMember,
) -> dict[str, Any]:
    if payload.active:
        active_ids = {
            row["user_id"]
            for row in current.repo.rows(
                "conversation_members", conversation_id=conversation_id
            )
            if row["removed_at"] is None
        }
        require(
            payload.user_id in active_ids or len(active_ids) < 501,
            "Skupina překračuje limit členů.",
            reason="communication_member_limit",
            context={"limit": 501},
        )
    require(
        not payload.active
        or current.repo.one("users", id=payload.user_id)["is_active"],
        "Účet není aktivní.",
    )
    old = current.repo.rows(
        "conversation_members",
        conversation_id=conversation_id,
        user_id=payload.user_id,
    )
    entity = (
        current.repo.entity(
            ConversationMember,
            {"conversation_id": conversation_id, "user_id": payload.user_id},
        )
        if old
        else ConversationMember(
            conversation_id=conversation_id, user_id=payload.user_id
        )
    )
    before = entity.model_dump(mode="json") if old else None
    if payload.active and (not old or entity.removed_at is not None):
        entity.joined_at = utcnow()
        admit(
            current.repo,
            entity,
            payload.history_access
            or ("since_join" if entity.hidden_through else "all"),
        )
    entity.removed_at = None if payload.active else utcnow()
    current.repo.add(entity)
    current.repo.flush()
    audit(current, fresh, "communication.membership_changed", entity, before)
    return {"active": payload.active}


def media_authorize(
    repo: DomainRepository,
    actor: AccessContext,
    source_type: str,
    source_id: UUID,
    write: bool,
) -> bool | None:
    if source_type != "messages":
        return None
    if "communication.use" not in actor.permissions:
        return False
    rows = repo.rows("messages", id=source_id)
    if not rows:
        return False
    message = rows[0]
    if not visible(repo, actor.user.id, source_id):
        return False
    items = message["attachment_items"] or repo.rows(
        "communication_references", message_id=source_id
    )
    if items:
        if write:
            return False
        from bod_core.media.service import permitted

        current = service(repo.db, "conversations", Conversation, "communication.use")
        for item in items:
            if item.get("source_type") in SENSITIVE and not permitted(
                current, actor, item["source_type"], UUID(str(item["source_id"])), False
            ):
                return False
    if write:
        channels = repo.rows(
            "communication_channels", conversation_id=message["conversation_id"]
        )
        if (
            channels
            and repo.one("communication_teams", id=channels[0]["team_id"])[
                "archived_at"
            ]
            is not None
        ):
            return False
        if channels:
            if channels[0]["archived_at"] is not None:
                return False
            permissions = repo.rows(
                "communication_channel_permissions",
                channel_id=channels[0]["id"],
                user_id=actor.user.id,
            )
            if permissions and not permissions[0]["can_write"]:
                return False
    if message["deleted_at"] is not None and (
        write or message["sent_by"] != actor.user.id
    ):
        return False
    members = repo.rows(
        "conversation_members",
        conversation_id=message["conversation_id"],
        user_id=actor.user.id,
    )
    return bool(
        members
        and members[0]["removed_at"] is None
        and (not write or message["sent_by"] == actor.user.id)
    )
