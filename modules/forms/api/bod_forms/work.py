from typing import Any

from bod_core.access.services import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.services import instant
from bod_core.users.models import utcnow
from sqlalchemy import and_, select


def work_items(
    repo: DomainRepository, actor: AccessContext, limit: int
) -> dict[str, Any]:
    if "forms.respond" not in actor.permissions:
        return {"provider": "forms", "truncated": False, "items": []}
    versions = repo.table("form_versions")
    forms = repo.table("school_forms")
    responses = repo.table("form_responses")
    query = (
        select(versions.c.id, versions.c.due_at, forms.c.title)
        .select_from(
            versions.join(forms, forms.c.id == versions.c.form_id).outerjoin(
                responses,
                and_(
                    responses.c.version_id == versions.c.id,
                    responses.c.responded_by == actor.user.id,
                ),
            )
        )
        .where(
            versions.c.status == "published",
            versions.c.recipient_ids.contains([str(actor.user.id)]),
            responses.c.id.is_(None),
        )
        .order_by(versions.c.due_at, versions.c.id)
        .limit(limit + 1)
    )
    rows = list(repo.db.execute(query).mappings())
    now = utcnow()
    return {
        "provider": "forms",
        "truncated": len(rows) > limit,
        "items": [
            {
                "source_type": "form_version",
                "source_id": row["id"],
                "title": row["title"],
                "due_at": row["due_at"],
                "state": "awaiting_response"
                if now <= instant(row["due_at"])
                else "overdue",
                "action_available": now <= instant(row["due_at"]),
            }
            for row in rows[:limit]
        ],
    }
