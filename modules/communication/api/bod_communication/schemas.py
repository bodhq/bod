from datetime import date, datetime
from html.parser import HTMLParser
from typing import ClassVar, Literal
from uuid import UUID

from bod_core.domain.schemas import DomainRead
from bod_core.operations.schemas import IdempotentCommand, RevisionCommand
from bod_core.people.cards import IdentityCard
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from .attachments import Item
from .message_origins import MessageOrigin


class NewConversation(IdempotentCommand):
    kind: Literal["direct", "group"] = "group"
    title: str | None = Field(default=None, max_length=200)
    member_ids: list[UUID] = Field(min_length=1, max_length=500)


class ConversationParticipant(IdentityCard):
    id: UUID


class ConversationPreview(MessageOrigin):
    id: UUID
    sent_by: UUID
    sender_name: str
    body: str
    created_at: datetime
    deleted_at: datetime | None
    has_attachments: bool


class ConversationChannel(DomainRead):
    team_avatar_url: str | None = None
    team_description: str | None = None
    channel_description: str | None = None
    team_id: UUID
    team_name: str
    channel_id: UUID
    channel_name: str
    archived: bool
    can_write: bool
    can_moderate: bool
    can_pin: bool
    can_manage: bool


class ConversationView(DomainRead):
    channel: ConversationChannel | None = None
    id: UUID
    kind: Literal["direct", "group"]
    title: str | None
    created_by: UUID
    created_at: datetime
    muted: bool = False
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


class MessageContentPart(BaseModel):
    model_config = ConfigDict(extra="forbid")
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


class GroupMention(BaseModel):
    model_config = ConfigDict(extra="forbid")
    type: Literal["group"]
    group_id: UUID
    on_date: date


ContentPart = MessageContentPart | GroupMention


class MessageView(MessageOrigin):
    id: UUID
    sequence: int
    conversation_id: UUID
    sent_by: UUID
    body: str
    content: list[ContentPart] = Field(default_factory=list)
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
    expected_audience_revision: str | None = Field(
        default=None,
        pattern=r"^[0-9a-f]{64}$",
        description=(
            "Revize z náhledu skupinových zmínek. Při zmínce skupiny se souborem "
            "nebo jinou přílohou je povinná i při použití file_ids."
        ),
    )
    destination: Literal["main", "thread"] | None = None
    thread_root_id: UUID | None = None
    attachments: list[Item] | None = Field(default=None, max_length=20)
    expected_preview_revision: str | None = Field(
        default=None, pattern=r"^[0-9a-f]{64}$"
    )
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset(
        {
            "file_ids",
            "reply_to_id",
            "expected_audience_revision",
            "destination",
            "thread_root_id",
            "mention_user_ids",
            "mention_all",
            "content",
            "attachments",
            "expected_preview_revision",
        }
    )
    legacy_default_field_sets: ClassVar[tuple[frozenset[str], ...]] = (
        frozenset({"expected_audience_revision"}),
        frozenset({"expected_audience_revision", "destination", "thread_root_id"}),
        frozenset(
            {
                "expected_audience_revision",
                "destination",
                "thread_root_id",
                "content",
                "attachments",
                "expected_preview_revision",
            }
        ),
        frozenset(
            {
                "expected_audience_revision",
                "destination",
                "thread_root_id",
                "attachments",
                "expected_preview_revision",
            }
        ),
    )
    body: str = Field(default="", max_length=20000)
    content: list[ContentPart] = Field(default_factory=list, max_length=100)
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


class MessageSearchResult(MessageOrigin):
    id: UUID
    conversation_id: UUID
    sequence: int
    body: str
    sent_by: UUID
    sender_name: str
    created_at: datetime
    has_attachments: bool


class MessageContextRead(DomainRead):
    message_id: UUID
    conversation_id: UUID
    messages: list[MessageView]
    has_more_before: bool
    has_more_after: bool


class SetReaction(IdempotentCommand):
    emoji: str = Field(min_length=1, max_length=32)
    active: bool


class SetMarker(IdempotentCommand):
    active: bool


class SavedMessageRead(MessageOrigin):
    id: UUID
    conversation_id: UUID
    sequence: int
    body: str
    deleted_at: datetime | None
    saved_at: datetime


class EditMessage(RevisionCommand):
    expected_audience_revision: str | None = Field(
        default=None,
        pattern=r"^[0-9a-f]{64}$",
        description=(
            "Revize z náhledu skupinových zmínek. Při zmínce skupiny je povinná, "
            "pokud upravená zpráva obsahuje novou nebo ponechanou přílohu."
        ),
    )
    attachments: list[Item] | None = Field(default=None, max_length=20)
    expected_preview_revision: str | None = Field(
        default=None, pattern=r"^[0-9a-f]{64}$"
    )
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset(
        {
            "content",
            "attachments",
            "expected_preview_revision",
            "expected_audience_revision",
        }
    )
    legacy_default_field_sets: ClassVar[tuple[frozenset[str], ...]] = (
        frozenset({"expected_audience_revision"}),
        frozenset(
            {"attachments", "expected_preview_revision", "expected_audience_revision"}
        ),
    )
    body: str = Field(max_length=20000)
    content: list[ContentPart] = Field(default_factory=list, max_length=100)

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


class MessageMutationRead(MessageOrigin):
    id: UUID
    body: str
    updated_at: datetime | None
    deleted_at: datetime | None
    revision: str


class HideMessage(RevisionCommand):
    reason: str = Field(min_length=1, max_length=500)


class MessageHistoryRead(DomainRead):
    id: UUID
    action: Literal["edit", "delete"]
    previous_body: str
    created_at: datetime


class ReadMessages(IdempotentCommand):
    muted: bool | None = None
    roots_only: bool | None = None
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset({"roots_only", "muted"})
    through_sequence: int = Field(ge=0, strict=True)


class ChangeMember(IdempotentCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset({"history_access"})
    history_access: Literal["all", "since_join"] | None = None
    user_id: UUID
    active: bool


class MemberRead(IdentityCard):
    user_id: UUID
    joined_at: datetime
