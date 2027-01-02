from datetime import datetime
from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import authorize, instant, require
from bod_core.domain.workflows import record_revision
from bod_school.audiences import record_recipient_allowed, record_students
from sqlalchemy import and_, or_, select

from .models import AssignmentVersion, SchoolAssignment


def within_submission_window(due_at: datetime, allow_late: bool, now: datetime) -> bool:
    return allow_late or now <= instant(due_at)


def submission_allowed(submission_state: str | None, allow_resubmission: bool) -> bool:
    return submission_state in (None, "returned") or allow_resubmission


def own_workflow_state(has_draft: bool, submission_state: str | None) -> str:
    return "draft" if has_draft else submission_state or "missing"


def editable(actor: AccessContext, row: dict[str, Any]) -> bool:
    return (
        "assignments.manage" in actor.permissions
        or "assignments.write" in actor.permissions
        and row["created_by"] == actor.user.id
    )


def validate_grade_attempt(
    repo: DomainRepository,
    actor: AccessContext,
    grade: dict[str, Any],
    attempt_id: UUID,
) -> bool:
    authorize(
        bool({"assignments.write", "assignments.manage"} & actor.permissions),
        "K odevzdané práci nemáš přístup.",
    )
    attempt = repo.one("assignment_attempts", id=attempt_id)
    submission = repo.one("assignment_submissions", id=attempt["submission_id"])
    assignment = repo.one("school_assignments", id=attempt["assignment_id"])
    authorize(editable(actor, assignment), "K odevzdané práci nemáš přístup.")
    require(
        submission["assignment_id"] == assignment["id"]
        and submission["student_id"] == grade["student_id"]
        and assignment["group_id"] == grade["group_id"]
        and assignment["subject_id"] == grade["subject_id"],
        "Pokus neodpovídá žákovi a výuce hodnocení.",
        reason="grade_assignment_attempt_mismatch",
    )
    return True


def view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {"revision": record_revision(row)}


def project_submissions(
    repo: DomainRepository, rows: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    if not rows:
        return []
    attempts_table = repo.table("assignment_attempts")
    links_table = repo.table("media_links")
    ids = {row["id"] for row in rows}
    latest = {row["id"]: row["attempt"] for row in rows}
    attempts = {
        row["submission_id"]: row["id"]
        for row in repo.db.execute(
            select(
                attempts_table.c.id,
                attempts_table.c.submission_id,
                attempts_table.c.number,
            ).where(attempts_table.c.submission_id.in_(ids))
        ).mappings()
        if row["number"] == latest[row["submission_id"]]
    }
    new_links: dict[UUID, list[UUID]] = {}
    legacy_links: dict[UUID, list[UUID]] = {}
    for link in repo.db.execute(
        select(
            links_table.c.source_type, links_table.c.source_id, links_table.c.file_id
        )
        .where(
            or_(
                and_(
                    links_table.c.source_type == "assignment_attempts",
                    links_table.c.source_id.in_(set(attempts.values())),
                ),
                and_(
                    links_table.c.source_type == "assignment_submissions",
                    links_table.c.source_id.in_(ids),
                ),
            )
        )
        .order_by(links_table.c.created_at, links_table.c.id)
    ).mappings():
        target = (
            new_links if link["source_type"] == "assignment_attempts" else legacy_links
        )
        target.setdefault(link["source_id"], []).append(link["file_id"])
    return [
        view(row)
        | {
            "attempt_id": attempts.get(row["id"]),
            "attachment_ids": new_links.get(attempts[row["id"]], [])
            if row["id"] in attempts
            else [],
            "legacy_attachment_ids": legacy_links.get(row["id"], []),
        }
        for row in rows
    ]


def assignment_version(
    assignment: SchoolAssignment, actor_id: UUID
) -> AssignmentVersion:
    return AssignmentVersion(
        assignment_id=assignment.id,
        number=assignment.current_version_number,
        title=assignment.title,
        instructions=assignment.instructions,
        due_at=assignment.due_at,
        allow_late=assignment.allow_late,
        allow_resubmission=assignment.allow_resubmission,
        created_by=actor_id,
    )


def media_authorize(
    repo: DomainRepository,
    actor: AccessContext,
    source_type: str,
    source_id: UUID,
    write: bool,
) -> bool | None:
    if source_type == "assignment_drafts":
        if (
            write
            or actor.context_type != "student"
            or "assignments.submit" not in actor.permissions
        ):
            return False
        drafts = repo.rows(source_type, id=source_id, student_id=actor.person_id)
        if not drafts:
            return False
        task = repo.one("school_assignments", id=drafts[0]["assignment_id"])
        return (
            task["status"] in {"published", "withdrawn", "archived"}
            and str(actor.person_id) in task["recipient_ids"]
        )
    if source_type == "activity_versions":
        from .activities.service import media_authorize as authorize_activity

        return authorize_activity(repo, actor, source_type, source_id, write)
    if source_type not in {
        "school_assignments",
        "assignment_submissions",
        "assignment_attempts",
    }:
        return None
    if (
        not {
            "assignments.read",
            "assignments.write",
            "assignments.submit",
            "assignments.manage",
        }
        & actor.permissions
    ):
        return False
    rows = repo.rows(source_type, id=source_id)
    if not rows:
        return False
    row = rows[0]
    if source_type == "assignment_attempts":
        if write:
            return False
        submission = repo.one("assignment_submissions", id=row["submission_id"])
        assignment = repo.one("school_assignments", id=submission["assignment_id"])
        return editable(actor, assignment) or (
            assignment["status"] in {"published", "withdrawn", "archived"}
            and submission["student_id"] in record_students(repo, actor, assignment)
        )
    assignment = (
        row
        if source_type == "school_assignments"
        else repo.one("school_assignments", id=row["assignment_id"])
    )
    if editable(actor, assignment):
        return True
    if assignment["status"] not in {"published", "withdrawn", "archived"}:
        return False
    if source_type == "assignment_submissions":
        if write and assignment["status"] != "published":
            return False
        return (
            row["student_id"] == actor.person_id
            if write
            else row["student_id"] in record_students(repo, actor, assignment)
        )
    return not write and record_recipient_allowed(repo, actor, assignment)
