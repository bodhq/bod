import csv
from datetime import datetime
from io import StringIO
from typing import Any, Literal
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
from bod_core.operations.service import (
    IdempotentCommand,
    RevisionCommand,
    execute,
    reject,
)
from bod_core.users.models import utcnow
from fastapi import APIRouter, Depends, Query, Response
from pydantic import Field

from .models import FormResponse, FormVersion, SchoolForm

router = APIRouter(
    prefix="/forms",
    tags=["forms"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class FormField(DomainInput):
    id: str = Field(pattern=r"^[a-z][a-z0-9_]{0,63}$")
    label: str = Field(min_length=1, max_length=500)
    type: Literal["text", "choice", "boolean"]
    required: bool = True
    options: list[str] = Field(default_factory=list, max_length=100)


class CreateForm(IdempotentCommand):
    title: str = Field(min_length=1, max_length=200)
    fields: list[FormField] = Field(min_length=1, max_length=100)
    recipient_ids: list[UUID] = Field(min_length=1, max_length=10000)
    due_at: datetime


class FormVersionRead(DomainRead):
    id: UUID
    form_id: UUID
    number: int
    fields: list[FormField]
    due_at: datetime
    status: Literal["draft", "published"]
    created_at: datetime
    published_at: datetime | None
    revision: str
    title: str


def editable(actor: AccessContext, form: dict[str, Any]) -> bool:
    return (
        "forms.manage" in actor.permissions
        or "forms.write" in actor.permissions
        and form["created_by"] == actor.user.id
    )


def view(row: dict[str, Any], form: dict[str, Any]) -> dict[str, Any]:
    return row | {"revision": record_revision(row), "title": form["title"]}


def validate(repo: DomainRepository, payload: CreateForm) -> None:
    require(payload.due_at > utcnow(), "Termín musí být v budoucnosti.")
    require(
        len({f.id for f in payload.fields}) == len(payload.fields),
        "Pole formuláře musí mít unikátní identifikátory.",
    )
    for field in payload.fields:
        require(
            field.type != "choice"
            or bool(field.options)
            and len(set(field.options)) == len(field.options)
            and all(0 < len(option) <= 1000 for option in field.options),
            "Výběrové pole vyžaduje unikátní možnosti.",
        )
        require(
            field.type == "choice" or not field.options,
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
            )
            current.repo.add(version)
            current.repo.flush()
            audit(current, fresh, "forms.created", form)
            audit(current, fresh, "forms.version_created", version)
            return FormVersionRead.model_validate(
                view(version.model_dump(), form.model_dump())
            ).model_dump(mode="json")

        return execute(current.repo, fresh, payload, "forms.create", None, apply)

    return current.transaction(actor, "forms.write", action)


@router.post("/{form_id}/versions", response_model=FormVersionRead, status_code=201)
def new_version(
    form_id: UUID, payload: CreateForm, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "school_forms", SchoolForm, "forms.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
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
            )
            current.repo.add(version)
            current.repo.flush()
            audit(current, fresh, "forms.version_created", version)
            return FormVersionRead.model_validate(
                view(version.model_dump(), form)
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
            return FormVersionRead.model_validate(
                view(version.model_dump(), form)
            ).model_dump(mode="json")

        return execute(current.repo, fresh, payload, "forms.publish", version_id, apply)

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
        forms = {f["id"]: f for f in current.repo.rows("school_forms")}
        return [
            view(v, forms[v["form_id"]])
            for v in sorted(
                current.repo.rows("form_versions"),
                key=lambda r: (r["created_at"], str(r["id"])),
                reverse=True,
            )
            if editable(fresh, forms[v["form_id"]])
            or v["status"] == "published"
            and str(fresh.user.id) in v["recipient_ids"]
        ][offset : offset + limit]

    return current.transaction(actor, permission, read)


class Respond(IdempotentCommand):
    answers: dict[str, Any]


class ResponseRead(DomainRead):
    id: UUID
    version_id: UUID
    responded_by: UUID
    answers: dict[str, Any]
    submitted_at: datetime


@router.post(
    "/versions/{version_id}/responses", response_model=ResponseRead, status_code=201
)
def respond(
    version_id: UUID, payload: Respond, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "school_forms", SchoolForm, "forms.respond")

    def action(fresh: AccessContext) -> dict[str, Any]:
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
                set(payload.answers) <= {f["id"] for f in version["fields"]},
                "Odpověď obsahuje neznámé pole.",
            )
            for field in version["fields"]:
                value = payload.answers.get(field["id"])
                require(
                    not field["required"] or value is not None and value != "",
                    "Vyplň povinná pole.",
                )
                if value is None:
                    continue
                if field["type"] == "boolean":
                    require(type(value) is bool, "Pole vyžaduje ano/ne.")
                elif field["type"] == "choice":
                    require(
                        isinstance(value, str) and value in field["options"],
                        "Vyber povolenou možnost.",
                    )
                else:
                    require(
                        isinstance(value, str) and len(value) <= 10000,
                        "Text může mít nejvýše 10000 znaků.",
                    )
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
            audit(current, fresh, "forms.response_submitted", entity)
            return ResponseRead.model_validate(entity).model_dump(mode="json")

        return execute(current.repo, fresh, payload, "forms.respond", version_id, apply)

    return current.transaction(actor, "forms.respond", action)


@router.get("/versions/{version_id}/responses", response_model=list[ResponseRead])
def responses(
    version_id: UUID,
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
        version = current.repo.one("form_versions", id=version_id)
        form = current.repo.one("school_forms", id=version["form_id"])
        authorize(
            editable(fresh, form)
            or version["status"] == "published"
            and str(fresh.user.id) in version["recipient_ids"],
            "K formuláři nemáš přístup.",
        )
        return [
            r
            for r in sorted(
                current.repo.rows("form_responses", version_id=version_id),
                key=lambda r: (r["submitted_at"], str(r["id"])),
            )
            if editable(fresh, form) or r["responded_by"] == fresh.user.id
        ][offset : offset + limit]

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
    limit: int = Query(100, ge=1, le=100),
) -> Response:
    current = service(session, "school_forms", SchoolForm, "forms.write")

    def read(fresh: AccessContext) -> Response:
        version = current.repo.one("form_versions", id=version_id)
        form = current.repo.one("school_forms", id=version["form_id"])
        authorize(editable(fresh, form), "Export patří autorovi formuláře.")
        output = StringIO(newline="")
        writer = csv.writer(output)
        columns = [f["id"] for f in version["fields"]]
        writer.writerow(["response_id", "responded_by", "submitted_at", *columns])

        def safe(value: Any) -> str:
            text = str(value) if value is not None else ""
            return (
                "'" + text if text.lstrip().startswith(("=", "+", "-", "@")) else text
            )

        for row in sorted(
            current.repo.rows("form_responses", version_id=version_id),
            key=lambda r: (r["submitted_at"], str(r["id"])),
        )[offset : offset + limit]:
            writer.writerow(
                [
                    str(row["id"]),
                    str(row["responded_by"]),
                    row["submitted_at"].isoformat(),
                    *[safe(row["answers"].get(c)) for c in columns],
                ]
            )
        current.access.repo.audit(
            fresh,
            "forms.responses_exported",
            "form_versions",
            str(version_id),
            after={"offset": offset, "limit": limit},
        )
        return Response(
            content=output.getvalue(),
            media_type="text/csv; charset=utf-8",
            headers={
                "Content-Disposition": "attachment; filename=responses.csv",
                "Cache-Control": "no-store",
            },
        )

    return current.transaction(actor, "forms.write", read)


def media_authorize(
    repo: DomainRepository,
    actor: AccessContext,
    source_type: str,
    source_id: UUID,
    write: bool,
) -> bool | None:
    if source_type != "school_forms":
        return None
    rows = repo.rows(source_type, id=source_id)
    if not rows:
        return False
    return (
        editable(actor, rows[0])
        or not write
        and "forms.read" in actor.permissions
        and any(
            v["status"] == "published" and str(actor.user.id) in v["recipient_ids"]
            for v in repo.rows("form_versions", form_id=source_id)
        )
    )
