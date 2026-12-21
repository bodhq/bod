from typing import Any, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import authorize, instant, require
from bod_core.domain.workflows import audit, check_revision, record_revision, service
from bod_core.media.models import MediaLink
from bod_core.operations.service import execute, reject
from bod_core.users.models import utcnow
from sqlalchemy import select
from sqlmodel import Session

from .fields import validate_submitted_answers
from .models import (
    FormResponse,
    FormResponseDraft,
    FormResponseRevision,
    SchoolForm,
)
from .response_files import link_answer_files, validate_answer_files
from .schemas import (
    ChangeResponse,
    Respond,
    ResponseRead,
)
from .service import (
    authorize_recipient,
    editable,
    response_view,
    visible_responses_query,
)


def own_response(
    repo: DomainRepository, actor: AccessContext, version_id: UUID, response_id: UUID
) -> dict[str, Any]:
    row = repo.one(
        "form_responses",
        id=response_id,
        version_id=version_id,
        responded_by=actor.user.id,
    )
    return ResponseRead.model_validate(response_view(row, repo)).model_dump(mode="json")


def respond(
    *, version_id: UUID, payload: Respond, actor: AccessContext, session: Session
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
            validate_submitted_answers(version["fields"], payload.answers)
            validate_answer_files(current, fresh, version["fields"], payload.answers)
            if current.repo.rows(
                "form_responses", version_id=version_id, responded_by=fresh.user.id
            ):
                reject(
                    "response_already_submitted", "Odpověď pro tuto verzi již existuje."
                )
            entity = FormResponse(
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
                "form_responses",
                entity.id,
            )
            for draft in current.repo.rows(
                "form_response_drafts",
                version_id=version_id,
                responded_by=fresh.user.id,
            ):
                for link in current.repo.rows(
                    "media_links",
                    source_type="form_response_drafts",
                    source_id=draft["id"],
                ):
                    current.repo.remove(
                        current.repo.entity(MediaLink, {"id": link["id"]})
                    )
                current.repo.remove(
                    current.repo.entity(FormResponseDraft, {"id": draft["id"]})
                )
            current.repo.flush()
            audit(current, fresh, "forms.response_submitted", entity)
            return {"id": str(entity.id)}

        result = execute(
            current.repo, fresh, payload, "forms.respond", version_id, apply
        )
        return own_response(current.repo, fresh, version_id, UUID(result["id"]))

    return current.transaction(actor, "forms.respond", action)


def response_history(
    *,
    version_id: UUID,
    response_id: UUID,
    actor: AccessContext,
    session: Session,
    offset: int,
    limit: int,
) -> object:
    current = service(session, "school_forms", SchoolForm, "forms.read")
    permission = next(
        (
            code
            for code in ("forms.read", "forms.respond", "forms.write", "forms.manage")
            if code in actor.permissions
        ),
        "forms.read",
    )

    def read(fresh: AccessContext) -> list[dict[str, Any]]:
        version = current.repo.one("form_versions", id=version_id)
        form = current.repo.one("school_forms", id=version["form_id"])
        response = current.repo.one("form_responses", id=response_id)
        authorize(
            response["version_id"] == version_id
            and (
                (editable(fresh, form) and response["status"] == "submitted")
                or (
                    response["responded_by"] == fresh.user.id
                    and str(fresh.person_id) in version["recipient_ids"]
                    and version["status"] in {"published", "closed", "archived"}
                )
            ),
            "K historii odpovědi nemáš přístup.",
        )
        rows = sorted(
            current.repo.rows("form_response_revisions", response_id=response_id),
            key=lambda row: (row["created_at"], str(row["id"])),
            reverse=True,
        )[offset : offset + limit]
        people = {
            identity: current.repo.one("users", id=identity)
            for identity in {r["changed_by"] for r in rows}
        }
        output = []
        for row in rows:
            person = people[row["changed_by"]]
            name = (
                person["display_name"]
                or " ".join(
                    part for part in (person["first_name"], person["last_name"]) if part
                )
                or person["username"]
            )
            output.append(row | {"changed_by_name": name})
        return output

    return current.transaction(actor, permission, read)


def change_response(
    *,
    version_id: UUID,
    response_id: UUID,
    payload: ChangeResponse,
    actor: AccessContext,
    session: Session,
) -> object:
    current = service(session, "school_forms", SchoolForm, "forms.respond")

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize_recipient(current.repo, fresh, version_id)
        response = current.repo.one("form_responses", id=response_id)
        authorize(
            response["version_id"] == version_id
            and response["responded_by"] == fresh.user.id,
            "Odpověď patří jinému uživateli.",
        )

        def apply() -> dict[str, Any]:
            version = current.repo.one("form_versions", id=version_id)
            entity = current.repo.entity(FormResponse, {"id": response_id})
            authorize(
                entity.version_id == version_id
                and entity.responded_by == fresh.user.id
                and str(fresh.person_id) in version["recipient_ids"],
                "Odpověď patří jinému uživateli.",
            )
            old = entity.model_dump()
            check_revision(payload, old)
            require(
                version["status"] == "published"
                and utcnow() <= instant(version["due_at"])
                and entity.status == "submitted",
                "Odpověď již nelze změnit.",
                reason="form_response_change_unavailable",
            )
            if payload.decision == "edit":
                require(
                    version["allow_response_edit"],
                    "Autor nepovolil opravu odpovědi.",
                    reason="form_response_edit_disabled",
                )
                require(
                    payload.answers is not None,
                    "Oprava musí obsahovat odpovědi.",
                    reason="form_response_answers_required",
                )
                assert payload.answers is not None
                validate_submitted_answers(version["fields"], payload.answers)
                validate_answer_files(
                    current, fresh, version["fields"], payload.answers
                )
            else:
                require(
                    version["allow_response_withdrawal"],
                    "Autor nepovolil stažení odpovědi.",
                    reason="form_response_withdrawal_disabled",
                )
                require(
                    payload.answers is None,
                    "Stažení neobsahuje nové odpovědi.",
                    reason="form_response_answers_unexpected",
                )
            current.repo.add(
                FormResponseRevision(
                    response_id=entity.id,
                    changed_by=fresh.user.id,
                    action=payload.decision,
                    data=entity.model_dump(mode="json"),
                )
            )
            if payload.decision == "edit":
                assert payload.answers is not None
                entity.answers = payload.answers
                link_answer_files(
                    current.repo,
                    fresh,
                    version["fields"],
                    payload.answers,
                    "form_responses",
                    entity.id,
                )
            else:
                entity.status = "withdrawn"
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "forms.response_changed", entity, old)
            return {"id": str(entity.id)}

        execute(
            current.repo, fresh, payload, "forms.response_change", response_id, apply
        )
        return own_response(current.repo, fresh, version_id, response_id)

    return current.transaction(actor, "forms.respond", action)


