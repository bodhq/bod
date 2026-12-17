from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository


def event_types() -> set[str]:
    return {
        "forms.published",
        "forms.closed",
        "forms.deadline_extended",
        "forms.archived",
    }


def authorize(
    repo: DomainRepository, actor: AccessContext, event: dict[str, Any]
) -> bool | None:
    if event["event_type"] not in event_types():
        return None
    if event["source_type"] != "form_versions" or not (
        {"forms.read", "forms.respond", "forms.write", "forms.manage"}
        & actor.permissions
    ):
        return False
    versions = repo.rows("form_versions", id=UUID(event["source_id"]))
    return bool(
        versions
        and versions[0]["status"] in {"published", "closed", "archived"}
        and str(actor.person_id) in versions[0]["recipient_ids"]
    )
