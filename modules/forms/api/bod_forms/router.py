import csv
import json
from datetime import datetime
from io import StringIO
from typing import Any, ClassVar, Literal
from uuid import UUID

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.repository import DomainRepository
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.services import authorize, instant, require
from bod_core.domain.workflows import audit, check_revision, record_revision, service
from bod_core.modules import run_hooks
from bod_core.notifications.service import emit
from bod_core.operations.service import (
    IdempotentCommand,
    RevisionCommand,
    digest,
    execute,
    reject,
)
from bod_core.users.models import utcnow
from bod_school.bulk_enrollment import (
    EnrollmentTransferPreviewRequest,
    calculate_preview,
)
from bod_school.domain_service import SchoolDomainService
from bod_school.resources import RESOURCES as SCHOOL_RESOURCES
from fastapi import APIRouter, Depends, Query, Response
from pydantic import Field
from sqlalchemy import and_, false, or_, select, true

from .models import (
    FormResponse,
    FormResponseDraft,
    FormResponseRevision,
    FormVersion,
    SchoolForm,
)

router = APIRouter(
    prefix="/forms",
    tags=["forms"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class EnrollmentFormImpactRequest(EnrollmentTransferPreviewRequest):
    expected_preview_revision: str = Field(pattern=r"^[0-9a-f]{64}$")


class EnrollmentFormImpactItem(DomainRead):
    form_id: UUID
    version_id: UUID
    version_number: int
    title: str
    due_at: datetime
    matching_student_ids: list[UUID]


class EnrollmentFormImpactRead(DomainRead):
    preview_revision: str
    preview_confirmation_available: bool
    impact_revision: str = Field(
        description="Otisk výsledku; potvrzení přesunu jej samostatně neověřuje."
    )
    scope: Literal["all_forms", "own_forms"]
    matching_basis: Literal["published_recipient_snapshot"] = Field(
        default="published_recipient_snapshot",
        description=(
            "Pouze zveřejněné verze, kde je žák již uložen mezi příjemci. "
            "Z tohoto údaje nelze odvodit vazbu formuláře na třídu ani skupinu."
        ),
    )
    total: int
    offset: int
    limit: int
    forms: list[EnrollmentFormImpactItem]


@router.post("/enrollment-impact", response_model=EnrollmentFormImpactRead)
def enrollment_form_impact(
    payload: EnrollmentFormImpactRequest,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, "school_forms", SchoolForm, "forms.write")

    def read(fresh: AccessContext) -> EnrollmentFormImpactRead:
        authorize(
            bool({"forms.write", "forms.manage"} & fresh.permissions),
            "Dopad vyžaduje oprávnění k formulářům.",
        )
        request = EnrollmentTransferPreviewRequest.model_validate(
            payload.model_dump(exclude={"expected_preview_revision"})
        )
        school = SchoolDomainService(session, SCHOOL_RESOURCES[0])
        preview = calculate_preview(school, request)
        if preview.preview_revision != payload.expected_preview_revision:
            reject(
                "stale_preview",
                "Podklady se změnily; zkontroluj nový náhled přesunů.",
                expected_revision=payload.expected_preview_revision,
                current_revision=preview.preview_revision,
            )
        students = {row.student_id for row in preview.rows}
        forms = current.repo.table("school_forms")
        versions = current.repo.table("form_versions")
        query = (
            select(
                forms.c.id.label("form_id"),
                forms.c.title,
                versions.c.id.label("version_id"),
                versions.c.number,
                versions.c.due_at,
                versions.c.recipient_ids,
            )
            .select_from(forms.join(versions, versions.c.form_id == forms.c.id))
            .where(
                versions.c.status == "published",
                or_(
                    *[
                        versions.c.recipient_ids.contains([str(identity)])
                        for identity in students
                    ]
                ),
            )
        )
        if "forms.manage" not in fresh.permissions:
            query = query.where(forms.c.created_by == fresh.user.id)
        rows = current.repo.db.execute(
            query.order_by(versions.c.due_at, versions.c.id)
        ).mappings()
        impacts = [
            EnrollmentFormImpactItem(
                form_id=row["form_id"],
                version_id=row["version_id"],
                version_number=row["number"],
                title=row["title"],
                due_at=row["due_at"],
                matching_student_ids=sorted(
                    students & {UUID(identity) for identity in row["recipient_ids"]},
                    key=str,
                ),
            )
            for row in rows
        ]
        return EnrollmentFormImpactRead(
            preview_revision=preview.preview_revision,
            preview_confirmation_available=preview.confirmation_available,
            impact_revision=digest([row.model_dump(mode="json") for row in impacts]),
            scope="all_forms" if "forms.manage" in fresh.permissions else "own_forms",
            total=len(impacts),
            offset=offset,
            limit=limit,
            forms=impacts[offset : offset + limit],
        )

    return current.transaction(actor, "school.manage", read)


class FormField(DomainInput):
    id: str = Field(pattern=r"^[a-z][a-z0-9_]{0,63}$")
    label: str = Field(min_length=1, max_length=500)
    type: Literal["text", "choice", "multiple_choice", "boolean"]
    required: bool = True
    options: list[str] = Field(default_factory=list, max_length=100)


class CreateForm(IdempotentCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset(
        {"allow_response_edit", "allow_response_withdrawal"}
    )
    title: str = Field(min_length=1, max_length=200)
    fields: list[FormField] = Field(min_length=1, max_length=100)
    recipient_ids: list[UUID] = Field(min_length=1, max_length=10000)
    due_at: datetime
    allow_response_edit: bool = False
    allow_response_withdrawal: bool = False


class FormVersionRead(DomainRead):
    id: UUID
    form_id: UUID
    number: int
    fields: list[FormField]
    due_at: datetime
    status: Literal["draft", "published", "closed", "archived"]
    created_at: datetime
    published_at: datetime | None
    revision: str
    title: str
    author_id: UUID | None = None
    author_name: str = ""
    can_manage: bool = False
    can_respond: bool = False
    has_responded: bool = False
    can_edit_response: bool = False
    can_withdraw_response: bool = False
    allow_response_edit: bool = False
    allow_response_withdrawal: bool = False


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
        and str(actor.user.id) in version["recipient_ids"],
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
        and str(actor.user.id) in row["recipient_ids"]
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
    require(
        len({f.id for f in payload.fields}) == len(payload.fields),
        "Pole formuláře musí mít unikátní identifikátory.",
    )
    for field in payload.fields:
        require(
            field.type not in {"choice", "multiple_choice"}
            or bool(field.options)
            and len(set(field.options)) == len(field.options)
            and all(0 < len(option) <= 1000 for option in field.options),
            "Výběrové pole vyžaduje unikátní možnosti.",
        )
        require(
            field.type in {"choice", "multiple_choice"} or not field.options,
            "Možnosti patří jen výběrovému poli.",
        )
    require(
        len(set(payload.recipient_ids)) == len(payload.recipient_ids),
        "Příjemce je uveden vícekrát.",
    )
    for recipient in payload.recipient_ids:
        require(repo.one("users", id=recipient)["is_active"], "Příjemce není aktivní.")


@router.post("", response_model=FormVersionRead, status_code=201)
def create(
    payload: CreateForm, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "school_forms", SchoolForm, "forms.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            validate(current.repo, payload)
            form = SchoolForm(title=payload.title, created_by=fresh.user.id)
            current.repo.add(form)
            current.repo.flush()
            version = FormVersion(
                form_id=form.id,
                number=1,
                fields=[f.model_dump() for f in payload.fields],
                recipient_ids=sorted(map(str, payload.recipient_ids)),
                due_at=payload.due_at,
                allow_response_edit=payload.allow_response_edit,
                allow_response_withdrawal=payload.allow_response_withdrawal,
            )
            current.repo.add(version)
            current.repo.flush()
            audit(current, fresh, "forms.created", form)
            audit(current, fresh, "forms.version_created", version)
            return FormVersionRead.model_validate(
                view(version.model_dump(), form.model_dump(), fresh, current.repo)
            ).model_dump(mode="json")

        return execute(current.repo, fresh, payload, "forms.create", None, apply)

    return current.transaction(actor, "forms.write", action)


@router.post("/{form_id}/versions", response_model=FormVersionRead, status_code=201)
def new_version(
    form_id: UUID, payload: CreateForm, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "school_forms", SchoolForm, "forms.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(
            editable(fresh, current.repo.one("school_forms", id=form_id)),
            "Formulář patří jinému autorovi.",
        )

        def apply() -> dict[str, Any]:
            form = current.repo.one("school_forms", id=form_id)
            authorize(editable(fresh, form), "Formulář patří jinému autorovi.")
            require(
                payload.title == form["title"],
                "Název formuláře je neměnný; změň obsah nové verze.",
            )
            validate(current.repo, payload)
            number = (
                max(
                    v["number"]
                    for v in current.repo.rows("form_versions", form_id=form_id)
                )
                + 1
            )
            version = FormVersion(
                form_id=form_id,
                number=number,
                fields=[f.model_dump() for f in payload.fields],
                recipient_ids=sorted(map(str, payload.recipient_ids)),
                due_at=payload.due_at,
                allow_response_edit=payload.allow_response_edit,
                allow_response_withdrawal=payload.allow_response_withdrawal,
            )
            current.repo.add(version)
            current.repo.flush()
            audit(current, fresh, "forms.version_created", version)
            return FormVersionRead.model_validate(
                view(version.model_dump(), form, fresh, current.repo)
            ).model_dump(mode="json")

        return execute(current.repo, fresh, payload, "forms.version", form_id, apply)

    return current.transaction(actor, "forms.write", action)


@router.post("/versions/{version_id}/publish", response_model=FormVersionRead)
def publish(
    version_id: UUID,
    payload: RevisionCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "school_forms", SchoolForm, "forms.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize_version_manager(current.repo, fresh, version_id)

        def apply() -> dict[str, Any]:
            version = current.repo.entity(FormVersion, {"id": version_id})
            old = version.model_dump()
            form = current.repo.one("school_forms", id=version.form_id)
            authorize(editable(fresh, form), "Formulář patří jinému autorovi.")
            check_revision(payload, old)
            require(version.status == "draft", "Verze je již zveřejněná.")
            require(instant(version.due_at) > utcnow(), "Termín již uplynul.")
            version.status = "published"
            version.published_at = utcnow()
            current.repo.add(version)
            current.repo.flush()
            audit(current, fresh, "forms.published", version, old)
            emit(
                current.repo,
                key="forms:published:" + str(version.id),
                event_type="forms.published",
                source_type="form_versions",
                source_id=str(version.id),
                parameters={"version_id": str(version.id)},
                recipients={UUID(identity) for identity in version.recipient_ids},
            )
            run_hooks(
                "communication.context_published",
                current.repo,
                fresh,
                "form_versions",
                version.id,
            )
            return FormVersionRead.model_validate(
                view(version.model_dump(), form, fresh, current.repo)
            ).model_dump(mode="json")

        return execute(current.repo, fresh, payload, "forms.publish", version_id, apply)

    return current.transaction(actor, "forms.write", action)


class UpdateDraft(RevisionCommand):
    fields: list[FormField] = Field(min_length=1, max_length=100)
    recipient_ids: list[UUID] = Field(min_length=1, max_length=10000)
    due_at: datetime
    allow_response_edit: bool = False
    allow_response_withdrawal: bool = False


class ManageVersion(RevisionCommand):
    decision: Literal["close", "extend", "archive"]
    reason: str = Field(min_length=1, max_length=10000)
    due_at: datetime | None = None


@router.post("/versions/{version_id}/lifecycle", response_model=FormVersionRead)
def manage_version(
    version_id: UUID,
    payload: ManageVersion,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "school_forms", SchoolForm, "forms.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize_version_manager(current.repo, fresh, version_id)

        def apply() -> dict[str, Any]:
            version = current.repo.entity(FormVersion, {"id": version_id})
            old = version.model_dump()
            form = current.repo.one("school_forms", id=version.form_id)
            authorize(editable(fresh, form), "Formulář patří jinému autorovi.")
            check_revision(payload, old)
            if payload.decision == "close":
                require(
                    version.status == "published",
                    "Ukončit lze jen zveřejněnou verzi.",
                    reason="form_close_invalid",
                )
                require(
                    payload.due_at is None,
                    "Termín se při ukončení nemění.",
                    reason="form_deadline_unexpected",
                )
                version.status = "closed"
            elif payload.decision == "extend":
                require(
                    version.status in {"published", "closed"},
                    "Tuto verzi nelze prodloužit.",
                    reason="form_extend_invalid",
                )
                require(
                    payload.due_at is not None
                    and payload.due_at.tzinfo is not None
                    and instant(payload.due_at)
                    > max(utcnow(), instant(version.due_at)),
                    "Nový termín musí být pozdější a v budoucnosti.",
                    reason="form_deadline_invalid",
                )
                assert payload.due_at is not None
                version.due_at = payload.due_at
                version.status = "published"
            else:
                require(
                    version.status in {"published", "closed"},
                    "Archivovat lze jen zveřejněnou nebo uzavřenou verzi.",
                    reason="form_archive_invalid",
                )
                require(
                    payload.due_at is None,
                    "Termín se při archivaci nemění.",
                    reason="form_deadline_unexpected",
                )
                version.status = "archived"
            current.repo.add(version)
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "forms.version_lifecycle_changed",
                "form_versions",
                str(version.id),
                before={
                    "status": old["status"],
                    "due_at": instant(old["due_at"]).isoformat(),
                },
                after={
                    "status": version.status,
                    "due_at": instant(version.due_at).isoformat(),
                    "reason": payload.reason,
                },
                operation="updated",
            )
            event_type = {
                "close": "forms.closed",
                "extend": "forms.deadline_extended",
                "archive": "forms.archived",
            }[payload.decision]
            emit(
                current.repo,
                key="forms:lifecycle:"
                + str(fresh.user.id)
                + ":"
                + str(payload.command_id),
                event_type=event_type,
                source_type="form_versions",
                source_id=str(version.id),
                parameters={"version_id": str(version.id)},
                recipients={UUID(identity) for identity in version.recipient_ids},
            )
            return FormVersionRead.model_validate(
                view(version.model_dump(), form, fresh, current.repo)
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "forms.lifecycle", version_id, apply
        )

    return current.transaction(actor, "forms.write", action)


@router.patch("/versions/{version_id}", response_model=FormVersionRead)
def update_draft(
    version_id: UUID,
    payload: UpdateDraft,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "school_forms", SchoolForm, "forms.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize_version_manager(current.repo, fresh, version_id)

        def apply() -> dict[str, Any]:
            version = current.repo.entity(FormVersion, {"id": version_id})
            old = version.model_dump()
            form = current.repo.one("school_forms", id=version.form_id)
            authorize(editable(fresh, form), "Formulář patří jinému autorovi.")
            check_revision(payload, old)
            require(
                version.status == "draft",
                "Zveřejněné otázky lze změnit pouze novou verzí.",
                reason="form_version_not_draft",
            )
            validate(
                current.repo,
                CreateForm(
                    command_id=payload.command_id,
                    title=form["title"],
                    fields=payload.fields,
                    recipient_ids=payload.recipient_ids,
                    due_at=payload.due_at,
                ),
            )
            version.fields = [field.model_dump() for field in payload.fields]
            version.recipient_ids = sorted(map(str, payload.recipient_ids))
            version.due_at = payload.due_at
            version.allow_response_edit = payload.allow_response_edit
            version.allow_response_withdrawal = payload.allow_response_withdrawal
            current.repo.add(version)
            current.repo.flush()
            audit(current, fresh, "forms.draft_updated", version, old)
            return FormVersionRead.model_validate(
                view(version.model_dump(), form, fresh, current.repo)
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "forms.draft_update", version_id, apply
        )

    return current.transaction(actor, "forms.write", action)


@router.get("", response_model=list[FormVersionRead])
def forms(
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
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
        versions = current.repo.table("form_versions")
        forms = current.repo.table("school_forms")
        manager_scope = (
            true()
            if "forms.manage" in fresh.permissions
            else forms.c.created_by == fresh.user.id
            if "forms.write" in fresh.permissions
            else false()
        )
        query = (
            select(
                *versions.c,
                forms.c.title.label("form_title"),
                forms.c.created_by.label("form_author_id"),
            )
            .select_from(versions.join(forms, forms.c.id == versions.c.form_id))
            .where(
                or_(
                    manager_scope,
                    and_(
                        versions.c.status.in_(["published", "closed", "archived"]),
                        versions.c.recipient_ids.contains([str(fresh.user.id)]),
                    ),
                )
            )
            .order_by(versions.c.created_at.desc(), versions.c.id.desc())
            .offset(offset)
            .limit(limit)
        )
        visible = [dict(row) for row in current.repo.db.execute(query).mappings()]
        if not visible:
            return []
        users = current.repo.table("users")
        authors = {
            row["id"]: dict(row)
            for row in current.repo.db.execute(
                select(
                    users.c.id,
                    users.c.display_name,
                    users.c.first_name,
                    users.c.last_name,
                    users.c.username,
                ).where(users.c.id.in_({row["form_author_id"] for row in visible}))
            ).mappings()
        }
        responses = current.repo.table("form_responses")
        own_by_version: dict[UUID, list[dict[str, Any]]] = {}
        for response in current.repo.db.execute(
            select(responses).where(
                responses.c.version_id.in_({row["id"] for row in visible}),
                responses.c.responded_by == fresh.user.id,
            )
        ).mappings():
            own_by_version.setdefault(response["version_id"], []).append(dict(response))
        return [
            view(
                {
                    key: value
                    for key, value in row.items()
                    if key not in {"form_title", "form_author_id"}
                },
                {"title": row["form_title"], "created_by": row["form_author_id"]},
                fresh,
                current.repo,
                author=authors[row["form_author_id"]],
                own_responses=own_by_version.get(row["id"], []),
            )
            for row in visible
        ]

    return current.transaction(actor, permission, read)


class Respond(IdempotentCommand):
    answers: dict[str, Any]


class SaveResponseDraft(IdempotentCommand):
    answers: dict[str, Any]
    expected_revision: str | None = Field(default=None, max_length=128)


class ResponseDraftRead(DomainRead):
    id: UUID
    version_id: UUID
    answers: dict[str, Any]
    updated_at: datetime
    revision: str


@router.get(
    "/versions/{version_id}/response-draft", response_model=ResponseDraftRead | None
)
def get_response_draft(
    version_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "school_forms", SchoolForm, "forms.respond")

    def read(fresh: AccessContext) -> dict[str, Any] | None:
        version = current.repo.one("form_versions", id=version_id)
        authorize(
            version["status"] in {"published", "closed", "archived"}
            and str(fresh.user.id) in version["recipient_ids"],
            "Formulář ti není určen.",
        )
        rows = current.repo.rows(
            "form_response_drafts", version_id=version_id, responded_by=fresh.user.id
        )
        return rows[0] | {"revision": record_revision(rows[0])} if rows else None

    return current.transaction(actor, "forms.respond", read)


@router.put("/versions/{version_id}/response-draft", response_model=ResponseDraftRead)
def save_response_draft(
    version_id: UUID,
    payload: SaveResponseDraft,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "school_forms", SchoolForm, "forms.respond")

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize_recipient(current.repo, fresh, version_id)

        def apply() -> dict[str, Any]:
            version = current.repo.one("form_versions", id=version_id)
            authorize(
                version["status"] == "published"
                and str(fresh.user.id) in version["recipient_ids"],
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
            return ResponseDraftRead.model_validate(
                row | {"revision": record_revision(row)}
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "forms.response_draft", version_id, apply
        )

    return current.transaction(actor, "forms.respond", action)


class ResponseRead(DomainRead):
    id: UUID
    version_id: UUID
    responded_by: UUID
    respondent_name: str = ""
    answers: dict[str, Any]
    submitted_at: datetime
    status: Literal["submitted", "withdrawn"] = "submitted"
    revision: str | None = None


class MissingRespondent(DomainRead):
    id: UUID
    name: str | None


class FormProgress(DomainRead):
    expected_count: int
    submitted_count: int
    missing_count: int
    matched_count: int
    offset: int
    limit: int
    missing: list[MissingRespondent]


@router.get("/versions/{version_id}/progress", response_model=FormProgress)
def progress(
    version_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    q: str = Query("", max_length=100),
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
) -> object:
    current = service(session, "school_forms", SchoolForm, "forms.write")
    permission = "forms.write" if "forms.write" in actor.permissions else "forms.manage"

    def read(fresh: AccessContext) -> FormProgress:
        version = current.repo.one("form_versions", id=version_id)
        form = current.repo.one("school_forms", id=version["form_id"])
        authorize(editable(fresh, form), "Přehled patří autorovi formuláře.")
        expected = {UUID(identity) for identity in version["recipient_ids"]}
        response_rows = current.repo.rows("form_responses", version_id=version_id)
        submitted = {
            row["responded_by"] for row in response_rows if row["status"] == "submitted"
        } & expected
        missing_ids = expected - submitted
        users = current.repo.table("users")
        people = current.repo.db.execute(
            select(
                users.c.id,
                users.c.display_name,
                users.c.first_name,
                users.c.last_name,
                users.c.username,
            ).where(users.c.id.in_(missing_ids))
        ).mappings()
        names = {
            person["id"]: person["display_name"]
            or " ".join(
                part for part in (person["first_name"], person["last_name"]) if part
            )
            or person["username"]
            for person in people
        }
        missing = [
            MissingRespondent(id=identity, name=names.get(identity))
            for identity in missing_ids
            if not q.strip()
            or q.strip().casefold() in (names.get(identity) or "").casefold()
        ]
        missing.sort(key=lambda row: (row.name or "", str(row.id)))
        return FormProgress(
            expected_count=len(expected),
            submitted_count=len(submitted),
            missing_count=len(missing_ids),
            matched_count=len(missing),
            offset=offset,
            limit=limit,
            missing=missing[offset : offset + limit],
        )

    return current.transaction(actor, permission, read)


def response_view(row: dict[str, Any], repo: DomainRepository) -> dict[str, Any]:
    user = repo.one("users", id=row["responded_by"])
    name = (
        user["display_name"]
        or " ".join(part for part in (user["first_name"], user["last_name"]) if part)
        or user["username"]
    )
    return row | {"respondent_name": name, "revision": record_revision(row)}


def validate_submitted_answers(
    fields: list[dict[str, Any]], answers: dict[str, Any], *, partial: bool = False
) -> None:
    require(
        set(answers) <= {field["id"] for field in fields},
        "Odpověď obsahuje neznámé pole.",
        reason="form_answer_unknown_field",
    )
    for field in fields:
        value = answers.get(field["id"])
        if partial and (value is None or value == "" or value == []):
            continue
        require(
            not field["required"] or value is not None and value != "" and value != [],
            "Vyplň povinná pole.",
            reason="form_answer_required",
            context={"field_id": field["id"]},
        )
        if value is None:
            continue
        if field["type"] == "boolean":
            require(
                type(value) is bool,
                "Pole vyžaduje ano/ne.",
                reason="form_answer_boolean_required",
                context={"field_id": field["id"]},
            )
        elif field["type"] == "choice":
            require(
                isinstance(value, str) and value in field["options"],
                "Vyber povolenou možnost.",
                reason="form_answer_choice_invalid",
                context={"field_id": field["id"]},
            )
        elif field["type"] == "multiple_choice":
            require(
                isinstance(value, list)
                and all(isinstance(item, str) for item in value)
                and len(value) == len(set(value))
                and all(item in field["options"] for item in value),
                "Vyber pouze různé povolené možnosti.",
                reason="form_answer_multiple_choice_invalid",
                context={"field_id": field["id"]},
            )
        else:
            require(
                isinstance(value, str) and len(value) <= 10000,
                "Text může mít nejvýše 10000 znaků.",
                reason="form_answer_text_invalid",
                context={"field_id": field["id"], "max_length": 10000},
            )


@router.post(
    "/versions/{version_id}/responses", response_model=ResponseRead, status_code=201
)
def respond(
    version_id: UUID, payload: Respond, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "school_forms", SchoolForm, "forms.respond")

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize_recipient(current.repo, fresh, version_id)

        def apply() -> dict[str, Any]:
            version = current.repo.one("form_versions", id=version_id)
            authorize(
                version["status"] == "published"
                and str(fresh.user.id) in version["recipient_ids"],
                "Formulář ti není určen.",
            )
            require(
                utcnow() <= instant(version["due_at"]), "Termín odpovědi již uplynul."
            )
            validate_submitted_answers(version["fields"], payload.answers)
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
            for draft in current.repo.rows(
                "form_response_drafts",
                version_id=version_id,
                responded_by=fresh.user.id,
            ):
                current.repo.remove(
                    current.repo.entity(FormResponseDraft, {"id": draft["id"]})
                )
            current.repo.flush()
            audit(current, fresh, "forms.response_submitted", entity)
            return ResponseRead.model_validate(
                response_view(entity.model_dump(), current.repo)
            ).model_dump(mode="json")

        return execute(current.repo, fresh, payload, "forms.respond", version_id, apply)

    return current.transaction(actor, "forms.respond", action)


class ChangeResponse(RevisionCommand):
    decision: Literal["edit", "withdraw"]
    answers: dict[str, Any] | None = None


class ResponseRevisionRead(DomainRead):
    id: UUID
    response_id: UUID
    changed_by: UUID
    changed_by_name: str
    action: Literal["edit", "withdraw"]
    data: dict[str, Any]
    created_at: datetime


@router.get(
    "/versions/{version_id}/responses/{response_id}/history",
    response_model=list[ResponseRevisionRead],
)
def response_history(
    version_id: UUID,
    response_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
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
                    and str(fresh.user.id) in version["recipient_ids"]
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


@router.post(
    "/versions/{version_id}/responses/{response_id}/change", response_model=ResponseRead
)
def change_response(
    version_id: UUID,
    response_id: UUID,
    payload: ChangeResponse,
    actor: CurrentContextDep,
    session: SessionDep,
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
                and str(fresh.user.id) in version["recipient_ids"],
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
            else:
                entity.status = "withdrawn"
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "forms.response_changed", entity, old)
            return ResponseRead.model_validate(
                response_view(entity.model_dump(), current.repo)
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "forms.response_change", response_id, apply
        )

    return current.transaction(actor, "forms.respond", action)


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


@router.get("/versions/{version_id}/responses", response_model=list[ResponseRead])
def responses(
    version_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    status: Literal["submitted", "withdrawn"] | None = None,
    responded_by: UUID | None = None,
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
            and str(fresh.user.id) in version["recipient_ids"],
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


@router.get(
    "/versions/{version_id}/export",
    response_class=Response,
    responses={200: {"content": {"text/csv": {"schema": {"type": "string"}}}}},
)
def export(
    version_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int | None = Query(None, ge=1, le=100),
    status: Literal["submitted", "withdrawn"] | None = None,
    responded_by: UUID | None = None,
) -> Response:
    current = service(session, "school_forms", SchoolForm, "forms.write")
    permission = "forms.write" if "forms.write" in actor.permissions else "forms.manage"

    def read(fresh: AccessContext) -> Response:
        version = current.repo.one("form_versions", id=version_id)
        form = current.repo.one("school_forms", id=version["form_id"])
        authorize(editable(fresh, form), "Export patří autorovi formuláře.")
        output = StringIO(newline="")
        writer = csv.writer(output)
        columns = [f["id"] for f in version["fields"]]
        writer.writerow(
            ["response_id", "responded_by", "submitted_at", "status", *columns]
        )

        def safe(value: Any) -> str:
            text = (
                json.dumps(value, ensure_ascii=False)
                if isinstance(value, list)
                else str(value)
                if value is not None
                else ""
            )
            return (
                "'" + text if text.lstrip().startswith(("=", "+", "-", "@")) else text
            )

        query = visible_responses_query(
            current.repo, fresh, form, version_id, status, responded_by
        ).offset(offset)
        if limit is not None:
            query = query.limit(limit)
        count = 0
        for row in current.repo.db.execute(query).mappings():
            writer.writerow(
                [
                    str(row["id"]),
                    str(row["responded_by"]),
                    row["submitted_at"].isoformat(),
                    row["status"],
                    *[safe(row["answers"].get(c)) for c in columns],
                ]
            )
            count += 1
        current.access.repo.audit(
            fresh,
            "forms.responses_exported",
            "form_versions",
            str(version_id),
            after={
                "offset": offset,
                "limit": limit,
                "status": status,
                "responded_by": str(responded_by) if responded_by else None,
                "count": count,
            },
        )
        return Response(
            content=output.getvalue(),
            media_type="text/csv; charset=utf-8",
            headers={
                "Content-Disposition": "attachment; filename=responses.csv",
                "Cache-Control": "no-store",
            },
        )

    return current.transaction(actor, permission, read)


def media_authorize(
    repo: DomainRepository,
    actor: AccessContext,
    source_type: str,
    source_id: UUID,
    write: bool,
) -> bool | None:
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
            and str(actor.user.id) in version["recipient_ids"]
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
            and str(actor.user.id) in v["recipient_ids"]
            for v in repo.rows("form_versions", form_id=source_id)
        )
    )
