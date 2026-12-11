from datetime import date, datetime, timedelta
from typing import Any, Literal
from uuid import UUID, uuid5

from bod_core.access.repository import AccessError
from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.services import authorize, instant, require
from bod_core.domain.workflows import audit
from bod_core.operations.configuration import configuration
from bod_core.operations.models import OperationPlan
from bod_core.operations.service import RevisionCommand, digest, execute, reject
from bod_core.security import generate_password
from bod_core.security import get_password_hash as hash_password
from bod_core.users.models import User, utcnow
from fastapi import APIRouter, Depends, Query
from pydantic import Field, StrictBool, ValidationError, model_validator

from .domain_service import SchoolDomainService
from .group_preview import selection_revision
from .models import (
    ClassEnrollments,
    ParentAccessGrants,
    ParentStudents,
    SchoolImportIdentity,
)
from .resources import RESOURCES

router = APIRouter(
    prefix="/school/imports",
    tags=["school imports"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class ImportStudentRow(DomainInput):
    external_id: str = Field(min_length=1, max_length=200)
    username: str = Field(pattern=r"^[a-z0-9][a-z0-9_.-]{2,63}$")
    first_name: str | None = Field(default=None, max_length=100)
    last_name: str | None = Field(default=None, max_length=100)
    update_identity: StrictBool = Field(
        default=False,
        description=(
            "Výslovně povolí změnu jména již spárovaného účtu; vyžaduje users.manage."
        ),
    )
    class_id: UUID | None = None
    valid_from: date | None = None
    valid_to: date | None = None
    study_field_id: UUID | None = None
    specialization_id: UUID | None = None


class ImportParentRow(DomainInput):
    external_id: str = Field(min_length=1, max_length=200)
    username: str = Field(pattern=r"^[a-z0-9][a-z0-9_.-]{2,63}$")
    first_name: str | None = Field(default=None, max_length=100)
    last_name: str | None = Field(default=None, max_length=100)
    update_identity: StrictBool = Field(
        default=False,
        description=(
            "Výslovně povolí změnu jména již spárovaného účtu; vyžaduje users.manage."
        ),
    )


class ImportParentLinkRow(DomainInput):
    parent_external_id: str = Field(min_length=1, max_length=200)
    student_external_id: str = Field(min_length=1, max_length=200)
    school_year_id: UUID | None = None
    relationship: Literal["parent", "legal_guardian", "authorized_contact"]
    access_from: date
    access_until: date | None = None
    record_from: date | None = None
    record_to: date | None = None
    can_read: StrictBool
    can_request_excuse: StrictBool
    adult_consent: StrictBool
    grant_source: str = Field(min_length=1, max_length=1000)
    replace_grant_id: UUID | None = Field(
        default=None,
        description=(
            "Vybrané pověření k odvolání a nahrazení; ostatní zůstávají platná."
        ),
    )
    replacement_reason: str | None = Field(default=None, min_length=1, max_length=1000)

    @model_validator(mode="after")
    def replacement_fields_match(self) -> "ImportParentLinkRow":
        if (self.replace_grant_id is None) != (self.replacement_reason is None):
            raise ValueError("parent_grant_replacement_fields_required")
        return self


class ImportPreviewRequest(DomainInput):
    source: str = Field(min_length=1, max_length=100)
    rows: list[ImportStudentRow | dict[str, Any]] = Field(
        default_factory=list,
        max_length=2000,
        description=(
            "Řádky kontraktu ImportStudentRow; každá chyba je vrácena s indexem řádku."
        ),
    )
    parents: list[ImportParentRow | dict[str, Any]] = Field(
        default_factory=list, max_length=2000
    )
    parent_links: list[ImportParentLinkRow | dict[str, Any]] = Field(
        default_factory=list, max_length=2000
    )

    @model_validator(mode="after")
    def validate_total(self) -> "ImportPreviewRequest":
        if not 1 <= len(self.rows) + len(self.parents) + len(self.parent_links) <= 2000:
            raise ValueError("Import musí obsahovat 1 až 2000 řádků.")
        return self


class ImportRowIssue(DomainRead):
    row: int
    section: Literal["students", "parents", "parent_links"] = "students"
    code: str
    field: str | None = None
    message: str


class ImportIdentityUpdate(DomainRead):
    row: int
    section: Literal["students", "parents"]
    user_id: UUID
    before_first_name: str | None
    before_last_name: str | None
    after_first_name: str | None
    after_last_name: str | None


class ImportGrantReplacement(DomainRead):
    row: int
    grant_id: UUID
    parent_id: UUID
    student_id: UUID
    before: dict[str, Any]
    after: dict[str, Any]
    reason: str


class ImportPreview(DomainRead):
    ignored_source_columns: list[str] = Field(default_factory=list)
    status: str = "preview"
    id: UUID
    revision: str
    expires_at: datetime
    can_confirm: bool
    total_rows: int
    create_account_count: int
    total_parent_rows: int = 0
    create_parent_account_count: int = 0
    total_parent_links: int = 0
    identity_updates: list[ImportIdentityUpdate] = Field(default_factory=list)
    grant_replacements: list[ImportGrantReplacement] = Field(default_factory=list)
    issues: list[ImportRowIssue]


def validate_identity_update(
    current: SchoolDomainService,
    actor: AccessContext,
    row: ImportStudentRow | ImportParentRow,
    user: dict[str, Any],
    identity: UUID | None,
) -> None:
    if user["first_name"] == row.first_name and user["last_name"] == row.last_name:
        return
    require(
        row.update_identity and identity == user["id"],
        "Změna jména vyžaduje výslovný souhlas a již propojenou externí identitu.",
        reason="school_import_identity_update_requires_mapping",
    )
    current.access.require(actor, "users.manage")


def identity_updates(
    current: SchoolDomainService,
    payload: ImportPreviewRequest,
) -> list[ImportIdentityUpdate]:
    identities = {
        row["external_id"]: row["user_id"]
        for row in current.repo.rows("school_import_identities", source=payload.source)
    }
    users = {row["id"]: row for row in current.repo.rows("users")}
    result = []
    for section, rows, model in (
        ("students", payload.rows, ImportStudentRow),
        ("parents", payload.parents, ImportParentRow),
    ):
        for index, data in enumerate(rows):
            try:
                row = model.model_validate(data)
            except ValidationError:
                continue
            user = users.get(identities.get(row.external_id))
            if not row.update_identity or not user or user["username"] != row.username:
                continue
            if (
                user["first_name"] == row.first_name
                and user["last_name"] == row.last_name
            ):
                continue
            result.append(
                ImportIdentityUpdate.model_validate(
                    {
                        "row": index,
                        "section": section,
                        "user_id": user["id"],
                        "before_first_name": user["first_name"],
                        "before_last_name": user["last_name"],
                        "after_first_name": row.first_name,
                        "after_last_name": row.last_name,
                    }
                )
            )
    return result


def apply_identity_update(
    current: SchoolDomainService,
    actor: AccessContext,
    user_id: UUID,
    row: ImportStudentRow | ImportParentRow,
) -> None:
    if not row.update_identity:
        return
    user = current.repo.entity(User, {"id": user_id})
    before = {"first_name": user.first_name, "last_name": user.last_name}
    after = {"first_name": row.first_name, "last_name": row.last_name}
    if before == after:
        return
    user.first_name = row.first_name
    user.last_name = row.last_name
    user.updated_at = utcnow()
    current.repo.add(user)
    current.repo.flush()
    current.access.repo.audit(
        actor,
        "school.import_identity_updated",
        "users",
        str(user.id),
        before=before,
        after=after,
        operation="updated",
    )


def preview_rows(
    current: SchoolDomainService, payload: ImportPreviewRequest, actor: AccessContext
) -> tuple[list[ImportStudentRow], list[ImportRowIssue], int]:
    parsed = []
    issues: list[ImportRowIssue] = []
    keys: set[str] = set()
    usernames: set[str] = set()
    new_count = 0
    identities = {
        r["external_id"]: r["user_id"]
        for r in current.repo.rows("school_import_identities", source=payload.source)
    }
    users = {r["username"]: r for r in current.repo.rows("users")}
    for index, data in enumerate(payload.rows):
        try:
            row = ImportStudentRow.model_validate(data)
        except ValidationError as error:
            issues.extend(
                ImportRowIssue(
                    row=index,
                    code="invalid_field",
                    field=".".join(map(str, item["loc"])),
                    message=item["msg"],
                )
                for item in error.errors(include_input=False)
            )
            continue
        try:
            require(
                row.external_id not in keys and row.username not in usernames,
                "Identita nebo uživatelské jméno se v importu opakuje.",
            )
            keys.add(row.external_id)
            usernames.add(row.username)
            year: dict[str, Any] | None = None
            if row.class_id is None:
                require(
                    row.valid_from is None
                    and row.valid_to is None
                    and row.study_field_id is None
                    and row.specialization_id is None,
                    "Bez třídy nelze zadat období, obor ani zaměření zařazení.",
                    reason="school_import_enrollment_without_class",
                )
            else:
                require(
                    row.valid_from is not None,
                    "Zařazení do třídy vyžaduje datum začátku.",
                    reason="school_import_enrollment_start_required",
                )
                assert row.valid_from is not None
                cls = current.repo.one("classes", id=row.class_id)
                year = current.repo.one("school_years", id=cls["school_year_id"])
                current.within_year(row.valid_from, row.valid_to, year)
            for field, table in (
                ("study_field_id", "study_fields"),
                ("specialization_id", "specializations"),
            ):
                value = getattr(row, field)
                if value:
                    require(
                        current.repo.one(table, id=value)["is_active"],
                        "Přiřazovaný katalog není aktivní.",
                    )
            if row.specialization_id:
                specialization = current.repo.one(
                    "specializations", id=row.specialization_id
                )
                require(
                    specialization["study_field_id"] is None
                    or specialization["study_field_id"] == row.study_field_id,
                    "Zaměření nepatří vybranému oboru.",
                )
            user = users.get(row.username)
            identity = identities.get(row.external_id)
            require(
                not identity or user is not None and user["id"] == identity,
                "Externí identita je již propojena s jiným účtem.",
            )
            if user is None:
                current.access.require(actor, "users.manage")
                new_count += 1
            else:
                current.user_role(user["id"], "student")
                validate_identity_update(current, actor, row, user, identity)
                if year is not None:
                    assert row.valid_from is not None
                    end = row.valid_to or year["ends_on"]
                    for enrollment in current.repo.rows(
                        "class_enrollments", student_id=user["id"]
                    ):
                        from bod_core.domain.services import overlaps

                        if overlaps(
                            row.valid_from,
                            end,
                            enrollment["valid_from"],
                            enrollment["valid_to"],
                        ):
                            require(
                                enrollment["class_id"] == row.class_id
                                and enrollment["valid_from"] == row.valid_from
                                and enrollment["valid_to"] == end
                                and enrollment["study_field_id"] == row.study_field_id
                                and enrollment["specialization_id"]
                                == row.specialization_id,
                                "Zařazení se překrývá s odlišným existujícím záznamem.",
                            )
        except AccessError as error:
            issues.append(
                ImportRowIssue(row=index, code=error.code.value, message=error.message)
            )
        parsed.append(row)
    return parsed, issues, new_count


def preview_parent_rows(
    current: SchoolDomainService,
    payload: ImportPreviewRequest,
    actor: AccessContext,
    students: list[ImportStudentRow],
) -> tuple[list[ImportParentRow], list[ImportRowIssue], int]:
    if not payload.parents:
        return [], [], 0
    parsed = []
    issues: list[ImportRowIssue] = []
    keys = {row.external_id for row in students}
    usernames = {row.username for row in students}
    identities = {
        row["external_id"]: row["user_id"]
        for row in current.repo.rows("school_import_identities", source=payload.source)
    }
    users = {row["username"]: row for row in current.repo.rows("users")}
    new_count = 0
    for index, data in enumerate(payload.parents):
        try:
            row = ImportParentRow.model_validate(data)
        except ValidationError as error:
            issues.extend(
                ImportRowIssue(
                    row=index,
                    section="parents",
                    code="invalid_field",
                    field=".".join(map(str, item["loc"])),
                    message=item["msg"],
                )
                for item in error.errors(include_input=False)
            )
            continue
        try:
            require(
                row.external_id not in keys and row.username not in usernames,
                "Identita nebo uživatelské jméno se v importu opakuje.",
            )
            keys.add(row.external_id)
            usernames.add(row.username)
            user = users.get(row.username)
            identity = identities.get(row.external_id)
            require(
                not identity or user is not None and user["id"] == identity,
                "Externí identita je již propojena s jiným účtem.",
            )
            if user is None:
                current.access.require(actor, "users.manage")
                new_count += 1
            else:
                current.user_role(user["id"], "parent")
                validate_identity_update(current, actor, row, user, identity)
        except AccessError as error:
            issues.append(
                ImportRowIssue(
                    row=index,
                    section="parents",
                    code=error.code.value,
                    message=error.message,
                )
            )
        parsed.append(row)
    return parsed, issues, new_count


def import_revision(current: SchoolDomainService, *, include_parent_links: bool) -> str:
    base = selection_revision(current)
    if not include_parent_links:
        return base
    return digest(
        {
            "base": base,
            **{
                name: sorted(current.repo.rows(name), key=digest)
                for name in (
                    "parent_students",
                    "parent_access_grants",
                    "student_access_contexts",
                )
            },
        }
    )


def grant_values(row: ImportParentLinkRow) -> dict[str, Any]:
    return row.model_dump(
        exclude={
            "parent_external_id",
            "student_external_id",
            "grant_source",
            "replace_grant_id",
            "replacement_reason",
        }
    ) | {"source": row.grant_source}


def preview_parent_links(
    current: SchoolDomainService,
    payload: ImportPreviewRequest,
    students: list[ImportStudentRow],
    parents: list[ImportParentRow],
) -> tuple[list[ImportParentLinkRow], list[ImportRowIssue]]:
    if not payload.parent_links:
        return [], []
    parsed: list[ImportParentLinkRow] = []
    issues: list[ImportRowIssue] = []
    identities = {
        row["external_id"]: row["user_id"]
        for row in current.repo.rows("school_import_identities", source=payload.source)
    }
    provided: dict[str, tuple[str, UUID | None]] = {}
    for role, records in (("student", students), ("parent", parents)):
        for record in records:
            users = current.repo.rows("users", username=record.username)
            provided[record.external_id] = (role, users[0]["id"] if users else None)
    seen: set[tuple[str, str]] = set()
    for index, data in enumerate(payload.parent_links):
        try:
            row = ImportParentLinkRow.model_validate(data)
        except ValidationError as error:
            issues.extend(
                ImportRowIssue(
                    row=index,
                    section="parent_links",
                    code="invalid_field",
                    field=".".join(map(str, item["loc"])),
                    message=item["msg"],
                )
                for item in error.errors(include_input=False)
            )
            continue
        try:
            pair = (row.parent_external_id, row.student_external_id)
            require(pair not in seen, "Vazba je v importu uvedena vícekrát.")
            seen.add(pair)
            require(pair[0] != pair[1], "Rodič a žák se musí lišit.")
            resolved: list[UUID | None] = []
            for identity, role in ((pair[0], "parent"), (pair[1], "student")):
                if identity in provided:
                    provided_role, user_id = provided[identity]
                    require(
                        provided_role == role, "Externí identita má jiný typ osoby."
                    )
                else:
                    user_id = identities.get(identity)
                    require(
                        user_id is not None, "Externí identita osoby nebyla nalezena."
                    )
                if user_id is not None:
                    current.user_role(user_id, role)
                resolved.append(user_id)
            require(
                resolved[0] is None
                or resolved[1] is None
                or resolved[0] != resolved[1],
                "Rodič a žák se musí lišit.",
            )
            require(
                row.can_read and (not row.can_request_excuse or row.can_read),
                "Pověření musí povolovat čtení; omluvení vyžaduje čtení.",
            )
            require(
                row.access_until is None or row.access_from < row.access_until,
                "Neplatné období přístupu.",
            )
            require(
                row.record_from is None
                or row.record_to is None
                or row.record_from < row.record_to,
                "Neplatné období záznamů.",
            )
            if row.school_year_id:
                year = current.repo.one("school_years", id=row.school_year_id)
                require(
                    (
                        row.record_from is None
                        or year["starts_on"] <= row.record_from < year["ends_on"]
                    )
                    and (
                        row.record_to is None
                        or year["starts_on"] < row.record_to <= year["ends_on"]
                    ),
                    "Období záznamů je mimo školní rok.",
                )
            if resolved[0] is not None and resolved[1] is not None:
                existing = [
                    grant
                    for grant in current.repo.rows(
                        "parent_access_grants",
                        parent_id=resolved[0],
                        student_id=resolved[1],
                    )
                    if grant["revoked_at"] is None
                ]
                values = grant_values(row)
                if row.replace_grant_id is not None:
                    require(
                        identities.get(pair[0]) == resolved[0]
                        and identities.get(pair[1]) == resolved[1]
                        and any(
                            grant["id"] == row.replace_grant_id for grant in existing
                        ),
                        "Nahradit lze pouze platné pověření již propojených osob.",
                        reason="school_import_grant_replacement_invalid",
                    )
                else:
                    require(
                        not existing
                        or all(
                            all(grant[key] == value for key, value in values.items())
                            for grant in existing
                        ),
                        "Existující pověření se liší; nejdřív jej vyřeš samostatně.",
                    )
            else:
                require(
                    row.replace_grant_id is None,
                    "Nahradit lze pouze pověření již propojených osob.",
                    reason="school_import_grant_replacement_invalid",
                )
        except AccessError as error:
            issues.append(
                ImportRowIssue(
                    row=index,
                    section="parent_links",
                    code=error.code.value,
                    message=error.message,
                )
            )
        parsed.append(row)
    return parsed, issues


def grant_replacements(
    current: SchoolDomainService, payload: ImportPreviewRequest
) -> list[ImportGrantReplacement]:
    identities = {
        row["external_id"]: row["user_id"]
        for row in current.repo.rows("school_import_identities", source=payload.source)
    }
    result = []
    for index, data in enumerate(payload.parent_links):
        try:
            row = ImportParentLinkRow.model_validate(data)
        except ValidationError:
            continue
        if row.replace_grant_id is None or row.replacement_reason is None:
            continue
        grants = current.repo.rows("parent_access_grants", id=row.replace_grant_id)
        if not grants:
            continue
        grant = grants[0]
        if (
            grant["revoked_at"] is not None
            or identities.get(row.parent_external_id) != grant["parent_id"]
            or identities.get(row.student_external_id) != grant["student_id"]
        ):
            continue
        after = grant_values(row)
        result.append(
            ImportGrantReplacement(
                row=index,
                grant_id=grant["id"],
                parent_id=grant["parent_id"],
                student_id=grant["student_id"],
                before={key: grant[key] for key in after},
                after=after,
                reason=row.replacement_reason,
            )
        )
    return result


@router.post("/previews", response_model=ImportPreview, status_code=201)
def preview(
    payload: ImportPreviewRequest, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def action(fresh: AccessContext) -> ImportPreview:
        parsed, issues, count = preview_rows(current, payload, fresh)
        parents, parent_issues, parent_count = preview_parent_rows(
            current, payload, fresh, parsed
        )
        issues.extend(parent_issues)
        _links, link_issues = preview_parent_links(current, payload, parsed, parents)
        issues.extend(link_issues)
        updates = identity_updates(current, payload)
        replacements = grant_replacements(current, payload)
        revision = import_revision(
            current, include_parent_links=bool(payload.parent_links)
        )
        plan = OperationPlan(
            kind="school.import",
            created_by=fresh.user.id,
            revision=revision,
            data={
                "request": payload.model_dump(mode="json"),
                "issues": [i.model_dump(mode="json") for i in issues],
                "identity_updates": [item.model_dump(mode="json") for item in updates],
                "grant_replacements": [
                    item.model_dump(mode="json") for item in replacements
                ],
                "create_account_count": count,
                "create_parent_account_count": parent_count,
            },
            expires_at=utcnow() + timedelta(hours=1),
        )
        current.repo.add(plan)
        current.repo.flush()
        return ImportPreview(
            id=plan.id,
            revision=revision,
            expires_at=plan.expires_at,
            can_confirm=not issues,
            total_rows=len(payload.rows),
            create_account_count=count,
            total_parent_rows=len(payload.parents),
            create_parent_account_count=parent_count,
            total_parent_links=len(payload.parent_links),
            identity_updates=updates,
            grant_replacements=replacements,
            issues=issues,
        )

    return current.transaction(actor, "school.manage", action)


class ImportedRow(DomainRead):
    row: int
    external_id: str
    user_id: UUID
    class_enrollment_id: UUID | None
    created_account: bool
    credential_issuance_required: bool


class ImportedParent(DomainRead):
    row: int
    external_id: str
    user_id: UUID
    created_account: bool
    credential_issuance_required: bool


class ImportedParentLink(DomainRead):
    row: int
    parent_id: UUID
    student_id: UUID
    grant_id: UUID
    created_link: bool
    created_grant: bool
    replaced_grant_id: UUID | None = None


class ImportResult(DomainRead):
    plan_id: UUID
    status: str = "completed"
    rows: list[ImportedRow]
    parents: list[ImportedParent] = Field(default_factory=list)
    parent_links: list[ImportedParentLink] = Field(default_factory=list)


@router.post("/{plan_id}/confirm", response_model=ImportResult)
def confirm(
    plan_id: UUID,
    payload: RevisionCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = SchoolDomainService(
        session, next(r for r in RESOURCES if r.name == "class_enrollments")
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            plan = current.repo.entity(OperationPlan, {"id": plan_id})
            authorize(
                plan.kind == "school.import" and plan.created_by == fresh.user.id,
                "Import patří jinému uživateli.",
            )
            require(plan.status == "preview", "Import byl již potvrzen.")
            request = ImportPreviewRequest.model_validate(plan.data["request"])
            revision = import_revision(
                current, include_parent_links=bool(request.parent_links)
            )
            if (
                revision != plan.revision
                or revision != payload.expected_revision
                or instant(plan.expires_at) <= utcnow()
            ):
                reject(
                    "stale_import_preview",
                    "Podklady importu se změnily nebo náhled vypršel.",
                    current_revision=revision,
                )
            rows, issues, _count = preview_rows(current, request, fresh)
            parents, parent_issues, _parent_count = preview_parent_rows(
                current, request, fresh, rows
            )
            issues.extend(parent_issues)
            links, link_issues = preview_parent_links(current, request, rows, parents)
            issues.extend(link_issues)
            require(not issues, "Import obsahuje chyby; připrav nový náhled.")
            roles = [
                r
                for r in current.repo.rows("roles")
                if current.access.repo.role_context(r["code"]) == "student"
            ]
            default_role = next((r for r in roles if r["code"] == "student"), None)
            result = []
            for index, row in enumerate(rows):
                users = current.repo.rows("users", username=row.username)
                created = not users
                if created:
                    require(
                        default_role is not None,
                        "Není dostupná výchozí školní role žáka.",
                    )
                    user = User(
                        id=uuid5(plan_id, "user:" + row.external_id),
                        username=row.username,
                        first_name=row.first_name,
                        last_name=row.last_name,
                        hashed_password=hash_password(generate_password()),
                        locale=configuration(current.repo)["locale"],
                    )
                    current.repo.add(user)
                    current.repo.flush()
                    current.access.repo.replace_user_roles(user.id, {"student"})
                    current.access.repo.audit(
                        fresh,
                        "school.import_account_created",
                        "users",
                        str(user.id),
                        after={
                            "username": row.username,
                            "credential_issuance_required": True,
                        },
                        operation="created",
                    )
                    user_id = user.id
                else:
                    user_id = users[0]["id"]
                    apply_identity_update(current, fresh, user_id, row)
                if not current.repo.rows(
                    "school_import_identities",
                    source=request.source,
                    external_id=row.external_id,
                ):
                    current.repo.add(
                        SchoolImportIdentity(
                            source=request.source,
                            external_id=row.external_id,
                            user_id=user_id,
                        )
                    )
                enrollment_id = None
                if row.class_id is not None:
                    assert row.valid_from is not None
                    cls = current.repo.one("classes", id=row.class_id)
                    year = current.repo.one("school_years", id=cls["school_year_id"])
                    data = row.model_dump(
                        exclude={
                            "external_id",
                            "username",
                            "first_name",
                            "last_name",
                            "update_identity",
                        }
                    ) | {
                        "student_id": user_id,
                        "valid_to": row.valid_to or year["ends_on"],
                    }
                    existing = current.repo.rows(
                        "class_enrollments",
                        student_id=user_id,
                        class_id=row.class_id,
                        valid_from=row.valid_from,
                    )
                    if existing:
                        enrollment_id = existing[0]["id"]
                    else:
                        current.validate(data, None, fresh)
                        entity = ClassEnrollments.model_validate(
                            data
                            | {"id": uuid5(plan_id, "enrollment:" + row.external_id)}
                        )
                        current.repo.add(entity)
                        current.repo.flush()
                        current.after_write(entity.model_dump(), None, fresh)
                        current.audit(fresh, entity, "created", None)
                        enrollment_id = entity.id
                result.append(
                    ImportedRow(
                        row=index,
                        external_id=row.external_id,
                        user_id=user_id,
                        class_enrollment_id=enrollment_id,
                        created_account=created,
                        credential_issuance_required=created,
                    )
                )
            parent_results = []
            for index, parent_row in enumerate(parents):
                users = current.repo.rows("users", username=parent_row.username)
                created = not users
                if created:
                    require(
                        current.access.repo.role_context("parent") == "parent"
                        and bool(current.repo.rows("roles", code="parent")),
                        "Není dostupná výchozí školní role rodiče.",
                    )
                    user = User(
                        id=uuid5(plan_id, "parent:" + parent_row.external_id),
                        username=parent_row.username,
                        first_name=parent_row.first_name,
                        last_name=parent_row.last_name,
                        hashed_password=hash_password(generate_password()),
                        locale=configuration(current.repo)["locale"],
                    )
                    current.repo.add(user)
                    current.repo.flush()
                    current.access.repo.replace_user_roles(user.id, {"parent"})
                    current.access.repo.audit(
                        fresh,
                        "school.import_account_created",
                        "users",
                        str(user.id),
                        after={
                            "username": parent_row.username,
                            "credential_issuance_required": True,
                        },
                        operation="created",
                    )
                    user_id = user.id
                else:
                    user_id = users[0]["id"]
                    apply_identity_update(current, fresh, user_id, parent_row)
                if not current.repo.rows(
                    "school_import_identities",
                    source=request.source,
                    external_id=parent_row.external_id,
                ):
                    current.repo.add(
                        SchoolImportIdentity(
                            source=request.source,
                            external_id=parent_row.external_id,
                            user_id=user_id,
                        )
                    )
                parent_results.append(
                    ImportedParent(
                        row=index,
                        external_id=parent_row.external_id,
                        user_id=user_id,
                        created_account=created,
                        credential_issuance_required=created,
                    )
                )
            current.repo.flush()
            link_results = []
            link_service = SchoolDomainService(
                session,
                next(item for item in RESOURCES if item.name == "parent_students"),
            )
            for index, link in enumerate(links):
                parent_id = current.repo.one(
                    "school_import_identities",
                    source=request.source,
                    external_id=link.parent_external_id,
                )["user_id"]
                student_id = current.repo.one(
                    "school_import_identities",
                    source=request.source,
                    external_id=link.student_external_id,
                )["user_id"]
                current.user_role(parent_id, "parent")
                current.user_role(student_id, "student")
                existing_link = current.repo.rows(
                    "parent_students", parent_id=parent_id, student_id=student_id
                )
                created_link = not existing_link
                if created_link:
                    link_data = {"parent_id": parent_id, "student_id": student_id}
                    link_service.validate(link_data, None, fresh)
                    link_entity = ParentStudents.model_validate(link_data)
                    current.repo.add(link_entity)
                    current.repo.flush()
                    link_service.audit(fresh, link_entity, "created", None)
                existing_grants = [
                    grant
                    for grant in current.repo.rows(
                        "parent_access_grants",
                        parent_id=parent_id,
                        student_id=student_id,
                    )
                    if grant["revoked_at"] is None
                ]
                values = grant_values(link)
                if link.replace_grant_id is not None:
                    target_grant = next(
                        (
                            g
                            for g in existing_grants
                            if g["id"] == link.replace_grant_id
                        ),
                        None,
                    )
                    require(target_grant is not None, "Pověření již není platné.")
                    grant = current.repo.entity(
                        ParentAccessGrants, {"id": link.replace_grant_id}
                    )
                    before = grant.model_dump()
                    grant.revoked_by = fresh.user.id
                    grant.revoked_at = utcnow()
                    grant.revocation_reason = link.replacement_reason
                    current.repo.add(grant)
                    current.repo.flush()
                    audit(current, fresh, "school.parent_access_revoked", grant, before)
                    existing_grants = [
                        g for g in existing_grants if g["id"] != link.replace_grant_id
                    ]
                    existing_grants = [
                        g
                        for g in existing_grants
                        if all(g[key] == value for key, value in values.items())
                    ]
                else:
                    require(
                        not existing_grants
                        or all(
                            all(grant[key] == value for key, value in values.items())
                            for grant in existing_grants
                        ),
                        "Existující pověření se liší; nejdřív jej vyřeš samostatně.",
                    )
                created_grant = not existing_grants
                if created_grant:
                    grant_entity = ParentAccessGrants(
                        id=uuid5(
                            plan_id,
                            "parent-grant:"
                            + digest(
                                [link.parent_external_id, link.student_external_id]
                            ),
                        ),
                        parent_id=parent_id,
                        student_id=student_id,
                        **values,
                        created_by=fresh.user.id,
                    )
                    current.repo.add(grant_entity)
                    current.repo.flush()
                    audit(current, fresh, "school.parent_access_granted", grant_entity)
                    grant_id = grant_entity.id
                else:
                    grant_id = existing_grants[0]["id"]
                link_results.append(
                    ImportedParentLink(
                        row=index,
                        parent_id=parent_id,
                        student_id=student_id,
                        grant_id=grant_id,
                        created_link=created_link,
                        created_grant=created_grant,
                        replaced_grant_id=link.replace_grant_id,
                    )
                )
            plan.status = "completed"
            plan.completed_at = utcnow()
            current.repo.add(plan)
            current.access.repo.audit(
                fresh,
                "school.import_completed",
                "core_operation_plans",
                str(plan_id),
                after={
                    "row_count": len(result),
                    "parent_row_count": len(parent_results),
                    "parent_link_count": len(link_results),
                },
                operation="updated",
            )
            response = ImportResult(
                plan_id=plan_id,
                rows=result,
                parents=parent_results,
                parent_links=link_results,
            ).model_dump(mode="json")
            plan.data = plan.data | {"result": response}
            current.repo.add(plan)
            current.repo.flush()
            return response

        return execute(
            current.repo, fresh, payload, "school.import_confirm", plan_id, apply
        )

    return current.transaction(actor, "school.manage", action)


@router.get("/{plan_id}", response_model=ImportPreview)
def status(plan_id: UUID, actor: CurrentContextDep, session: SessionDep) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def read(fresh: AccessContext) -> ImportPreview:
        plan = current.repo.one("core_operation_plans", id=plan_id)
        authorize(
            plan["kind"] == "school.import" and plan["created_by"] == fresh.user.id,
            "Import není dostupný.",
        )
        return ImportPreview(
            id=plan_id,
            status=plan["status"],
            revision=plan["revision"],
            expires_at=plan["expires_at"],
            can_confirm=plan["status"] == "preview" and not plan["data"]["issues"],
            total_rows=len(plan["data"]["request"]["rows"]),
            create_account_count=plan["data"]["create_account_count"],
            total_parent_rows=len(plan["data"]["request"].get("parents", [])),
            total_parent_links=len(plan["data"]["request"].get("parent_links", [])),
            create_parent_account_count=plan["data"].get(
                "create_parent_account_count", 0
            ),
            identity_updates=plan["data"].get("identity_updates", []),
            grant_replacements=plan["data"].get("grant_replacements", []),
            issues=plan["data"]["issues"],
        )

    return current.transaction(actor, "school.manage", read)


class ImportResultPage(DomainRead):
    plan_id: UUID
    status: str
    rows: list[ImportedRow]
    total_rows: int
    offset: int
    limit: int


@router.get("/{plan_id}/result", response_model=ImportResultPage)
def result_page(
    plan_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def read(fresh: AccessContext) -> dict[str, Any]:
        plan = current.repo.one("core_operation_plans", id=plan_id)
        authorize(
            plan["kind"] == "school.import" and plan["created_by"] == fresh.user.id,
            "Import není dostupný.",
        )
        result = plan["data"].get("result", {}).get("rows", [])
        return {
            "plan_id": plan_id,
            "status": plan["status"],
            "rows": result[offset : offset + limit],
            "total_rows": len(result),
            "offset": offset,
            "limit": limit,
        }

    return current.transaction(actor, "school.manage", read)


class ParentImportResultPage(DomainRead):
    plan_id: UUID
    status: str
    parents: list[ImportedParent]
    total_rows: int
    offset: int
    limit: int


class ParentLinkImportResultPage(DomainRead):
    plan_id: UUID
    status: str
    parent_links: list[ImportedParentLink]
    total_rows: int
    offset: int
    limit: int


@router.get("/{plan_id}/parent-link-result", response_model=ParentLinkImportResultPage)
def parent_link_result_page(
    plan_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def read(fresh: AccessContext) -> dict[str, Any]:
        plan = current.repo.one("core_operation_plans", id=plan_id)
        authorize(
            plan["kind"] == "school.import" and plan["created_by"] == fresh.user.id,
            "Import není dostupný.",
        )
        result = plan["data"].get("result", {}).get("parent_links", [])
        return {
            "plan_id": plan_id,
            "status": plan["status"],
            "parent_links": result[offset : offset + limit],
            "total_rows": len(result),
            "offset": offset,
            "limit": limit,
        }

    return current.transaction(actor, "school.manage", read)


@router.get("/{plan_id}/parent-result", response_model=ParentImportResultPage)
def parent_result_page(
    plan_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def read(fresh: AccessContext) -> dict[str, Any]:
        plan = current.repo.one("core_operation_plans", id=plan_id)
        authorize(
            plan["kind"] == "school.import" and plan["created_by"] == fresh.user.id,
            "Import není dostupný.",
        )
        result = plan["data"].get("result", {}).get("parents", [])
        return {
            "plan_id": plan_id,
            "status": plan["status"],
            "parents": result[offset : offset + limit],
            "total_rows": len(result),
            "offset": offset,
            "limit": limit,
        }

    return current.transaction(actor, "school.manage", read)


class CsvImportPreview(DomainInput):
    source: str = Field(min_length=1, max_length=100)
    content: str = Field(min_length=1, max_length=4 * 1024 * 1024)
    record_type: Literal["student", "parent", "parent_link"] = "student"
    delimiter: Literal["comma", "semicolon", "tab"] = "semicolon"
    columns: dict[str, str]
    defaults: dict[str, Any] = Field(default_factory=dict)


@router.post("/csv-previews", response_model=ImportPreview, status_code=201)
def preview_csv(
    payload: CsvImportPreview, actor: CurrentContextDep, session: SessionDep
) -> object:
    import csv
    from io import StringIO

    current = SchoolDomainService(session, RESOURCES[0])
    current.access.require(actor, "school.manage")
    allowed_fields = {
        "student": set(ImportStudentRow.model_fields),
        "parent": set(ImportParentRow.model_fields),
        "parent_link": set(ImportParentLinkRow.model_fields),
    }[payload.record_type]
    require(
        set(payload.columns) | set(payload.defaults) <= allowed_fields,
        "Mapování obsahuje neznámé cílové pole.",
    )
    require(
        not set(payload.columns) & set(payload.defaults),
        "Pole má současně sloupec i výchozí hodnotu.",
    )
    rows: list[Any] = []
    try:
        reader = csv.DictReader(
            StringIO(payload.content.lstrip("\ufeff")),
            delimiter={"comma": ",", "semicolon": ";", "tab": "\t"}[payload.delimiter],
            strict=True,
        )
        headers = reader.fieldnames or []
        require(
            bool(headers) and len(headers) == len(set(headers)),
            "CSV vyžaduje unikátní hlavičku.",
        )
        require(
            set(payload.columns.values()) <= set(headers),
            "Mapovaný sloupec není v CSV.",
        )
        for record in reader:
            require(len(rows) < 2000, "Import může obsahovat nejvýše 2000 řádků.")
            data = dict(payload.defaults) | {
                target: record[source] or None
                for target, source in payload.columns.items()
            }
            if payload.record_type == "parent_link":
                for field in ("can_read", "can_request_excuse", "adult_consent"):
                    value = data.get(field)
                    if isinstance(value, str):
                        normalized = value.strip().casefold()
                        if normalized in {"true", "1", "ano"}:
                            data[field] = True
                        elif normalized in {"false", "0", "ne"}:
                            data[field] = False
            if None in record:
                data["unexpected_csv_columns"] = True
            rows.append(data)
    except csv.Error as error:
        raise AccessError("invalid_request", "CSV má neplatnou strukturu.") from error
    require(bool(rows), "CSV neobsahuje žádné datové řádky.")
    request = ImportPreviewRequest(
        source=payload.source,
        rows=rows if payload.record_type == "student" else [],
        parents=rows if payload.record_type == "parent" else [],
        parent_links=rows if payload.record_type == "parent_link" else [],
    )
    response = ImportPreview.model_validate(preview(request, actor, session))
    response.ignored_source_columns = sorted(
        set(headers) - set(payload.columns.values())
    )
    return response