def responses(
    *,
    version_id: UUID,
    actor: AccessContext,
    session: Session,
    offset: int,
    limit: int,
    status: Literal["submitted", "withdrawn"] | None,
    responded_by: UUID | None,
) -> object:
    current = service(session, "school_forms", SchoolForm, "forms.read")
    permission = next(
        (
            p
            for p in ("forms.read", "forms.write", "forms.manage", "forms.respond")
            if p in actor.permissions
        ),
        "forms.read",
    )

    def read(fresh: AccessContext) -> object:
        version = current.repo.one("form_versions", id=version_id)
        form = current.repo.one("school_forms", id=version["form_id"])
        authorize(
            editable(fresh, form)
            or version["status"] in {"published", "closed", "archived"}
            and str(fresh.person_id) in version["recipient_ids"],
            "K formuláři nemáš přístup.",
        )
        query = visible_responses_query(
            current.repo, fresh, form, version_id, status, responded_by
        )
        visible = [
            dict(row)
            for row in current.repo.db.execute(
                query.offset(offset).limit(limit)
            ).mappings()
        ]
        users = current.repo.table("users")
        names = {}
        for person in current.repo.db.execute(
            select(
                users.c.id,
                users.c.display_name,
                users.c.first_name,
                users.c.last_name,
                users.c.username,
            ).where(users.c.id.in_({row["responded_by"] for row in visible}))
        ).mappings():
            names[person["id"]] = (
                person["display_name"]
                or " ".join(
                    part for part in (person["first_name"], person["last_name"]) if part
                )
                or person["username"]
            )
        return [
            row
            | {
                "respondent_name": names.get(row["responded_by"], ""),
                "revision": record_revision(row),
            }
            for row in visible
        ]

    return current.transaction(actor, permission, read)
