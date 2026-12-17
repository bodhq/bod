import re
from datetime import datetime
from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep, no_store
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.service import require
from bod_core.domain.workflows import service
from fastapi import APIRouter, Depends, Query
from sqlalchemy import select

from ..history import visible_messages
from ..message_origins import hidden_preview, message_origins
from ..models import Conversation
from ..service import member
from ..shared import Kind, SharedItem, SharedPage

router = APIRouter(
    prefix="/communication",
    tags=["communication"],
    dependencies=[Depends(no_store)],
    responses=ERROR_RESPONSES,
)


@router.get("/conversations/{conversation_id}/shared", response_model=SharedPage)
def shared(
    conversation_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    kind: Kind | None = None,
    author_id: UUID | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    q: str = Query("", max_length=200),
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")
    repo = current.repo

    def read(fresh: AccessContext) -> SharedPage:
        member(repo, fresh, conversation_id)
        require(
            (date_from is None or date_from.tzinfo is not None)
            and (date_to is None or date_to.tzinfo is not None)
            and (not date_from or not date_to or date_from < date_to),
            "Neplatné období hledání.",
            reason="message_search_interval_invalid",
        )
        table = visible_messages(repo, fresh.user.id)
        query = select(table).where(
            table.c.conversation_id == conversation_id, table.c.deleted_at.is_(None)
        )
        if author_id:
            query = query.where(table.c.sent_by == author_id)
        if date_from:
            query = query.where(table.c.created_at >= date_from)
        if date_to:
            query = query.where(table.c.created_at < date_to)
        files = repo.table("media_files")
        found: list[SharedItem] = []
        skipped = 0
        # strankovani se pocita az po kontrole opravneni u zdrojove agendy
        for rows in (
            repo.db.execute(query.order_by(table.c.sequence.desc()))
            .mappings()
            .partitions(64)
        ):
            origins = message_origins(repo, fresh, [row["id"] for row in rows])
            ids = {
                UUID(str(item["file_id"]))
                for origin in origins.values()
                for item in origin["attachments"]
                if item.get("file_id")
            }
            names = (
                dict(
                    repo.db.execute(
                        select(files.c.id, files.c.filename).where(files.c.id.in_(ids))
                    )
                    .tuples()
                    .all()
                )
                if ids
                else {}
            )
            for row in rows:
                if hidden_preview(origins[row["id"]]):
                    continue
                entries: list[dict[str, Any]] = []
                for item in origins[row["id"]]["attachments"]:
                    if not item["available"]:
                        continue
                    if item["kind"] == "reference":
                        entries.append(dict(kind="reference", attachment=item))
                    else:
                        file_id = UUID(str(item["file_id"]))
                        if file_id in names:
                            entries.append(
                                dict(
                                    kind="image"
                                    if (item.get("content_type") or "").startswith(
                                        "image/"
                                    )
                                    else "file",
                                    filename=names[file_id],
                                    attachment=item,
                                )
                            )
                for url in dict.fromkeys(
                    re.findall(r'https?://[^\s<>"\x00-\x1f]+', row["body"], re.I)
                ):
                    entries.append(dict(kind="link", url=url.rstrip(".,;:!?)]")))
                for entry in entries:
                    if kind and entry["kind"] != kind:
                        continue
                    title = (
                        entry.get("filename")
                        or entry.get("url")
                        or entry["attachment"]["card"]["display_title"]
                    )
                    if q.strip().casefold() not in title.casefold():
                        continue
                    if skipped < offset:
                        skipped += 1
                        continue
                    if len(found) == limit:
                        return SharedPage(items=found, next_offset=offset + limit)
                    found.append(
                        SharedItem(
                            message_id=row["id"],
                            sent_by=row["sent_by"],
                            created_at=row["created_at"],
                            **entry,
                        )
                    )
        return SharedPage(items=found, next_offset=None)

    return current.transaction(actor, "communication.use", read)
