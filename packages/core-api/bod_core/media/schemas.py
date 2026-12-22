from datetime import datetime
from uuid import UUID

from pydantic import Field

from bod_core.domain.schemas import DomainRead
from bod_core.operations.schemas import IdempotentCommand


class MediaFileRead(DomainRead):
    id: UUID
    uploaded_by: UUID
    filename: str
    content_type: str
    size_bytes: int
    sha256: str
    created_at: datetime
    expires_at: datetime


class AttachFile(IdempotentCommand):
    file_id: UUID
    source_type: str = Field(min_length=1, max_length=100)
    source_id: UUID


class MediaLinkRead(DomainRead):
    id: UUID
    file_id: UUID
    source_type: str
    source_id: UUID
    created_at: datetime


class ArchiveEntry(DomainRead):
    name: str
    size_bytes: int


class MediaPreview(DomainRead):
    id: UUID
    filename: str
    content_type: str
    kind: str
    text: str | None = None
    truncated: bool = False
    inline_url: str | None = None
    entries: list[ArchiveEntry] | None = None


class MediaAttachmentRead(MediaLinkRead):
    filename: str
    content_type: str
    size_bytes: int
