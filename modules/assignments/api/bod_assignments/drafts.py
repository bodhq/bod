from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import authorize, instant, require
from bod_core.domain.workflows import record_revision, service
from bod_core.media.models import MediaLink
from bod_core.media.service import upload_permission
from bod_core.operations.service import execute, reject
from bod_core.users.models import utcnow
from sqlmodel import Session

from .models import (
    AssignmentDraft,
    SchoolAssignment,
)
from .schemas import (
    AssignmentDraftRead,
    SaveAssignmentDraft,
)
from .service import submission_allowed, view, within_submission_window


def draft_view(repo: DomainRepository, row: dict[str, Any]) -> dict[str, Any]:
    links = repo.rows(
        "media_links", source_type="assignment_drafts", source_id=row["id"]
    )
    return view(row) | {
        "file_ids": [
            link["file_id"]
            for link in sorted(links, key=lambda link: (link["created_at"], link["id"]))
        ]
    }


def get_draft(*, assignment_id: UUID, actor: AccessContext, session: Session) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.submit"
    )

    def read(fresh: AccessContext) -> dict[str, Any] | None:
        assignment = current.repo.one("school_assignments", id=assignment_id)
        authorize(
            fresh.context_type == "student"
            and assignment["status"] in {"published", "withdrawn", "archived"}
            and str(fresh.person_id) in assignment["recipient_ids"],
            "Úkol nebyl zadán přihlášenému žákovi.",
        )
        rows = current.repo.rows(
            "assignment_drafts", assignment_id=assignment_id, student_id=fresh.person_id
        )
        if not rows:
            return None
        return draft_view(current.repo, rows[0])

    return current.transaction(actor, "assignments.submit", read)


def save_draft(
    *,
    assignment_id: UUID,
    payload: SaveAssignmentDraft,
    actor: AccessContext,
    session: Session,
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.submit"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        assignment = current.repo.one("school_assignments", id=assignment_id)
        authorize(
            fresh.context_type == "student"
            and assignment["status"] == "published"
            and str(fresh.person_id) in assignment["recipient_ids"],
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
                within_submission_window(
                    assignment["due_at"], assignment["allow_late"], utcnow()
                ),
                "Termín odevzdání již uplynul.",
                reason="assignment_deadline_passed",
            )
            submitted = current.repo.rows(
                "assignment_submissions",
                assignment_id=assignment_id,
                student_id=fresh.person_id,
            )
            require(
                submission_allowed(
                    submitted[0]["workflow_status"] if submitted else None,
                    assignment["allow_resubmission"],
                ),
                "Opakované odevzdání není povolené.",
                reason="assignment_resubmission_disabled",
            )
            rows = current.repo.rows(
                "assignment_drafts",
                assignment_id=assignment_id,
                student_id=fresh.person_id,
            )
            if rows:
                revision = record_revision(rows[0])
                if payload.expected_revision != revision:
                    reject(
                        "stale_revision",
                        "Rozepsaná práce se změnila.",
                        current_revision=revision,
                    )
                entity = current.repo.entity(AssignmentDraft, {"id": rows[0]["id"]})
                entity.text = payload.text
                entity.updated_at = utcnow()
            else:
                require(
                    payload.expected_revision is None,
                    "Rozepsaná práce neexistuje.",
                    reason="assignment_draft_missing",
                )
                entity = AssignmentDraft(
                    assignment_id=assignment_id,
                    student_id=fresh.person_id,
                    text=payload.text,
                )
            current.repo.add(entity)
            current.repo.flush()
            links = current.repo.rows(
                "media_links", source_type="assignment_drafts", source_id=entity.id
            )
            files = [
                link["file_id"]
                for link in sorted(
                    links, key=lambda link: (link["created_at"], link["id"])
                )
            ]
            if payload.file_ids is not None and payload.file_ids != files:
                current.access.require(fresh, upload_permission(fresh))
                require(
                    len(set(payload.file_ids)) == len(payload.file_ids),
                    "Soubor je uveden vícekrát.",
                    reason="assignment_attachment_duplicate",
                )
                for identity in payload.file_ids:
                    file = current.repo.one("media_files", id=identity)
                    authorize(
                        file["uploaded_by"] == fresh.user.id
                        and (
                            identity in files
                            or instant(file["expires_at"]) > utcnow()
                            and not current.repo.rows("media_links", file_id=identity)
                        ),
                        "Soubor není dostupný pro koncept.",
                    )
                current.repo.remove_rows(
                    "media_links", source_type="assignment_drafts", source_id=entity.id
                )
                files = payload.file_ids
                for identity in files:
                    current.repo.add(
                        MediaLink(
                            file_id=identity,
                            source_type="assignment_drafts",
                            source_id=entity.id,
                            created_by=fresh.user.id,
                        )
                    )
                current.repo.flush()
            row = entity.model_dump()
            current.access.repo.audit(
                fresh,
                "assignments.draft_saved",
                "assignment_drafts",
                str(entity.id),
                before={"revision": record_revision(rows[0])} if rows else None,
                after={
                    "assignment_id": str(assignment_id),
                    "revision": record_revision(row),
                },
                operation="updated" if rows else "created",
            )
            return {"id": str(entity.id)}

        result = execute(
            current.repo, fresh, payload, "assignments.draft", assignment_id, apply
        )
        draft = current.repo.one(
            "assignment_drafts",
            id=UUID(result["id"]),
            assignment_id=assignment_id,
            student_id=fresh.person_id,
        )
        return AssignmentDraftRead.model_validate(
            draft_view(current.repo, draft)
        ).model_dump(mode="json")

    return current.transaction(actor, "assignments.submit", action)
