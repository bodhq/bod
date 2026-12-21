from typing import Any
from uuid import UUID, uuid4

from bod_core.access.service import AccessContext
from bod_core.domain.service import authorize, instant, require
from bod_core.domain.workflows import record_revision, service
from bod_core.media.models import MediaLink
from bod_core.media.service import upload_permission
from bod_core.operations.service import digest, execute, reject
from bod_core.users.models import utcnow
from sqlmodel import Session

from .attachments import (
    AttachmentRequest,
    FileItem,
    check_attachments,
    confirmed_items,
    project_items,
)
from .history import destination_root, readable
from .models import (
    Conversation,
    Message,
)
from .notifications import message_notifications
from .schemas import (
    GroupMention,
    MessageView,
    SendMessage,
)
from .service import (
    group_mentions,
    member,
    rendered_content,
    require_writable_conversation,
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


def preview_group_mentions(
    *,
    conversation_id: UUID,
    payload: list[GroupMention],
    actor: AccessContext,
    session: Session,
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def action(fresh: AccessContext) -> dict[str, int | str]:
        member(current.repo, fresh, conversation_id)
        require_writable_conversation(current.repo, fresh, conversation_id)
        require(
            0 < len(payload) <= 100,
            "Vyberte skupiny.",
            reason="message_content_invalid",
        )
        targets = group_mentions(current, fresh, conversation_id, [*payload])
        return {
            "addressable": len(targets),
            "audience_revision": audience_revision(
                fresh, conversation_id, payload, targets
            ),
        }

    return current.transaction(actor, "communication.use", action)


def preview_attachments(
    *,
    conversation_id: UUID,
    payload: AttachmentRequest,
    actor: AccessContext,
    session: Session,
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")
    return current.transaction(
        actor,
        "communication.use",
        lambda fresh: check_attachments(current, fresh, conversation_id, payload),
    )


def send(
    *,
    conversation_id: UUID,
    payload: SendMessage,
    actor: AccessContext,
    session: Session,
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def action(fresh: AccessContext) -> dict[str, Any]:
        member(current.repo, fresh, conversation_id)
        require_writable_conversation(current.repo, fresh, conversation_id)

        def apply() -> dict[str, Any]:
            message_id = uuid4()
            files = payload.file_ids
            items = []
            if payload.attachments is not None:
                require(
                    "file_ids" not in payload.model_fields_set,
                    "Zadejte pouze jeden seznam příloh.",
                    reason="message_attachment_format_conflict",
                )
                items = confirmed_items(
                    current,
                    fresh,
                    conversation_id,
                    message_id,
                    AttachmentRequest(
                        attachments=payload.attachments,
                        reply_to_id=payload.reply_to_id,
                        destination=payload.destination,
                        thread_root_id=payload.thread_root_id,
                    ),
                    payload.expected_preview_revision,
                )
                files = [
                    item.file_id
                    for item in payload.attachments
                    if isinstance(item, FileItem)
                ]
            rendered = rendered_content(
                current.repo,
                conversation_id,
                fresh.user.id,
                payload.content,
                payload.body,
                set(payload.mention_user_ids),
            )
            require(
                bool(rendered.strip()) or bool(files) or bool(items),
                "Zpráva musí obsahovat text nebo přílohu.",
                reason="message_content_missing",
            )
            require(
                len(set(files)) == len(files),
                "Příloha je uvedena vícekrát.",
                reason="message_attachment_duplicate",
            )
            require(
                len(set(payload.mention_user_ids)) == len(payload.mention_user_ids),
                "Uživatel je zmíněn vícekrát.",
                reason="message_mention_duplicate",
            )
            active_members: set[UUID] = set()
            if payload.mention_all:
                active_members = {
                    row["user_id"]
                    for row in current.repo.rows(
                        "conversation_members", conversation_id=conversation_id
                    )
                    if row["removed_at"] is None
                }
                current.access.require(fresh, "communication.mention_all")
                require(
                    current.repo.one("conversations", id=conversation_id)["kind"]
                    == "group",
                    "Zmínění všech je dostupné pouze ve skupinové konverzaci.",
                    reason="message_mention_all_invalid",
                )
            if files:
                current.access.require(fresh, upload_permission(fresh))
                for identity in files:
                    file = current.repo.one("media_files", id=identity)
                    authorize(
                        file["uploaded_by"] == fresh.user.id,
                        "Soubor patří jinému uživateli.",
                    )
                    authorize(
                        instant(file["expires_at"]) > utcnow()
                        or bool(current.repo.rows("media_links", file_id=identity)),
                        "Platnost dočasného souboru vypršela.",
                    )
            root_id = destination_root(
                current.repo,
                fresh.user.id,
                conversation_id,
                payload.destination,
                payload.thread_root_id,
                payload.reply_to_id,
            )
            groups = [
                part for part in payload.content if isinstance(part, GroupMention)
            ]
            targets = group_mentions(current, fresh, conversation_id, payload.content)
            check_audience = payload.expected_audience_revision is not None or (
                groups and (payload.attachments or files)
            )
            if (
                check_audience
                and payload.expected_audience_revision
                != audience_revision(fresh, conversation_id, groups, targets)
            ):
                reject("message_audience_stale", "Obnovte náhled zmínek.")
            addressed = set(payload.mention_user_ids) | targets
            entity = Message(
                id=message_id,
                attachment_items=items,
                conversation_id=conversation_id,
                sent_by=fresh.user.id,
                body=rendered,
                content=[part.model_dump(mode="json") for part in payload.content],
                reply_to_id=payload.reply_to_id,
                thread_root_id=root_id,
                mention_user_ids=sorted(map(str, addressed)),
                mention_all=payload.mention_all,
            )
            current.repo.add(entity)
            current.repo.flush()
            for identity in files:
                link = MediaLink(
                    file_id=identity,
                    source_type="messages",
                    source_id=entity.id,
                    created_by=fresh.user.id,
                )
                current.repo.add(link)
                current.repo.flush()
                current.access.repo.audit(
                    fresh,
                    "media.attached",
                    "media_links",
                    str(link.id),
                    after=link.model_dump(mode="json"),
                    operation="created",
                )
            current.access.repo.audit(
                fresh,
                "communication.message_sent",
                "messages",
                str(entity.id),
                after={
                    "conversation_id": str(conversation_id),
                    "attachment_count": len(files),
                },
                operation="created",
            )
            mentioned = addressed
            if payload.mention_all:
                mentioned.update(active_members)
            mentioned.discard(fresh.user.id)
            message_notifications(current.repo, entity.model_dump(), mentioned)
            row = entity.model_dump()
            return MessageView.model_validate(
                row | {"attachment_ids": files, "revision": record_revision(row)}
            ).model_dump(mode="json")

        result = execute(
            current.repo, fresh, payload, "communication.send", conversation_id, apply
        )
        row = readable(current.repo, fresh.user.id, UUID(result["id"]))
        if payload.attachments is not None:
            result["attachments"] = (
                project_items(current, fresh, row["attachment_items"])
                if row["deleted_at"] is None
                else []
            )
            result["attachment_ids"] = [
                i["file_id"] for i in result["attachments"] if i.get("file_id")
            ]
        return result

    return current.transaction(actor, "communication.use", action)
