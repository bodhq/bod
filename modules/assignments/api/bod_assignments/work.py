from typing import Any

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.users.models import utcnow
from sqlalchemy import and_, or_, select

from .service import within_submission_window


def work_items(
    repo: DomainRepository, actor: AccessContext, limit: int
) -> dict[str, Any]:
    if (
        actor.context_type != "student"
        or not {"assignments.read", "assignments.submit"} <= actor.permissions
    ):
        return {"provider": "assignments", "truncated": False, "items": []}
    assignments = repo.table("school_assignments")
    submissions = repo.table("assignment_submissions")
    query = (
        select(
            assignments.c.id,
            assignments.c.title,
            assignments.c.due_at,
            assignments.c.allow_late,
            submissions.c.workflow_status,
        )
        .select_from(
            assignments.outerjoin(
                submissions,
                and_(
                    submissions.c.assignment_id == assignments.c.id,
                    submissions.c.student_id == actor.person_id,
                ),
            )
        )
        .where(
            assignments.c.status == "published",
            assignments.c.recipient_ids.contains([str(actor.person_id)]),
            or_(
                submissions.c.id.is_(None), submissions.c.workflow_status == "returned"
            ),
        )
        .order_by(assignments.c.due_at, assignments.c.id)
        .limit(limit + 1)
    )
    rows = list(repo.db.execute(query).mappings())
    now = utcnow()
    return {
        "provider": "assignments",
        "truncated": len(rows) > limit,
        "items": [
            {
                "source_type": "assignment",
                "source_id": row["id"],
                "title": row["title"],
                "due_at": row["due_at"],
                "state": "returned"
                if row["workflow_status"] == "returned"
                else "missing",
                "action_available": within_submission_window(
                    row["due_at"], row["allow_late"], now
                ),
            }
            for row in rows[:limit]
        ],
    }
