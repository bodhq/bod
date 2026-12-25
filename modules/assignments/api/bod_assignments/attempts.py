from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.service import authorize
from bod_core.domain.workflows import service
from bod_core.modules import hook_results
from bod_school.audiences import record_students
from sqlalchemy import select
from sqlmodel import Session

from .models import SchoolAssignment
from .schemas import AssignmentAttemptGradesRead
from .service import editable


def attempt_permission(actor: AccessContext) -> str:
    return next(
        (
            code
            for code in (
                "assignments.read",
                "assignments.submit",
                "assignments.write",
                "assignments.manage",
            )
            if code in actor.permissions
        ),
        "assignments.read",
    )


def assignment_attempt_grades(
    *, attempt_id: UUID, actor: AccessContext, session: Session
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.read"
    )

    def read(fresh: AccessContext) -> AssignmentAttemptGradesRead:
        attempt = current.repo.one("assignment_attempts", id=attempt_id)
        submission = current.repo.one(
            "assignment_submissions", id=attempt["submission_id"]
        )
        assignment = current.repo.one("school_assignments", id=attempt["assignment_id"])
        editor = fresh.context_type not in {"student", "parent"} and editable(
            fresh, assignment
        )
        authorize(
            submission["assignment_id"] == assignment["id"]
            and (
                editor
                or assignment["status"] in {"published", "withdrawn", "archived"}
                and submission["student_id"]
                in record_students(current.repo, fresh, assignment)
            ),
            "K pokusu nemáš přístup.",
        )
        sources = hook_results(
            "assignments.attempt_grade_links",
            current.repo,
            fresh,
            attempt_id,
            submission["student_id"],
            assignment["group_id"],
            assignment["subject_id"],
            editor,
        )
        available = bool(sources) and all(source["available"] for source in sources)
        return AssignmentAttemptGradesRead(
            attempt_id=attempt_id,
            available=available,
            grade_ids=sorted(
                {grade_id for source in sources for grade_id in source["grade_ids"]},
                key=str,
            )
            if available
            else [],
        )

    return current.transaction(actor, attempt_permission(actor), read)


def submission_attempts(
    *,
    submission_id: UUID,
    actor: AccessContext,
    session: Session,
    offset: int,
    limit: int,
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.read"
    )
    permission = attempt_permission(actor)

    def read(fresh: AccessContext) -> list[dict[str, Any]]:
        submission = current.repo.one("assignment_submissions", id=submission_id)
        assignment = current.repo.one(
            "school_assignments", id=submission["assignment_id"]
        )
        authorize(
            editable(fresh, assignment)
            or assignment["status"] in {"published", "withdrawn", "archived"}
            and submission["student_id"]
            in record_students(current.repo, fresh, assignment),
            "K pokusům nemáš přístup.",
        )
        rows = sorted(
            current.repo.rows("assignment_attempts", submission_id=submission_id),
            key=lambda row: row["number"],
        )[offset : offset + limit]
        links = current.repo.table("media_links")
        attachments: dict[UUID, list[UUID]] = {}
        for link in current.repo.db.execute(
            select(links.c.source_id, links.c.file_id)
            .where(
                links.c.source_type == "assignment_attempts",
                links.c.source_id.in_([row["id"] for row in rows]),
            )
            .order_by(links.c.created_at, links.c.id)
        ):
            attachments.setdefault(link.source_id, []).append(link.file_id)
        return [
            row | {"attachment_ids": attachments.get(row["id"], [])} for row in rows
        ]

    return current.transaction(actor, permission, read)


def submission_history(
    *,
    submission_id: UUID,
    actor: AccessContext,
    session: Session,
    offset: int,
    limit: int,
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.read"
    )
    permission = next(
        (
            p
            for p in ("assignments.read", "assignments.write", "assignments.manage")
            if p in actor.permissions
        ),
        "assignments.read",
    )

    def read(fresh: AccessContext) -> object:
        submission = current.repo.one("assignment_submissions", id=submission_id)
        assignment = current.repo.one(
            "school_assignments", id=submission["assignment_id"]
        )
        authorize(
            editable(fresh, assignment)
            or assignment["status"] in {"published", "withdrawn", "archived"}
            and submission["student_id"]
            in record_students(current.repo, fresh, assignment),
            "K historii odevzdání nemáš přístup.",
        )
        rows = sorted(
            current.repo.rows("submission_revisions", submission_id=submission_id),
            key=lambda r: (r["created_at"], str(r["id"])),
        )[offset : offset + limit]
        student = current.repo.one("people", id=submission["student_id"])
        name = (
            student["display_name"]
            or " ".join(
                part for part in (student["first_name"], student["last_name"]) if part
            )
            or student["username"]
        )
        return [
            row
            | {
                "student_id": submission["student_id"],
                "student_name": name,
                "data": {
                    "assignment_version_number": 1,
                    "workflow_status": "reviewed"
                    if row["data"].get("feedback_at")
                    else "submitted",
                }
                | row["data"],
            }
            for row in rows
        ]

    return current.transaction(actor, permission, read)
