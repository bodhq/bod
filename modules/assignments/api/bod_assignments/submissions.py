from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.service import authorize, instant, require
from bod_core.domain.workflows import audit, check_revision, service
from bod_core.media.models import MediaLink
from bod_core.media.service import upload_permission
from bod_core.notifications.service import emit
from bod_core.operations.service import execute
from bod_core.users.models import utcnow
from bod_school.audiences import (
    record_recipient_allowed,
    record_students,
)
from sqlmodel import Session

from .models import (
    AssignmentAttempt,
    AssignmentDraft,
    AssignmentSubmission,
    SchoolAssignment,
    SubmissionRevision,
)
from .notifications import recipients as notification_recipients
from .schemas import (
    Feedback,
    SubmissionRead,
    SubmitAssignment,
)
from .service import editable, project_submissions, view, within_submission_window


def submit(
    *,
    assignment_id: UUID,
    payload: SubmitAssignment,
    actor: AccessContext,
    session: Session,
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.submit"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        current_assignment = current.repo.one("school_assignments", id=assignment_id)
        authorize(
            fresh.context_type == "student"
            and current_assignment["status"] == "published"
            and str(fresh.person_id) in current_assignment["recipient_ids"],
            "Úkol nebyl zadán přihlášenému žákovi.",
        )

        def apply() -> dict[str, Any]:
            assignment = current.repo.one("school_assignments", id=assignment_id)
            authorize(
                fresh.context_type == "student"
                and assignment["status"] == "published"
                and str(fresh.person_id) in assignment["recipient_ids"],
                "Úkol nebyl zadán přihlášenému žákovi.",
            )
            require(
                bool(payload.text.strip()) or bool(payload.file_ids),
                "Odevzdání musí obsahovat text nebo soubor.",
                reason="assignment_submission_empty",
            )
            require(
                len(set(payload.file_ids)) == len(payload.file_ids),
                "Soubor je uveden vícekrát.",
                reason="assignment_attachment_duplicate",
            )
            if payload.file_ids:
                current.access.require(fresh, upload_permission(fresh))
                for identity in payload.file_ids:
                    file = current.repo.one("media_files", id=identity)
                    authorize(
                        file["uploaded_by"] == fresh.user.id,
                        "Soubor patří jinému uživateli.",
                    )
                    authorize(
                        instant(file["expires_at"]) > utcnow()
                        or bool(current.repo.rows("media_links", file_id=identity)),
                        "Platnost dočasného souboru vypršela.",
                    )
            submitted_at = utcnow()
            require(
                within_submission_window(
                    assignment["due_at"], assignment["allow_late"], submitted_at
                ),
                "Termín odevzdání již uplynul.",
                reason="assignment_deadline_passed",
            )
            old = current.repo.rows(
                "assignment_submissions",
                assignment_id=assignment_id,
                student_id=fresh.person_id,
            )
            require(
                not old
                or assignment["allow_resubmission"]
                or old[0]["workflow_status"] == "returned",
                "Opakované odevzdání není povolené.",
            )
            entity = (
                current.repo.entity(AssignmentSubmission, {"id": old[0]["id"]})
                if old
                else AssignmentSubmission(
                    assignment_id=assignment_id,
                    student_id=fresh.person_id,
                    text=payload.text,
                )
            )
            if old:
                current.repo.add(
                    SubmissionRevision(
                        submission_id=entity.id, data=entity.model_dump(mode="json")
                    )
                )
                entity.attempt += 1
            entity.text = payload.text
            entity.submitted_at = submitted_at
            entity.late = submitted_at > instant(assignment["due_at"])
            entity.assignment_version_number = assignment["current_version_number"]
            entity.workflow_status = "submitted"
            entity.feedback = None
            entity.feedback_by = None
            entity.feedback_at = None
            current.repo.add(entity)
            current.repo.flush()
            attempt = AssignmentAttempt(
                submission_id=entity.id,
                assignment_id=assignment_id,
                number=entity.attempt,
                assignment_version_number=entity.assignment_version_number,
                text=entity.text,
                submitted_at=entity.submitted_at,
                late=entity.late,
            )
            current.repo.add(attempt)
            current.repo.flush()
            for draft in current.repo.rows(
                "assignment_drafts",
                assignment_id=assignment_id,
                student_id=fresh.person_id,
            ):
                current.repo.remove_rows(
                    "media_links",
                    source_type="assignment_drafts",
                    source_id=draft["id"],
                )
                current.repo.remove(
                    current.repo.entity(AssignmentDraft, {"id": draft["id"]})
                )
            for identity in payload.file_ids:
                link = MediaLink(
                    file_id=identity,
                    source_type="assignment_attempts",
                    source_id=attempt.id,
                    created_by=fresh.user.id,
                )
                current.repo.add(link)
                current.repo.flush()
                current.access.repo.audit(
                    fresh,
                    "media.attached",
                    "media_links",
                    str(link.id),
                    after=link.model_dump(mode="json"),
                    operation="created",
                )
            audit(
                current, fresh, "assignments.submitted", entity, old[0] if old else None
            )
            legacy = current.repo.rows(
                "media_links", source_type="assignment_submissions", source_id=entity.id
            )
            return SubmissionRead.model_validate(
                view(entity.model_dump())
                | {
                    "attempt_id": attempt.id,
                    "attachment_ids": payload.file_ids,
                    "legacy_attachment_ids": [row["file_id"] for row in legacy],
                }
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "assignments.submit", assignment_id, apply
        )

    return current.transaction(actor, "assignments.submit", action)


def submissions(
    *,
    assignment_id: UUID,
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
        assignment = current.repo.one("school_assignments", id=assignment_id)
        students = record_students(current.repo, fresh, assignment)
        authorize(
            editable(fresh, assignment)
            or assignment["status"] in {"published", "withdrawn", "archived"}
            and record_recipient_allowed(current.repo, fresh, assignment),
            "K úkolu nemáš přístup.",
        )
        rows = [
            r
            for r in sorted(
                current.repo.rows(
                    "assignment_submissions", assignment_id=assignment_id
                ),
                key=lambda r: (r["submitted_at"], str(r["id"])),
            )
            if editable(fresh, assignment) or r["student_id"] in students
        ][offset : offset + limit]
        return project_submissions(current.repo, rows)

    return current.transaction(actor, permission, read)


def return_submission(
    *, submission_id: UUID, payload: Feedback, actor: AccessContext, session: Session
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.write"
    )
    permission = (
        "assignments.write"
        if "assignments.write" in actor.permissions
        else "assignments.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        submission = current.repo.one("assignment_submissions", id=submission_id)
        authorize(
            editable(
                fresh,
                current.repo.one("school_assignments", id=submission["assignment_id"]),
            ),
            "Odevzdání patří jiné výuce.",
        )

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(AssignmentSubmission, {"id": submission_id})
            old = entity.model_dump()
            assignment = current.repo.one("school_assignments", id=entity.assignment_id)
            authorize(editable(fresh, assignment), "Odevzdání patří jiné výuce.")
            check_revision(payload, old)
            require(
                entity.workflow_status in {"submitted", "reviewed"}
                and assignment["status"] == "published",
                "Tuto práci nelze vrátit k dopracování.",
                reason="assignment_return_invalid",
            )
            returned_at = utcnow()
            require(
                within_submission_window(
                    assignment["due_at"], assignment["allow_late"], returned_at
                ),
                "Termín už uplynul. Můžeš přidat zpětnou vazbu bez žádosti o opravu.",
                reason="assignment_deadline_passed",
            )
            current.repo.add(
                SubmissionRevision(
                    submission_id=entity.id, data=entity.model_dump(mode="json")
                )
            )
            entity.feedback = payload.feedback
            entity.feedback_by = fresh.user.id
            entity.feedback_at = returned_at
            entity.workflow_status = "returned"
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "assignments.returned", entity, old)
            emit(
                current.repo,
                recipient_kind="person",
                key="assignments:returned:"
                + str(fresh.user.id)
                + ":"
                + str(payload.command_id),
                event_type="assignments.returned",
                source_type="assignment_submissions",
                source_id=str(entity.id),
                parameters={
                    "assignment_id": str(entity.assignment_id),
                    "submission_id": str(entity.id),
                },
                recipients=notification_recipients(
                    current.repo, assignment, {entity.student_id}
                ),
            )
            return SubmissionRead.model_validate(
                project_submissions(current.repo, [entity.model_dump()])[0]
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "assignments.return", submission_id, apply
        )

    return current.transaction(actor, permission, action)


def feedback(
    *, submission_id: UUID, payload: Feedback, actor: AccessContext, session: Session
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.write"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        submission = current.repo.one("assignment_submissions", id=submission_id)
        authorize(
            editable(
                fresh,
                current.repo.one("school_assignments", id=submission["assignment_id"]),
            ),
            "Odevzdání patří jiné výuce.",
        )

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(AssignmentSubmission, {"id": submission_id})
            old = entity.model_dump()
            assignment = current.repo.one("school_assignments", id=entity.assignment_id)
            authorize(editable(fresh, assignment), "Odevzdání patří jiné výuce.")
            check_revision(payload, old)
            current.repo.add(
                SubmissionRevision(
                    submission_id=entity.id, data=entity.model_dump(mode="json")
                )
            )
            entity.feedback = payload.feedback
            entity.feedback_by = fresh.user.id
            entity.feedback_at = utcnow()
            entity.workflow_status = "reviewed"
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "assignments.feedback_recorded", entity, old)
            emit(
                current.repo,
                recipient_kind="person",
                key="assignments:feedback:"
                + str(fresh.user.id)
                + ":"
                + str(payload.command_id),
                event_type="assignments.feedback",
                source_type="assignment_submissions",
                source_id=str(entity.id),
                parameters={
                    "assignment_id": str(entity.assignment_id),
                    "submission_id": str(entity.id),
                },
                recipients=notification_recipients(
                    current.repo, assignment, {entity.student_id}
                ),
            )
            return SubmissionRead.model_validate(
                project_submissions(current.repo, [entity.model_dump()])[0]
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "assignments.feedback", submission_id, apply
        )

    return current.transaction(actor, "assignments.write", action)
