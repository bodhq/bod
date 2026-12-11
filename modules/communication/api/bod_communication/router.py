from datetime import datetime
from html.parser import HTMLParser
from typing import Any, ClassVar, Literal
from uuid import UUID

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.repository import DomainRepository
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.services import authorize, instant, require
from bod_core.domain.workflows import audit, check_revision, record_revision, service
from bod_core.media.models import MediaLink
from bod_core.notifications.service import emit
from bod_core.operations.service import IdempotentCommand, RevisionCommand, execute
from bod_core.users.models import utcnow
from fastapi import APIRouter, Depends, Query
from pydantic import Field, field_validator, model_validator
from sqlalchemy import and_, case, exists, func, or_, select

from .models import (
    Conversation,
    ConversationMember,
    ConversationRead,
    Message,
    MessageBookmark,
    MessagePin,
    MessageReaction,
    MessageRevision,
)

router = APIRouter(
    prefix="/communication",
    tags=["communication"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class NewConversation(IdempotentCommand):
    kind: Literal["direct", "group"] = "group"
    title: str | None = Field(default=None, max_length=200)
    member_ids: list[UUID] = Field(min_length=1, max_length=100)


class ConversationParticipant(DomainRead):
    id: UUID
    name: str
    avatar_url: str | None = None


class ConversationPreview(DomainRead):
    id: UUID
    sent_by: UUID
    sender_name: str
    body: str
    created_at: datetime
    deleted_at: datetime | None
    has_attachments: bool


class ConversationView(DomainRead):
    id: UUID
    kind: Literal["direct", "group"]
    title: str | None
    created_by: UUID
    created_at: datetime
    unread_count: int = 0
    latest_sequence: int = 0
    participants: list[ConversationParticipant] = Field(default_factory=list)
    display_title: str | None = None
    last_message: ConversationPreview | None = None
    last_activity_at: datetime | None = None


class ReactionSummary(DomainRead):
    emoji: str
    count: int
    mine: bool


class MessageContentPart(DomainInput):
    type: Literal["text", "mention"]
    text: str | None = Field(default=None, max_length=20000)
    user_id: UUID | None = None

    @model_validator(mode="after")
    def valid_part(self) -> "MessageContentPart":
        if self.type == "text":
            if self.text is None or self.user_id is not None:
                raise ValueError("message_content_part_invalid")
            plain_message_body(self.text)
        elif self.user_id is None or self.text is not None:
            raise ValueError("message_content_part_invalid")
        return self


class MessageView(DomainRead):
    id: UUID
    sequence: int
    conversation_id: UUID
    sent_by: UUID
    body: str
    content: list[MessageContentPart] = Field(default_factory=list)
    created_at: datetime
    reply_to_id: UUID | None = None
    thread_root_id: UUID | None = None
    thread_reply_count: int = 0
    thread_unread_count: int = 0
    thread_last_activity: datetime | None = None
    updated_at: datetime | None = None
    deleted_at: datetime | None = None
    revision: str | None = None
    pinned: bool = False
    bookmarked: bool = False
    mention_user_ids: list[UUID] = Field(default_factory=list)
    mention_all: bool = False
    attachment_ids: list[UUID] = Field(default_factory=list)
    reactions: list[ReactionSummary] = Field(default_factory=list)


class MessageHtmlDetector(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.has_markup = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.has_markup = True

    def handle_endtag(self, tag: str) -> None:
        self.has_markup = True

    def handle_comment(self, data: str) -> None:
        self.has_markup = True

    def handle_decl(self, decl: str) -> None:
        self.has_markup = True

    def handle_pi(self, data: str) -> None:
        self.has_markup = True

    def unknown_decl(self, data: str) -> None:
        self.has_markup = True


def plain_message_body(value: str) -> str:
    parser = MessageHtmlDetector()
    try:
        parser.feed(value)
        parser.close()
    except AssertionError as error:
        raise ValueError("message_html_not_supported") from error
    if parser.has_markup:
        raise ValueError("message_html_not_supported")
    return value


class SendMessage(IdempotentCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset(
        {"file_ids", "reply_to_id", "mention_user_ids", "mention_all", "content"}
    )
    legacy_default_field_sets: ClassVar[tuple[frozenset[str], ...]] = (
        frozenset({"content"}),
    )
    body: str = Field(default="", max_length=20000)
    content: list[MessageContentPart] = Field(default_factory=list, max_length=100)
    file_ids: list[UUID] = Field(default_factory=list, max_length=20)
    reply_to_id: UUID | None = None
    mention_user_ids: list[UUID] = Field(default_factory=list, max_length=100)
    mention_all: bool = False

    @field_validator("body")
    @classmethod
    def body_is_plain_text(cls, value: str) -> str:
        return plain_message_body(value)

    @field_validator("*", mode="before")
    @classmethod
    def validate_values(cls, value: object) -> object:
        if isinstance(value, str) and not value.strip():
            return value
        return super().validate_values(value)


class MessageSearchResult(DomainRead):
    id: UUID
    conversation_id: UUID
    sequence: int
    body: str
    sent_by: UUID
    sender_name: str
    created_at: datetime
    has_attachments: bool


@router.get("/search/messages", response_model=list[MessageSearchResult])
def search_messages(
    actor: CurrentContextDep,
    session: SessionDep,
    q: str = Query("", max_length=200),
    author_id: UUID | None = None,
    conversation_id: UUID | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    has_attachments: bool | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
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
        messages = current.repo.table("messages")
        members = current.repo.table("conversation_members")
        users = current.repo.table("users")
        links = current.repo.table("media_links")
        attached = exists(
            select(1).where(
                links.c.source_type == "messages", links.c.source_id == messages.c.id
            )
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
                users.c.username,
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
        rows = current.repo.db.execute(
            query.order_by(messages.c.sequence.desc()).offset(offset).limit(limit)
        ).mappings()
        return [
            MessageSearchResult.model_validate(
                dict(row)
                | {
                    "sender_name": row["display_name"]
                    or " ".join(
                        part for part in (row["first_name"], row["last_name"]) if part
                    )
                    or row["username"]
                }
            )
            for row in rows
        ]

    return current.transaction(actor, "communication.use", read)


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
) -> None:
    channels = repo.rows("communication_channels", conversation_id=conversation_id)
    if channels:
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
            or (moderation and settings[0]["can_moderate"]),
            "Nemáš právo zapisovat do tohoto kanálu.",
        )


def channel_moderator(
    repo: DomainRepository, actor: AccessContext, conversation_id: UUID
) -> bool:
    channels = repo.rows("communication_channels", conversation_id=conversation_id)
    if not channels:
        return False
    settings = repo.rows(
        "communication_channel_permissions",
        channel_id=channels[0]["id"],
        user_id=actor.user.id,
    )
    return bool(settings and settings[0]["can_read"] and settings[0]["can_moderate"])


@router.post("/conversations", response_model=ConversationView, status_code=201)
def create(
    payload: NewConversation, actor: CurrentContextDep, session: SessionDep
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


@router.get("/conversations", response_model=list[ConversationView])
def conversations(
    actor: CurrentContextDep,
    session: SessionDep,
    q: str = Query("", max_length=200),
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def read(fresh: AccessContext) -> object:
        conversations = current.repo.table("conversations")
        members = current.repo.table("conversation_members")
        messages = current.repo.table("messages")
        reads = current.repo.table("conversation_reads")
        query = (
            select(conversations)
            .join(members, members.c.conversation_id == conversations.c.id)
            .where(members.c.user_id == fresh.user.id, members.c.removed_at.is_(None))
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
                        and_(
                            or_(
                                candidate_users.c.display_name.is_(None),
                                candidate_users.c.display_name == "",
                            ),
                            full_name == "",
                            candidate_users.c.username.icontains(
                                q.strip(), autoescape=True
                            ),
                        ),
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
                            and_(
                                messages.c.sent_by != fresh.user.id,
                                messages.c.deleted_at.is_(None),
                                messages.c.sequence
                                > func.coalesce(reads.c.through_sequence, 0),
                            ),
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
                users.c.username,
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
            name = (
                participant["display_name"]
                or " ".join(
                    part
                    for part in (participant["first_name"], participant["last_name"])
                    if part
                )
                or participant["username"]
            )
            participants.setdefault(participant["conversation_id"], []).append(
                {
                    "id": participant["id"],
                    "name": name,
                    "avatar_url": participant["avatar_url"],
                }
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
                    users.c.username,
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
                    or item["username"],
                    "body": item["body"],
                    "created_at": item["created_at"],
                    "deleted_at": item["deleted_at"],
                    "has_attachments": False,
                }
                for item in latest
            }
            if previews:
                links = current.repo.table("media_links")
                linked = set(
                    current.repo.db.execute(
                        select(links.c.source_id).where(
                            links.c.source_type == "messages",
                            links.c.source_id.in_(
                                [item["id"] for item in previews.values()]
                            ),
                        )
                    ).scalars()
                )
                for preview in previews.values():
                    preview["has_attachments"] = (
                        preview["deleted_at"] is None and preview["id"] in linked
                    )
        return [
            r
            | {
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


@router.post(
    "/conversations/{conversation_id}/messages",
    response_model=MessageView,
    status_code=201,
)
def send(
    conversation_id: UUID,
    payload: SendMessage,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def action(fresh: AccessContext) -> dict[str, Any]:
        member(current.repo, fresh, conversation_id)
        require_writable_conversation(current.repo, fresh, conversation_id)

        def apply() -> dict[str, Any]:
            require(
                bool(payload.body.strip()) or bool(payload.file_ids),
                "Zpráva musí obsahovat text nebo přílohu.",
                reason="message_content_missing",
            )
            require(
                len(set(payload.file_ids)) == len(payload.file_ids),
                "Příloha je uvedena vícekrát.",
                reason="message_attachment_duplicate",
            )
            require(
                len(set(payload.mention_user_ids)) == len(payload.mention_user_ids),
                "Uživatel je zmíněn vícekrát.",
                reason="message_mention_duplicate",
            )
            require(
                {part.user_id for part in payload.content if part.type == "mention"}
                <= set(payload.mention_user_ids)
                and sum(len(part.text or "") for part in payload.content) <= 20000,
                "Strukturovaný obsah musí odpovídat zmínkám a rozsahu zprávy.",
                reason="message_content_invalid",
            )
            active_members: set[UUID] = set()
            if payload.mention_user_ids or payload.mention_all:
                active_members = {
                    row["user_id"]
                    for row in current.repo.rows(
                        "conversation_members", conversation_id=conversation_id
                    )
                    if row["removed_at"] is None
                }
            if payload.mention_user_ids:
                users = current.repo.table("users")
                active_users = set(
                    current.repo.db.execute(
                        select(users.c.id).where(
                            users.c.id.in_(payload.mention_user_ids),
                            users.c.is_active.is_(True),
                        )
                    ).scalars()
                )
                authorize(
                    set(payload.mention_user_ids) <= active_members & active_users,
                    "Zmínit lze pouze aktivní členy konverzace.",
                )
            if payload.mention_all:
                current.access.require(fresh, "communication.mention_all")
                require(
                    current.repo.one("conversations", id=conversation_id)["kind"]
                    == "group",
                    "Zmínění všech je dostupné pouze ve skupinové konverzaci.",
                    reason="message_mention_all_invalid",
                )
            if payload.file_ids:
                current.access.require(fresh, "profile.self.update")
                for identity in payload.file_ids:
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
            root_id = None
            if payload.reply_to_id is not None:
                parent = current.repo.one("messages", id=payload.reply_to_id)
                require(
                    parent["conversation_id"] == conversation_id,
                    "Odpověď musí patřit do stejné konverzace.",
                    reason="message_reply_conversation_mismatch",
                )
                root_id = parent["thread_root_id"] or parent["id"]
            entity = Message(
                conversation_id=conversation_id,
                sent_by=fresh.user.id,
                body=payload.body,
                content=[part.model_dump(mode="json") for part in payload.content],
                reply_to_id=payload.reply_to_id,
                thread_root_id=root_id,
                mention_user_ids=sorted(map(str, payload.mention_user_ids)),
                mention_all=payload.mention_all,
            )
            current.repo.add(entity)
            current.repo.flush()
            for identity in payload.file_ids:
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
                    "attachment_count": len(payload.file_ids),
                },
                operation="created",
            )
            mentioned = set(payload.mention_user_ids)
            if payload.mention_all:
                mentioned.update(active_members)
            mentioned.discard(fresh.user.id)
            if mentioned:
                emit(
                    current.repo,
                    key="communication:mention:" + str(entity.id),
                    event_type="communication.mentioned",
                    source_type="messages",
                    source_id=str(entity.id),
                    parameters={
                        "message_id": str(entity.id),
                        "conversation_id": str(conversation_id),
                    },
                    recipients=mentioned,
                )
            row = entity.model_dump()
            return MessageView.model_validate(
                row
                | {"attachment_ids": payload.file_ids, "revision": record_revision(row)}
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "communication.send", conversation_id, apply
        )

    return current.transaction(actor, "communication.use", action)


def project_messages(
    repo: DomainRepository,
    fresh: AccessContext,
    conversation_id: UUID,
    rows: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    if not rows:
        return []
    table = repo.table("messages")
    links = repo.table("media_links")
    attachments: dict[UUID, list[UUID]] = {}
    for link in repo.db.execute(
        select(links.c.source_id, links.c.file_id)
        .where(
            links.c.source_type == "messages",
            links.c.source_id.in_([row["id"] for row in rows]),
        )
        .order_by(links.c.created_at, links.c.id)
    ):
        attachments.setdefault(link.source_id, []).append(link.file_id)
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
    read_rows = repo.rows(
        "conversation_reads", conversation_id=conversation_id, user_id=fresh.user.id
    )
    through = read_rows[0]["through_sequence"] if read_rows else 0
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
                            and_(
                                table.c.sent_by != fresh.user.id,
                                table.c.deleted_at.is_(None),
                                table.c.sequence > through,
                            ),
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
        | {
            "attachment_ids": attachments.get(row["id"], [])
            if row["deleted_at"] is None or row["sent_by"] == fresh.user.id
            else [],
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


@router.get(
    "/conversations/{conversation_id}/messages", response_model=list[MessageView]
)
def messages(
    conversation_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    before_sequence: int | None = Query(None, ge=1),
    after_sequence: int | None = Query(None, ge=1),
    thread_message_id: UUID | None = None,
    pinned_only: bool = False,
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def read(fresh: AccessContext) -> object:
        member(current.repo, fresh, conversation_id)
        require(
            before_sequence is None or after_sequence is None,
            "Použij pouze jeden směr stránkování.",
            reason="message_cursor_conflict",
        )
        table = current.repo.table("messages")
        query = select(table).where(table.c.conversation_id == conversation_id)
        if thread_message_id is not None:
            target = current.repo.one("messages", id=thread_message_id)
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


@router.get("/messages/{message_id}", response_model=MessageView)
def message_detail(
    message_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def read(fresh: AccessContext) -> dict[str, Any]:
        row = current.repo.one("messages", id=message_id)
        member(current.repo, fresh, row["conversation_id"])
        return project_messages(current.repo, fresh, row["conversation_id"], [row])[0]

    return current.transaction(actor, "communication.use", read)


class MessageContextRead(DomainRead):
    message_id: UUID
    conversation_id: UUID
    messages: list[MessageView]
    has_more_before: bool
    has_more_after: bool


@router.get("/messages/{message_id}/context", response_model=MessageContextRead)
def message_context(
    message_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    before: int = Query(20, ge=0, le=50),
    after: int = Query(20, ge=0, le=50),
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def read(fresh: AccessContext) -> MessageContextRead:
        target = current.repo.one("messages", id=message_id)
        conversation_id = target["conversation_id"]
        member(current.repo, fresh, conversation_id)
        table = current.repo.table("messages")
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


class SetReaction(IdempotentCommand):
    emoji: str = Field(min_length=1, max_length=32)
    active: bool


class SetMarker(IdempotentCommand):
    active: bool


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
        message = current.repo.one("messages", id=message_id)
        member(current.repo, fresh, message["conversation_id"])
        if pin:
            require_writable_conversation(
                current.repo, fresh, message["conversation_id"], moderation=True
            )
            conversation = current.repo.one(
                "conversations", id=message["conversation_id"]
            )
            authorize(
                conversation["created_by"] == fresh.user.id
                or channel_moderator(current.repo, fresh, message["conversation_id"])
                or "communication.manage" in fresh.permissions,
                "Připnutí spravuje zakladatel konverzace.",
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


@router.post("/messages/{message_id}/pin", response_model=dict[str, bool])
def pin_message(
    message_id: UUID, payload: SetMarker, actor: CurrentContextDep, session: SessionDep
) -> object:
    return change_marker(message_id, payload, actor, session, pin=True)


@router.post("/messages/{message_id}/save", response_model=dict[str, bool])
def save_message(
    message_id: UUID, payload: SetMarker, actor: CurrentContextDep, session: SessionDep
) -> object:
    return change_marker(message_id, payload, actor, session, pin=False)


class SavedMessageRead(DomainRead):
    id: UUID
    conversation_id: UUID
    sequence: int
    body: str
    deleted_at: datetime | None
    saved_at: datetime


@router.get("/saved-messages", response_model=list[SavedMessageRead])
def saved_messages(
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def read(fresh: AccessContext) -> list[dict[str, Any]]:
        bookmarks = current.repo.table("message_bookmarks")
        table = current.repo.table("messages")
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
        return [dict(row) for row in current.repo.db.execute(query).mappings()]

    return current.transaction(actor, "communication.use", read)


class EditMessage(RevisionCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset({"content"})
    body: str = Field(max_length=20000)
    content: list[MessageContentPart] = Field(default_factory=list, max_length=100)

    @field_validator("body")
    @classmethod
    def body_is_plain_text(cls, value: str) -> str:
        return plain_message_body(value)

    @field_validator("*", mode="before")
    @classmethod
    def validate_values(cls, value: object) -> object:
        if isinstance(value, str) and not value.strip():
            return value
        return super().validate_values(value)


class MessageMutationRead(DomainRead):
    id: UUID
    body: str
    updated_at: datetime | None
    deleted_at: datetime | None
    revision: str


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
        existing = current.repo.one("messages", id=message_id)
        member(current.repo, fresh, existing["conversation_id"])
        require_writable_conversation(current.repo, fresh, existing["conversation_id"])
        authorize(existing["sent_by"] == fresh.user.id, "Upravit lze vlastní zprávu.")

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(Message, {"id": message_id})
            old = entity.model_dump()
            check_revision(payload, old)
            require(
                entity.deleted_at is None,
                "Zpráva už byla odstraněna.",
                reason="message_deleted",
            )
            if body is not None:
                if isinstance(payload, EditMessage):
                    require(
                        {
                            str(part.user_id)
                            for part in payload.content
                            if part.type == "mention"
                        }
                        <= set(entity.mention_user_ids)
                        and sum(len(part.text or "") for part in payload.content)
                        <= 20000,
                        "Strukturovaný obsah musí odpovídat původním zmínkám.",
                        reason="message_content_invalid",
                    )
                require(
                    bool(body.strip())
                    or bool(
                        current.repo.rows(
                            "media_links", source_type="messages", source_id=message_id
                        )
                    ),
                    "Zpráva musí obsahovat text nebo přílohu.",
                    reason="message_content_missing",
                )
            current.repo.add(
                MessageRevision(
                    message_id=message_id,
                    changed_by=fresh.user.id,
                    action=action_name,
                    data=entity.model_dump(mode="json"),
                )
            )
            entity.body = body if body is not None else ""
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
            row = entity.model_dump()
            return MessageMutationRead.model_validate(
                row | {"revision": record_revision(row)}
            ).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "communication.message_" + action_name,
            message_id,
            apply,
        )

    return current.transaction(actor, "communication.use", action)


@router.post("/messages/{message_id}/edit", response_model=MessageMutationRead)
def edit_message(
    message_id: UUID,
    payload: EditMessage,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return mutate_message(message_id, payload, actor, session, body=payload.body)


@router.post("/messages/{message_id}/remove", response_model=MessageMutationRead)
def remove_message(
    message_id: UUID,
    payload: RevisionCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return mutate_message(message_id, payload, actor, session, body=None)


class MessageHistoryRead(DomainRead):
    id: UUID
    action: Literal["edit", "delete"]
    previous_body: str
    created_at: datetime


@router.get("/messages/{message_id}/history", response_model=list[MessageHistoryRead])
def message_history(
    message_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def read(fresh: AccessContext) -> list[dict[str, Any]]:
        message = current.repo.one("messages", id=message_id)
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


@router.post("/messages/{message_id}/reaction", response_model=dict[str, bool])
def set_reaction(
    message_id: UUID,
    payload: SetReaction,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def action(fresh: AccessContext) -> dict[str, Any]:
        message = current.repo.one("messages", id=message_id)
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


class ReadMessages(IdempotentCommand):
    through_sequence: int = Field(ge=0, strict=True)


@router.post("/conversations/{conversation_id}/read", response_model=dict[str, int])
def mark_read(
    conversation_id: UUID,
    payload: ReadMessages,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def action(fresh: AccessContext) -> dict[str, Any]:
        member(current.repo, fresh, conversation_id)

        def apply() -> dict[str, Any]:
            messages = current.repo.table("messages")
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
            previous_sequence = entity.through_sequence
            entity.through_sequence = max(
                entity.through_sequence, payload.through_sequence
            )
            current.repo.add(entity)
            if entity.through_sequence != previous_sequence:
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


class ChangeMember(IdempotentCommand):
    user_id: UUID
    active: bool


@router.post("/conversations/{conversation_id}/members", response_model=dict[str, bool])
def change_member(
    conversation_id: UUID,
    payload: ChangeMember,
    actor: CurrentContextDep,
    session: SessionDep,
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
            require(
                current.repo.one("users", id=payload.user_id)["is_active"],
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
            entity.removed_at = None if payload.active else utcnow()
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "communication.membership_changed", entity, before)
            return {"active": payload.active}

        return execute(
            current.repo,
            fresh,
            payload,
            "communication.membership",
            conversation_id,
            apply,
        )

    return current.transaction(actor, "communication.use", action)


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


class MemberRead(DomainRead):
    user_id: UUID
    name: str
    joined_at: datetime


@router.get("/conversations/{conversation_id}/members", response_model=list[MemberRead])
def members(
    conversation_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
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
                users.c.username,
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
                "name": r["display_name"]
                or " ".join(part for part in (r["first_name"], r["last_name"]) if part)
                or r["username"],
            }
            for r in rows
        ]

    return current.transaction(actor, "communication.use", read)
