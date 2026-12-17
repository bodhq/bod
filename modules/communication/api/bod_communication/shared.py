from datetime import datetime
from typing import Literal
from uuid import UUID

from bod_core.domain.schemas import DomainRead

from .attachments import AttachmentRead

Kind = Literal["image", "file", "link", "reference"]


class SharedItem(DomainRead):
    kind: Kind
    message_id: UUID
    sent_by: UUID
    created_at: datetime
    filename: str | None = None
    url: str | None = None
    attachment: AttachmentRead | None = None


class SharedPage(DomainRead):
    items: list[SharedItem]
    next_offset: int | None
