from datetime import datetime
from typing import Any, ClassVar
from uuid import UUID, uuid4

from sqlalchemy import Column, DateTime, ForeignKeyConstraint, UniqueConstraint
from sqlmodel import Field, SQLModel

from bod_core.users.models import utcnow


class MediaFile(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "media_files"
    __table_args__ = (ForeignKeyConstraint(["uploaded_by"], ["users.id"]),)
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    uploaded_by: UUID
    storage_key: str = Field(max_length=64, unique=True)
    filename: str = Field(max_length=255)
    content_type: str = Field(max_length=100)
    size_bytes: int
    sha256: str = Field(max_length=64)
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )
    expires_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False)
    )


class MediaLink(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "media_links"
    __table_args__ = (
        ForeignKeyConstraint(["file_id"], ["media_files.id"], ondelete="CASCADE"),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        UniqueConstraint("file_id", "source_type", "source_id"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    file_id: UUID
    source_type: str = Field(max_length=100, index=True)
    source_id: UUID = Field(index=True)
    created_by: UUID
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )
