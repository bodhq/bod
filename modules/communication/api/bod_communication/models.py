from datetime import date, datetime
from typing import Any, ClassVar
from uuid import UUID, uuid4

from bod_core.users.models import utcnow
from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    ForeignKeyConstraint,
    Identity,
    Index,
    UniqueConstraint,
    event,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlmodel import Field, SQLModel


class Conversation(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "conversations"
    __table_args__ = (ForeignKeyConstraint(["created_by"], ["users.id"]),)
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    kind: str = "group"
    title: str | None = None
    created_by: UUID
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )


class ConversationMember(SQLModel, table=True):
    audit_fields: ClassVar[frozenset[str]] = frozenset(
        {"conversation_id", "user_id", "removed_at"}
    )
    __tablename__: ClassVar[Any] = "conversation_members"
    __table_args__ = (
        ForeignKeyConstraint(["conversation_id"], ["conversations.id"]),
        ForeignKeyConstraint(["user_id"], ["users.id"]),
    )
    conversation_id: UUID = Field(primary_key=True)
    user_id: UUID = Field(primary_key=True)
    hidden_through: int = Field(
        default=0, sa_column=Column(BigInteger, nullable=False, server_default="0")
    )
    joined_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )
    removed_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )


class CommunicationTeam(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "communication_teams"
    __table_args__ = (
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        ForeignKeyConstraint(["archived_by"], ["users.id"]),
        ForeignKeyConstraint(["school_year_id"], ["school_years.id"]),
        ForeignKeyConstraint(["group_id"], ["teaching_groups.id"]),
        ForeignKeyConstraint(["subject_id"], ["subjects.id"]),
        CheckConstraint(
            "kind IN ('teaching', 'project')", name="communication_team_kind"
        ),
        CheckConstraint(
            "(kind = 'teaching' AND school_year_id IS NOT NULL "
            "AND group_id IS NOT NULL "
            "AND subject_id IS NOT NULL AND context_date IS NOT NULL) OR "
            "(kind = 'project' AND group_id IS NULL AND subject_id IS NULL "
            "AND context_date IS NULL)",
            name="communication_team_context",
        ),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    description: str | None = Field(default=None, max_length=500)
    ownership_version: int = 0
    avatar_key: str | None = Field(default=None, max_length=64)
    name: str = Field(max_length=200)
    kind: str
    school_year_id: UUID | None = None
    group_id: UUID | None = None
    subject_id: UUID | None = None
    context_date: date | None = None
    created_by: UUID
    archived_by: UUID | None = None
    archived_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class CommunicationTeamMember(SQLModel, table=True):
    audit_fields: ClassVar[frozenset[str]] = frozenset(
        {"team_id", "user_id", "role", "removed_at"}
    )
    __tablename__: ClassVar[Any] = "communication_team_members"
    __table_args__ = (
        ForeignKeyConstraint(["team_id"], ["communication_teams.id"]),
        ForeignKeyConstraint(["user_id"], ["users.id"]),
        CheckConstraint(
            "role IN ('owner', 'member')", name="communication_team_member_role"
        ),
    )
    team_id: UUID = Field(primary_key=True)
    user_id: UUID = Field(primary_key=True)
    role: str = "member"
    membership_source: str = "manual"
    joined_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
    removed_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )


class CommunicationChannel(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "communication_channels"
    __table_args__ = (
        ForeignKeyConstraint(["team_id"], ["communication_teams.id"]),
        ForeignKeyConstraint(["conversation_id"], ["conversations.id"]),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    team_id: UUID = Field(index=True)
    conversation_id: UUID = Field(unique=True)
    description: str | None = Field(default=None, max_length=500)
    archived_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )
    position: int = Field(default=0)
    inherited_rules: list[dict[str, Any]] = Field(
        default_factory=list,
        sa_column=Column(JSONB, nullable=False, server_default=text("'[]'::jsonb")),
    )
    mode: str = Field(default="discussion", max_length=20)
    name: str = Field(max_length=200)
    created_by: UUID
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class CommunicationChannelPermission(SQLModel, table=True):
    audit_fields: ClassVar[frozenset[str]] = frozenset(
        {"channel_id", "user_id", "can_read", "can_write", "can_moderate", "can_pin"}
    )
    __tablename__: ClassVar[Any] = "communication_channel_permissions"
    __table_args__ = (
        ForeignKeyConstraint(["channel_id"], ["communication_channels.id"]),
        ForeignKeyConstraint(["user_id"], ["users.id"]),
        ForeignKeyConstraint(["updated_by"], ["users.id"]),
        CheckConstraint(
            "can_read OR (NOT can_write AND NOT can_moderate)",
            name="communication_channel_permission_scope",
        ),
    )
    channel_id: UUID = Field(primary_key=True)
    user_id: UUID = Field(primary_key=True)
    origin: str = Field(default="explicit", max_length=16)
    can_read: bool = True
    can_write: bool = True
    can_moderate: bool = False
    can_pin: bool = Field(
        default=False,
        sa_column=Column(Boolean, nullable=False, server_default=text("false")),
    )
    updated_by: UUID
    updated_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class Message(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "messages"
    __table_args__ = (
        ForeignKeyConstraint(["conversation_id"], ["conversations.id"]),
        ForeignKeyConstraint(["sent_by"], ["users.id"]),
        Index("ix_messages_conversation_sequence", "conversation_id", "sequence"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    sequence: int | None = Field(
        default=None,
        sa_column=Column(BigInteger, Identity(), nullable=False, unique=True),
    )
    conversation_id: UUID
    sent_by: UUID
    body: str
    attachment_items: list[dict[str, Any]] = Field(
        default_factory=list,
        sa_column=Column(JSONB, nullable=False, server_default=text("'[]'::jsonb")),
    )
    content: list[dict[str, Any]] = Field(
        default_factory=list,
        sa_column=Column(JSONB, nullable=False, server_default=text("'[]'::jsonb")),
    )
    reply_to_id: UUID | None = Field(
        default=None, foreign_key="messages.id", index=True
    )
    thread_root_id: UUID | None = Field(
        default=None, foreign_key="messages.id", index=True
    )
    mention_user_ids: list[str] = Field(
        default_factory=list,
        sa_column=Column(JSONB, nullable=False, server_default=text("'[]'::jsonb")),
    )
    mention_all: bool = Field(
        default=False,
        sa_column=Column(Boolean, nullable=False, server_default=text("false")),
    )
    updated_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )
    deleted_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )


class ConversationRead(SQLModel, table=True):
    audit_fields: ClassVar[frozenset[str]] = frozenset({"conversation_id"})
    __tablename__: ClassVar[Any] = "conversation_reads"
    __table_args__ = (
        ForeignKeyConstraint(
            ["conversation_id", "user_id"],
            ["conversation_members.conversation_id", "conversation_members.user_id"],
        ),
    )
    conversation_id: UUID = Field(primary_key=True)
    user_id: UUID = Field(primary_key=True)
    through_sequence: int = 0
    reply_through_sequence: int | None = None
    muted: bool = False


class ThreadPreference(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "communication_thread_preferences"
    root_id: UUID = Field(primary_key=True, foreign_key="messages.id")
    user_id: UUID = Field(primary_key=True, foreign_key="users.id")
    through_sequence: int = 0
    following: bool = False
    muted: bool = False


class MessageReaction(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "message_reactions"
    __table_args__ = (
        ForeignKeyConstraint(["message_id"], ["messages.id"]),
        ForeignKeyConstraint(["user_id"], ["users.id"]),
    )
    message_id: UUID = Field(primary_key=True)
    user_id: UUID = Field(primary_key=True)
    emoji: str = Field(primary_key=True, max_length=32)
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )


class MessageRevision(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "message_revisions"
    __table_args__ = (
        ForeignKeyConstraint(["message_id"], ["messages.id"]),
        ForeignKeyConstraint(["changed_by"], ["users.id"]),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    message_id: UUID
    changed_by: UUID
    action: str
    data: dict[str, Any] = Field(sa_column=Column(JSONB, nullable=False))
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )


class MessagePin(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "message_pins"
    __table_args__ = (
        ForeignKeyConstraint(["message_id"], ["messages.id"]),
        ForeignKeyConstraint(["pinned_by"], ["users.id"]),
    )
    message_id: UUID = Field(primary_key=True)
    pinned_by: UUID
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )


class MessageBookmark(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "message_bookmarks"
    __table_args__ = (
        ForeignKeyConstraint(["message_id"], ["messages.id"]),
        ForeignKeyConstraint(["user_id"], ["users.id"]),
    )
    message_id: UUID = Field(primary_key=True)
    user_id: UUID = Field(primary_key=True)
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )


class CommunicationChange(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "communication_changes"
    __table_args__ = (
        ForeignKeyConstraint(["conversation_id"], ["conversations.id"]),
        ForeignKeyConstraint(["message_id"], ["messages.id"]),
        ForeignKeyConstraint(["actor_id"], ["users.id"]),
        ForeignKeyConstraint(["target_user_id"], ["users.id"]),
        ForeignKeyConstraint(["private_to"], ["users.id"]),
        Index(
            "ix_communication_changes_conversation_sequence",
            "conversation_id",
            "sequence",
        ),
    )
    sequence: int | None = Field(
        default=None,
        sa_column=Column(BigInteger, Identity(), primary_key=True, nullable=False),
    )
    conversation_id: UUID
    message_id: UUID | None = None
    event_type: str = Field(max_length=100)
    actor_id: UUID | None = None
    target_user_id: UUID | None = None
    private_to: UUID | None = None
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )


class CommunicationReference(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "communication_references"
    __table_args__ = (ForeignKeyConstraint(["message_id"], ["messages.id"]),)
    message_id: UUID = Field(primary_key=True)
    source_type: str = Field(max_length=100)
    source_id: UUID


class CommunicationSystemPost(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "communication_system_posts"
    __table_args__ = (
        ForeignKeyConstraint(["message_id"], ["messages.id"]),
        ForeignKeyConstraint(["conversation_id"], ["conversations.id"]),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        UniqueConstraint("conversation_id", "source_type", "source_id", "event_type"),
        UniqueConstraint("message_id"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    message_id: UUID
    conversation_id: UUID
    source_type: str
    source_id: UUID
    event_type: str
    acknowledgement: dict[str, Any] = Field(
        default_factory=dict,
        sa_column=Column(JSONB, nullable=False, server_default=text("'{}'::jsonb")),
    )
    created_by: UUID
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


@event.listens_for(CommunicationChange, "before_insert")
def order_change_insert(
    mapper: Any, connection: Any, change: CommunicationChange
) -> None:
    from .change_order import lock_change_sequence

    lock_change_sequence(connection)
