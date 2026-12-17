from typing import Any, Literal
from uuid import UUID, uuid5

from bod_core.access.repository import AccessError
from bod_core.access.service import AccessContext
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import DomainService, instant, require
from bod_core.operations.service import digest, reject
from bod_core.users.models import utcnow
from pydantic import Field

from .history import destination_root, readable
from .projections import SourceDescription, describe_source

ReferenceType = Literal[
    "student_grades",
    "school_assignments",
    "school_forms",
    "form_versions",
    "activity_versions",
    "classbook_entries",
    "absence_excuse_requests",
    "lesson_occurrences",
    "lesson_changes",
]

SENSITIVE = {"student_grades", "absence_excuse_requests"}


class FileItem(DomainInput):
    kind: Literal["file"]
    file_id: UUID
    alt_text: str | None = Field(default=None, max_length=500)


class ReferenceItem(DomainInput):
    kind: Literal["reference"]
    source_type: ReferenceType
    source_id: UUID


Item = FileItem | ReferenceItem


class AttachmentRead(DomainRead):
    id: UUID
    kind: Literal["file", "reference"]
    available: bool
    file_id: UUID | None = None
    content_type: str | None = None
    alt_text: str | None = None
    source_type: ReferenceType | None = None
    source_id: UUID | None = None
    card: SourceDescription | None = None


class AttachmentCheck(DomainRead):
    index: int
    available: bool
    reason: str | None = None


class AttachmentPreview(DomainRead):
    preview_revision: str
    confirmation_available: bool
    items: list[AttachmentCheck]


class AttachmentRequest(DomainInput):
    destination: Literal["main", "thread"] | None = None
    thread_root_id: UUID | None = None
    attachments: list[Item] = Field(max_length=20)
    reply_to_id: UUID | None = None
    message_id: UUID | None = None


def check_attachments(
    current: DomainService,
    actor: AccessContext,
    conversation_id: UUID,
    request: AttachmentRequest,
) -> AttachmentPreview:
    from .references import audience_allowed
    from .service import member, require_writable_conversation

    repo = current.repo
    member(repo, actor, conversation_id)
    require_writable_conversation(repo, actor, conversation_id)
    protected = set()
    if request.message_id:
        message = readable(repo, actor.user.id, request.message_id)
        require(
            message["conversation_id"] == conversation_id
            and message["sent_by"] == actor.user.id
            and message["deleted_at"] is None
            and message["reply_to_id"] == request.reply_to_id
            and not repo.rows(
                "communication_system_posts", message_id=request.message_id
            ),
            "Zprávu nelze upravit.",
            reason="message_edit_unavailable",
        )
        protected = {
            (r["source_type"], str(r["source_id"]))
            for r in message["attachment_items"]
            or repo.rows("communication_references", message_id=request.message_id)
            if r.get("source_type") in SENSITIVE
        }
    requested = {
        (item.source_type, str(item.source_id))
        for item in request.attachments
        if isinstance(item, ReferenceItem)
    }
    if not request.message_id:
        destination_root(
            repo,
            actor.user.id,
            conversation_id,
            request.destination,
            request.thread_root_id,
            request.reply_to_id,
        )
    else:
        require(
            request.destination is None and request.thread_root_id is None,
            "Při úpravě nelze měnit cíl.",
            reason="message_destination_invalid",
        )
    members = sorted(
        repo.rows("conversation_members", conversation_id=conversation_id),
        key=lambda row: row["user_id"],
    )
    checks = []
    seen = set()
    for index, item in enumerate(request.attachments):
        reason = None
        key = (
            (item.kind, item.file_id)
            if isinstance(item, FileItem)
            else (item.source_type, item.source_id)
        )
        if key in seen:
            reason = "message_attachment_duplicate"
        elif isinstance(item, FileItem):
            files = repo.rows("media_files", id=item.file_id)
            links = repo.rows("media_links", file_id=item.file_id)
            if links and not protected <= requested:
                reason = "message_attachment_protected"
            elif (
                not {"profile.self.update", "media.upload"} & actor.permissions
                or not files
                or files[0]["uploaded_by"] != actor.user.id
                or any(
                    link["source_type"] != "messages"
                    or link["source_id"] != request.message_id
                    for link in links
                )
                or not links
                and instant(files[0]["expires_at"]) <= utcnow()
            ):
                reason = "message_file_unavailable"
        else:
            try:
                allowed = audience_allowed(
                    current, actor, conversation_id, item.source_type, item.source_id
                )
            except AccessError:
                allowed = False
            if not allowed:
                reason = "message_reference_unavailable"
        seen.add(key)
        checks.append(AttachmentCheck(index=index, available=not reason, reason=reason))
    return AttachmentPreview(
        preview_revision=digest(
            [
                actor.user.id,
                conversation_id,
                members,
                request.model_dump(
                    exclude={"destination", "thread_root_id"}
                    if request.destination is None
                    else set()
                ),
            ]
        ),
        confirmation_available=all(c.available for c in checks),
        items=checks,
    )


def confirmed_items(
    current: DomainService,
    actor: AccessContext,
    conversation_id: UUID,
    identity: UUID,
    request: AttachmentRequest,
    expected: str | None,
) -> list[dict[str, Any]]:
    plan = check_attachments(current, actor, conversation_id, request)
    if expected != plan.preview_revision:
        reject("message_preview_stale", "Obnovte náhled příloh.")
    for check in plan.items:
        require(
            check.available,
            "Přílohu nelze sdílet.",
            reason=check.reason,
            context={"path": ["attachments", check.index]},
        )
    result = []
    for item in request.attachments:
        record = item.model_dump(mode="json")
        key = (
            str(item.file_id)
            if isinstance(item, FileItem)
            else f"{item.source_type}:{item.source_id}"
        )
        record["id"] = str(uuid5(identity, key))
        if isinstance(item, FileItem):
            record["content_type"] = current.repo.one("media_files", id=item.file_id)[
                "content_type"
            ]
        result.append(record)
    return result


def project_items(
    current: DomainService,
    actor: AccessContext,
    items: list[dict[str, Any]],
    sources: dict[tuple[str, UUID], dict[str, Any] | None] | None = None,
) -> list[dict[str, Any]]:
    cards = {}
    for item in items:
        if item["kind"] == "reference":
            if sources is not None:
                cards[item["id"]] = sources.get(
                    (item["source_type"], UUID(item["source_id"]))
                )
                continue
            try:
                cards[item["id"]] = describe_source(
                    current, actor, item["source_type"], UUID(item["source_id"])
                )
            except AccessError:
                cards[item["id"]] = None
    files_allowed = all(
        cards[item["id"]] for item in items if item.get("source_type") in SENSITIVE
    )
    result = []
    for item in items:
        card = cards.get(item["id"])
        available = files_allowed if item["kind"] == "file" else bool(card)
        result.append(
            item | {"available": True, "card": card}
            if available
            else {"id": item["id"], "kind": item["kind"], "available": False}
        )
    return result


def file_access(
    repo: Any, actor: AccessContext, links: list[dict[str, Any]]
) -> bool | None:
    from .service import media_authorize

    for link in links:
        if link["source_type"] != "messages":
            continue
        messages = repo.rows("messages", id=link["source_id"])
        if (
            messages
            and any(
                item.get("source_type") in SENSITIVE
                for item in messages[0]["attachment_items"]
                or repo.rows("communication_references", message_id=link["source_id"])
            )
            and not media_authorize(repo, actor, "messages", link["source_id"], False)
        ):
            return False
    return None
