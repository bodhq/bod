from datetime import datetime
from typing import Any, ClassVar
from uuid import UUID, uuid4

from bod_core.users.models import utcnow
from sqlalchemy import (
    BigInteger,
    Column,
    DateTime,
    ForeignKeyConstraint,
    Identity,
    Index,
)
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
    __tablename__: ClassVar[Any] = "conversation_members"
    __table_args__ = (
        ForeignKeyConstraint(["conversation_id"], ["conversations.id"]),
        ForeignKeyConstraint(["user_id"], ["users.id"]),
    )
    conversation_id: UUID = Field(primary_key=True)
    user_id: UUID = Field(primary_key=True)
    joined_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )
    removed_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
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
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )


class ConversationRead(SQLModel, table=True):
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
