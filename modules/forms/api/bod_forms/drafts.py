from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.service import authorize, instant, require
from bod_core.domain.workflows import record_revision, service
from bod_core.operations.service import execute, reject
from bod_core.users.models import utcnow
from sqlmodel import Session

from .fields import validate_submitted_answers
from .models import (
    FormResponseDraft,
    SchoolForm,
)
from .response_files import link_answer_files, validate_answer_files
from .schemas import (
    ResponseDraftRead,
    SaveResponseDraft,
)
from .service import authorize_recipient


def get_response_draft(
    *, version_id: UUID, actor: AccessContext, session: Session
) -> object:
    current = service(session, "school_forms", SchoolForm, "forms.respond")

    def read(fresh: AccessContext) -> dict[str, Any] | None:
        version = current.repo.one("form_versions", id=version_id)
        authorize(
            version["status"] in {"published", "closed", "archived"}
            and str(fresh.person_id) in version["recipient_ids"],
            "Formulář ti není určen.",
        )
        rows = current.repo.rows(
            "form_response_drafts", version_id=version_id, responded_by=fresh.user.id
        )
        return rows[0] | {"revision": record_revision(rows[0])} if rows else None

    return current.transaction(actor, "forms.respond", read)


def save_response_draft(
    *,
    version_id: UUID,
    payload: SaveResponseDraft,
    actor: AccessContext,
    session: Session,
) -> object:
    current = service(session, "school_forms", SchoolForm, "forms.respond")

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize_recipient(current.repo, fresh, version_id)

        def apply() -> dict[str, Any]:
            version = current.repo.one("form_versions", id=version_id)
            authorize(
                version["status"] == "published"
                and str(fresh.person_id) in version["recipient_ids"],
                "Formulář ti není určen.",
            )
            require(
                utcnow() <= instant(version["due_at"]), "Termín odpovědi již uplynul."
            )
            require(
                not current.repo.rows(
                    "form_responses", version_id=version_id, responded_by=fresh.user.id
                ),
                "Odpověď již byla odeslána.",
                reason="form_response_already_submitted",
            )
            validate_submitted_answers(version["fields"], payload.answers, partial=True)
            validate_answer_files(current, fresh, version["fields"], payload.answers)
            rows = current.repo.rows(
                "form_response_drafts",
                version_id=version_id,
                responded_by=fresh.user.id,
            )
            if rows:
                actual_revision = record_revision(rows[0])
                if payload.expected_revision != actual_revision:
                    reject(
                        "stale_revision",
                        "Rozepsaná odpověď se změnila.",
                        current_revision=actual_revision,
                    )
                entity = current.repo.entity(FormResponseDraft, {"id": rows[0]["id"]})
                entity.answers = payload.answers
                entity.updated_at = utcnow()
            else:
                require(
                    payload.expected_revision is None,
                    "Rozepsaná odpověď neexistuje.",
                    reason="form_draft_missing",
                )
                entity = FormResponseDraft(
                    version_id=version_id,
                    responded_by=fresh.user.id,
                    answers=payload.answers,
                )
            current.repo.add(entity)
            current.repo.flush()
            link_answer_files(
                current.repo,
                fresh,
                version["fields"],
                payload.answers,
                "form_response_drafts",
                entity.id,
            )
            row = entity.model_dump()
            current.access.repo.audit(
                fresh,
                "forms.response_draft_saved",
                "form_response_drafts",
                str(entity.id),
                before={"revision": record_revision(rows[0])} if rows else None,
                after={"version_id": str(version_id), "revision": record_revision(row)},
                operation="updated" if rows else "created",
            )
            return {"id": str(entity.id)}

        result = execute(
            current.repo, fresh, payload, "forms.response_draft", version_id, apply
        )
        draft = current.repo.one(
            "form_response_drafts",
            id=UUID(result["id"]),
            version_id=version_id,
            responded_by=fresh.user.id,
        )
        return ResponseDraftRead.model_validate(
            draft | {"revision": record_revision(draft)}
        ).model_dump(mode="json")

    return current.transaction(actor, "forms.respond", action)
