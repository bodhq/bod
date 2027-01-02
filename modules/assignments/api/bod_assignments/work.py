from typing import Any

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.users.models import utcnow
from sqlalchemy import and_, or_, select

from .service import own_workflow_state, submission_allowed, within_submission_window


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
    drafts = repo.table("assignment_drafts")
    query = (
        select(
            assignments.c.id,
            assignments.c.title,
            assignments.c.due_at,
            assignments.c.allow_late,
            assignments.c.allow_resubmission,
            submissions.c.workflow_status,
            drafts.c.id.label("draft_id"),
        )
        .select_from(
            assignments.outerjoin(
                submissions,
                and_(
                    submissions.c.assignment_id == assignments.c.id,
                    submissions.c.student_id == actor.person_id,
                ),
            ).outerjoin(
                drafts,
                and_(
                    drafts.c.assignment_id == assignments.c.id,
                    drafts.c.student_id == actor.person_id,
                ),
            )
        )
        .where(
            assignments.c.status == "published",
            assignments.c.recipient_ids.contains([str(actor.person_id)]),
            or_(
                submissions.c.id.is_(None),
                submissions.c.workflow_status == "returned",
                drafts.c.id.is_not(None),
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
                "state": own_workflow_state(
                    row["draft_id"] is not None, row["workflow_status"]
                ),
                "action_available": submission_allowed(
                    row["workflow_status"], row["allow_resubmission"]
                )
                and within_submission_window(row["due_at"], row["allow_late"], now),
            }
            for row in rows[:limit]
        ],
    }
