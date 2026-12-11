from typing import Any
from uuid import UUID

from bod_core.access.services import AccessContext
from bod_core.domain.repository import DomainRepository


def event_types() -> set[str]:
    return {"communication.mentioned"}


def authorize(
    repo: DomainRepository, actor: AccessContext, event: dict[str, Any]
) -> bool | None:
    if event["event_type"] != "communication.mentioned":
        return None
    if (
        "communication.use" not in actor.permissions
        or event["source_type"] != "messages"
    ):
        return False
    rows = repo.rows("messages", id=UUID(event["source_id"]))
    if not rows or rows[0]["deleted_at"] is not None:
        return False
    memberships = repo.rows(
        "conversation_members",
        conversation_id=rows[0]["conversation_id"],
        user_id=actor.user.id,
    )
    return bool(memberships and memberships[0]["removed_at"] is None)
