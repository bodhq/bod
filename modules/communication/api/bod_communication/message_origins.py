from typing import Any, Literal
from uuid import UUID, uuid5

from bod_core.access.repository import AccessError
from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainRead
from bod_core.domain.workflows import service
from bod_core.modules import table_available
from pydantic import Field
from sqlalchemy import select

from .attachments import AttachmentRead, project_items
from .models import Conversation
from .projections import SourceDescription, describe_source


class MessageEventContext(SourceDescription):
    source_type: str
    source_id: UUID


class MessageOrigin(DomainRead):
    attachments: list[AttachmentRead] = Field(default_factory=list)
    kind: Literal["user", "reference", "system_post"] = "user"
    event_code: str | None = None
    acknowledgement_required: bool = False
    acknowledged: bool = False
    event_context: MessageEventContext | None = None
    system_event_pristine: bool = False


def message_origins(
    repo: DomainRepository, actor: AccessContext, identities: list[UUID]
) -> dict[UUID, dict[str, Any]]:
    if not identities:
        return {}
    identities = [UUID(str(identity)) for identity in identities]
    messages = repo.table("messages")
    states = {
        row["id"]: dict(row)
        for row in repo.db.execute(
            select(
                messages.c.id,
                messages.c.updated_at,
                messages.c.deleted_at,
                messages.c.attachment_items,
            ).where(messages.c.id.in_(identities))
        ).mappings()
    }
    references = repo.table("communication_references")
    posts = repo.table("communication_system_posts")
    reference_rows = {
        row["message_id"]: dict(row)
        for row in repo.db.execute(
            select(references).where(references.c.message_id.in_(identities))
        ).mappings()
    }
    post_rows = {
        row["message_id"]: dict(row)
        for row in repo.db.execute(
            select(posts).where(posts.c.message_id.in_(identities))
        ).mappings()
    }
    current = service(repo.db, "conversations", Conversation, "communication.use")
    links = repo.table("media_links")
    files = repo.table("media_files")
    legacy: dict[UUID, list[dict[str, Any]]] = {}
    for item in repo.db.execute(
        select(links.c.source_id, links.c.file_id, files.c.content_type)
        .join(files, files.c.id == links.c.file_id)
        .where(
            links.c.source_type == "messages",
            links.c.source_id.in_(
                [key for key, row in states.items() if not row["attachment_items"]]
            ),
        )
        .order_by(links.c.created_at, links.c.id)
    ):
        legacy.setdefault(item.source_id, []).append(
            {
                "id": str(uuid5(item.source_id, str(item.file_id))),
                "kind": "file",
                "file_id": str(item.file_id),
                "content_type": item.content_type,
            }
        )
    requested: dict[str, set[UUID]] = {}
    for key, state in states.items():
        if state["deleted_at"] is not None:
            continue
        for item in [
            *state["attachment_items"],
            reference_rows.get(key),
            post_rows.get(key),
        ]:
            if item and item.get("source_type"):
                requested.setdefault(item["source_type"], set()).add(
                    UUID(str(item["source_id"]))
                )
    sources: dict[tuple[str, UUID], dict[str, Any] | None] = {}
    for name, ids in requested.items():
        if not table_available(name):
            continue
        table = repo.table(name)
        for record in repo.db.execute(
            select(table).where(table.c.id.in_(ids))
        ).mappings():
            try:
                sources[name, record["id"]] = describe_source(
                    current, actor, name, record["id"], dict(record)
                )
            except AccessError:
                continue
    result = {}
    for identity, state in states.items():
        post = post_rows.get(identity)
        reference = reference_rows.get(identity)
        source = post or reference
        context = None
        if source and state["deleted_at"] is None:
            context = sources.get((source["source_type"], source["source_id"]))
        items = state["attachment_items"] or legacy.get(identity, [])
        if reference and not state["attachment_items"]:
            items = [
                {
                    "id": str(
                        uuid5(
                            identity,
                            f"{reference['source_type']}:{reference['source_id']}",
                        )
                    ),
                    "kind": "reference",
                    "source_type": reference["source_type"],
                    "source_id": str(reference["source_id"]),
                },
                *items,
            ]
        result[identity] = {
            "attachments": project_items(current, actor, items, sources)
            if state["deleted_at"] is None
            else [],
            "kind": "system_post" if post else "reference" if reference else "user",
            "event_code": post["event_type"] if post else None,
            "acknowledgement_required": bool(
                context and post and str(actor.user.id) in post["acknowledgement"]
            ),
            "acknowledged": bool(
                context and post and post["acknowledgement"].get(str(actor.user.id))
            ),
            "event_context": context,
            "system_event_pristine": post is not None
            and state["updated_at"] is None
            and state["deleted_at"] is None,
        }
    return result


def hidden_preview(origin: dict[str, Any]) -> bool:
    return (
        origin["kind"] in {"reference", "system_post"}
        and not origin.get("event_context")
    ) or any(
        item["kind"] == "reference" and not item["available"]
        for item in origin["attachments"]
    )
