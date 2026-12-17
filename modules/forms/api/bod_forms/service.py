from typing import Any, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import authorize, instant, require
from bod_core.domain.workflows import record_revision
from bod_core.users.models import utcnow
from sqlalchemy import or_, select

from .fields import validate_fields
from .schemas import CreateForm


def editable(actor: AccessContext, form: dict[str, Any]) -> bool:
    return (
        "forms.manage" in actor.permissions
        or "forms.write" in actor.permissions
        and form["created_by"] == actor.user.id
    )


def authorize_recipient(
    repo: DomainRepository, actor: AccessContext, version_id: UUID
) -> None:
    version = repo.one("form_versions", id=version_id)
    authorize(
        version["status"] in {"published", "closed", "archived"}
        and str(actor.person_id) in version["recipient_ids"],
        "Formulář ti není určen.",
    )


def authorize_version_manager(
    repo: DomainRepository, actor: AccessContext, version_id: UUID
) -> None:
    version = repo.one("form_versions", id=version_id)
    form = repo.one("school_forms", id=version["form_id"])
    authorize(editable(actor, form), "Formulář patří jinému autorovi.")


def view(
    row: dict[str, Any],
    form: dict[str, Any],
    actor: AccessContext,
    repo: DomainRepository,
    *,
    author: dict[str, Any] | None = None,
    own_responses: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    if author is None:
        author = repo.one("users", id=form["created_by"])
    name = (
        author["display_name"]
        or " ".join(
            part for part in (author["first_name"], author["last_name"]) if part
        )
        or author["username"]
    )
    if own_responses is None:
        own_responses = repo.rows(
            "form_responses", version_id=row["id"], responded_by=actor.user.id
        )
    responded = any(response["status"] == "submitted" for response in own_responses)
    response_open = (
        "forms.respond" in actor.permissions
        and row["status"] == "published"
        and str(actor.person_id) in row["recipient_ids"]
        and utcnow() <= instant(row["due_at"])
    )
    return row | {
        "revision": record_revision(row),
        "title": form["title"],
        "author_id": form["created_by"],
        "author_name": name,
        "can_manage": editable(actor, form),
        "has_responded": responded,
        "can_respond": response_open and not own_responses,
        "can_edit_response": response_open and responded and row["allow_response_edit"],
        "can_withdraw_response": response_open
        and responded
        and row["allow_response_withdrawal"],
    }


def validate(repo: DomainRepository, payload: CreateForm) -> None:
    require(
        payload.due_at.tzinfo is not None and instant(payload.due_at) > utcnow(),
        "Termín musí obsahovat časové pásmo a být v budoucnosti.",
        reason="form_deadline_invalid",
    )
    validate_fields(payload.fields)
    require(
        len(set(payload.recipient_ids)) == len(payload.recipient_ids),
        "Příjemce je uveden vícekrát.",
    )
    for recipient in payload.recipient_ids:
        require(repo.one("people", id=recipient)["is_active"], "Příjemce není aktivní.")


def response_view(row: dict[str, Any], repo: DomainRepository) -> dict[str, Any]:
    user = repo.one("users", id=row["responded_by"])
    name = (
        user["display_name"]
        or " ".join(part for part in (user["first_name"], user["last_name"]) if part)
        or user["username"]
    )
    return row | {"respondent_name": name, "revision": record_revision(row)}


def visible_responses_query(
    repo: DomainRepository,
    actor: AccessContext,
    form: dict[str, Any],
    version_id: UUID,
    status: Literal["submitted", "withdrawn"] | None,
    responded_by: UUID | None,
) -> Any:
    table = repo.table("form_responses")
    query = select(table).where(table.c.version_id == version_id)
    if editable(actor, form):
        query = query.where(
            or_(table.c.status == "submitted", table.c.responded_by == actor.user.id)
        )
    else:
        query = query.where(table.c.responded_by == actor.user.id)
    if status is not None:
        query = query.where(table.c.status == status)
    if responded_by is not None:
        query = query.where(table.c.responded_by == responded_by)
    return query.order_by(table.c.submitted_at, table.c.id)


def media_authorize(
    repo: DomainRepository,
    actor: AccessContext,
    source_type: str,
    source_id: UUID,
    write: bool,
) -> bool | None:
    if source_type in {"form_responses", "form_response_drafts"}:
        if write:
            return False
        rows = repo.rows(source_type, id=source_id)
        if not rows:
            return False
        response = rows[0]
        version = repo.one("form_versions", id=response["version_id"])
        form = repo.one("school_forms", id=version["form_id"])
        own = (
            response["responded_by"] == actor.user.id
            and "forms.respond" in actor.permissions
            and str(actor.person_id) in version["recipient_ids"]
            and version["status"] in {"published", "closed", "archived"}
        )
        return own or (
            source_type == "form_responses"
            and response["status"] == "submitted"
            and editable(actor, form)
        )
    if source_type not in {"school_forms", "form_versions"}:
        return None
    if source_type == "form_versions":
        if write:
            return False
        versions = repo.rows("form_versions", id=source_id)
        if not versions:
            return False
        version = versions[0]
        forms = repo.rows("school_forms", id=version["form_id"])
        if not forms:
            return False
        return editable(actor, forms[0]) or (
            "forms.read" in actor.permissions
            and version["status"] in {"published", "closed", "archived"}
            and str(actor.person_id) in version["recipient_ids"]
        )
    rows = repo.rows(source_type, id=source_id)
    if not rows:
        return False
    return (
        editable(actor, rows[0])
        or not write
        and "forms.read" in actor.permissions
        and any(
            v["status"] in {"published", "closed", "archived"}
            and str(actor.person_id) in v["recipient_ids"]
            for v in repo.rows("form_versions", form_id=source_id)
        )
    )
