from datetime import date, datetime, timedelta
from typing import Any, Literal
from uuid import UUID, uuid5

from bod_core.access.repository import AccessError
from bod_core.access.service import AccessContext
from bod_core.config import settings
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import require
from bod_core.domain.workflows import audit
from bod_core.modules import hook_results
from bod_core.operations.configuration import configuration
from bod_core.operations.models import OperationPlan
from bod_core.operations.service import digest, preview_validation
from bod_core.security import DUMMY_PASSWORD_HASH, generate_password
from bod_core.security import get_password_hash as hash_password
from bod_core.users.models import User, utcnow
from pydantic import Field, StrictBool, ValidationError, model_validator
from sqlalchemy import insert, update

from .group_preview import selection_revision
from .models import (
    ClassEnrollments,
    ParentAccessGrants,
    ParentStudents,
    SchoolImportIdentity,
)
from .people import ImportedPerson, RecordImportRow
from .resources import RESOURCES
from .service import SchoolDomainService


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
    mode: Literal["accounts", "records"] = "accounts"
    records: list[RecordImportRow | dict[str, Any]] = Field(
        default_factory=list, max_length=2000
    )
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
        if self.mode == "records" and (self.rows or self.parents):
            raise ValueError("record_import_use_records")
        if self.mode == "accounts" and self.records:
            raise ValueError("account_import_use_rows")
        if (
            not 1
            <= len(self.rows)
            + len(self.parents)
            + len(self.parent_links)
            + len(self.records)
            <= 2000
        ):
            raise ValueError("Import musí obsahovat 1 až 2000 řádků.")
        return self


class ImportIssueContext(DomainRead):
    action: Literal["correct_field", "resolve_conflict"] = "correct_field"
    role: Literal["student", "teacher", "employee", "contact", "parent"] | None = None


class ImportRowIssue(DomainRead):
    reason: str = "invalid_field"

    @model_validator(mode="after")
    def classify(self) -> "ImportRowIssue":
        if self.reason == "invalid_field" and self.code != "invalid_field":
            self.reason = self.code
            self.context.action = "resolve_conflict"
        return self

    context: ImportIssueContext = Field(default_factory=ImportIssueContext)
    row: int
    section: Literal["students", "parents", "parent_links", "records"] = "students"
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


class ImportValidationIssue(DomainRead):
    code: str
    reason: str
    context: dict[str, Any]


class ImportChanges(DomainRead):
    added: int
    changed: int
    skipped: int
    unresolved: int


class ImportPreview(DomainRead):
    changes: ImportChanges | None = None
    mode: Literal["accounts", "records"] = "accounts"
    create_person_count: int = 0
    validation_issues: list[ImportValidationIssue] = Field(default_factory=list)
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
        row["external_id"]: row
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
            identity = identities.get(row.external_id)
            if not row.update_identity or not identity:
                continue
            user = users.get(identity["user_id"])
            if (
                not user
                or user["username"] != row.username
                or user["person_id"] != identity["person_id"]
            ):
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
    *,
    validation_only: bool = False,
) -> None:
    if not row.update_identity:
        return
    user = current.repo.entity(User, {"id": user_id})
    before = {"first_name": user.first_name, "last_name": user.last_name}
    after = {"first_name": row.first_name, "last_name": row.last_name}
    if before == after:
        return
    if validation_only:
        table = current.repo.table("users")
        current.repo.db.execute(
            update(table).where(table.c.id == user_id).values(**after)
        )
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


def mapped_account(
    identity: dict[str, Any] | None, user: dict[str, Any] | None
) -> UUID | None:
    if identity is None:
        return None
    require(
        user is not None
        and identity["user_id"] == user["id"]
        and identity["person_id"] == user["person_id"],
        "Externí identita neodpovídá účtu a jeho evidenční osobě.",
        reason="school_import_account_identity_mismatch",
    )
    account_id: UUID = identity["user_id"]
    return account_id


def preview_rows(
    current: SchoolDomainService, payload: ImportPreviewRequest, actor: AccessContext
) -> tuple[list[ImportStudentRow], list[ImportRowIssue], int]:
    parsed = []
    issues: list[ImportRowIssue] = []
    keys: set[str] = set()
    usernames: set[str] = set()
    new_count = 0
    identities = {
        r["external_id"]: r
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
                reason="import_external_id_duplicate"
                if row.external_id in keys
                else "import_username_duplicate",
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
            identity = mapped_account(identities.get(row.external_id), user)
            if user is None:
                current.access.require(actor, "users.manage")
                new_count += 1
            else:
                current.user_role(user["person_id"], "student")
                validate_identity_update(current, actor, row, user, identity)
                if year is not None:
                    assert row.valid_from is not None
                    end = row.valid_to or year["ends_on"]
                    for enrollment in current.repo.rows(
                        "class_enrollments", student_id=user["person_id"]
                    ):
                        from bod_core.domain.service import overlaps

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
                ImportRowIssue(
                    row=index,
                    code=error.code.value,
                    reason=error.reason or "student_import_conflict",
                    context=ImportIssueContext(action="resolve_conflict"),
                    message=error.message,
                )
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
        row["external_id"]: row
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
                reason="import_external_id_duplicate"
                if row.external_id in keys
                else "import_username_duplicate",
            )
            keys.add(row.external_id)
            usernames.add(row.username)
            user = users.get(row.username)
            identity = mapped_account(identities.get(row.external_id), user)
            if user is None:
                current.access.require(actor, "users.manage")
                new_count += 1
            else:
                current.user_role(user["person_id"], "parent")
                validate_identity_update(current, actor, row, user, identity)
        except AccessError as error:
            issues.append(
                ImportRowIssue(
                    row=index,
                    section="parents",
                    code=error.code.value,
                    reason=error.reason or "parents_import_conflict",
                    context=ImportIssueContext(action="resolve_conflict"),
                    message=error.message,
                )
            )
        parsed.append(row)
    return parsed, issues, new_count


def import_revision(
    current: SchoolDomainService,
    request: dict[str, Any],
    profile: dict[str, Any] | None = None,
) -> str:
    base = digest(
        {
            "selection": selection_revision(current),
            "linked_inputs": hook_results("school.roster_revision", current.repo),
        }
    )
    if request.get("parent_links"):
        related = {
            name: sorted(current.repo.rows(name), key=digest)
            for name in (
                "parent_students",
                "parent_access_grants",
                "student_access_contexts",
            )
        }
        base = digest({"base": base, **related})
    if request.get("mode") != "records" and settings.require_account_invitations:
        base = digest([base, "pending_accounts"])
    return digest([base, profile, request])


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
        row["external_id"]: row["person_id"]
        for row in current.repo.rows("school_import_identities", source=payload.source)
    }
    provided: dict[str, tuple[str, UUID | None]] = {}
    for role, records in (("student", students), ("parent", parents)):
        for record in records:
            users = current.repo.rows("users", username=record.username)
            provided[record.external_id] = (
                role,
                users[0]["person_id"] if users else None,
            )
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
            from types import SimpleNamespace

            from .parent_access import validate_grant

            validate_grant(current.repo, SimpleNamespace(**grant_values(row)))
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
                    reason=error.reason or "parent_links_import_conflict",
                    context=ImportIssueContext(action="resolve_conflict"),
                    message=error.message,
                )
            )
        parsed.append(row)
    return parsed, issues


def grant_replacements(
    current: SchoolDomainService, payload: ImportPreviewRequest
) -> list[ImportGrantReplacement]:
    identities = {
        row["external_id"]: row["person_id"]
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


class ImportedRow(DomainRead):
    person_id: UUID | None = None
    row: int
    external_id: str
    user_id: UUID
    class_enrollment_id: UUID | None
    created_account: bool
    credential_issuance_required: bool


class ImportedParent(DomainRead):
    person_id: UUID | None = None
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
    records: list[ImportedPerson] = Field(default_factory=list)
    plan_id: UUID
    status: str = "completed"
    rows: list[ImportedRow]
    parents: list[ImportedParent] = Field(default_factory=list)
    parent_links: list[ImportedParentLink] = Field(default_factory=list)


def apply_import_plan(
    current: SchoolDomainService,
    fresh: AccessContext,
    request: ImportPreviewRequest,
    rows: list[ImportStudentRow],
    parents: list[ImportParentRow],
    links: list[ImportParentLinkRow],
    plan_id: UUID,
    *,
    validation_only: bool = False,
) -> dict[str, Any]:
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
                is_active=not settings.require_account_invitations,
                activation_pending=settings.require_account_invitations,
                hashed_password=DUMMY_PASSWORD_HASH
                if validation_only
                else hash_password(generate_password()),
                locale=configuration(current.repo)["locale"],
            )
            if validation_only:
                # nadhled nevola souborove generovani avataru v udalosti modelu
                from bod_core.users.models import ensure_person

                ensure_person(None, current.repo.db.connection(), user)
                current.repo.db.execute(
                    insert(current.repo.table("users")).values(**user.model_dump())
                )
            else:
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
            apply_identity_update(
                current, fresh, user_id, row, validation_only=validation_only
            )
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
        subject_id = current.repo.one("users", id=user_id)["person_id"]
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
                "student_id": subject_id,
                "valid_to": row.valid_to or year["ends_on"],
            }
            existing = current.repo.rows(
                "class_enrollments",
                student_id=subject_id,
                class_id=row.class_id,
                valid_from=row.valid_from,
            )
            if existing:
                enrollment_id = existing[0]["id"]
            else:
                current.validate(data, None, fresh)
                entity = ClassEnrollments.model_validate(
                    data | {"id": uuid5(plan_id, "enrollment:" + row.external_id)}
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
                person_id=subject_id,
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
                is_active=not settings.require_account_invitations,
                activation_pending=settings.require_account_invitations,
                hashed_password=DUMMY_PASSWORD_HASH
                if validation_only
                else hash_password(generate_password()),
                locale=configuration(current.repo)["locale"],
            )
            if validation_only:
                # nadhled nevola souborove generovani avataru v udalosti modelu
                from bod_core.users.models import ensure_person

                ensure_person(None, current.repo.db.connection(), user)
                current.repo.db.execute(
                    insert(current.repo.table("users")).values(**user.model_dump())
                )
            else:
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
            apply_identity_update(
                current, fresh, user_id, parent_row, validation_only=validation_only
            )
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
                person_id=current.repo.one("users", id=user_id)["person_id"],
                created_account=created,
                credential_issuance_required=created,
            )
        )
    current.repo.flush()
    link_results = []
    link_service = SchoolDomainService(
        current.repo.db,
        next(item for item in RESOURCES if item.name == "parent_students"),
    )
    for index, link in enumerate(links):
        parent_id = current.repo.one(
            "school_import_identities",
            source=request.source,
            external_id=link.parent_external_id,
        )["person_id"]
        student_id = current.repo.one(
            "school_import_identities",
            source=request.source,
            external_id=link.student_external_id,
        )["person_id"]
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
                (g for g in existing_grants if g["id"] == link.replace_grant_id),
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
                    + digest([link.parent_external_id, link.student_external_id]),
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
    response = ImportResult(
        plan_id=plan_id,
        rows=result,
        parents=parent_results,
        parent_links=link_results,
    ).model_dump(mode="json")
    return response


def preview_records(
    current: SchoolDomainService,
    actor: AccessContext,
    payload: ImportPreviewRequest,
    *,
    ignored_source_columns: list[str],
    profile: dict[str, Any] | None = None,
) -> ImportPreview:
    from .record_import import apply_records

    current.access.require(actor, "people.manage")
    issues: list[ImportRowIssue] = []
    for index, row in enumerate(payload.records):
        try:
            RecordImportRow.model_validate(row)
        except ValidationError as error:
            role = row.get("role", "") if isinstance(row, dict) else row.role
            issues.extend(
                ImportRowIssue(
                    row=index,
                    code="invalid_field",
                    section="records",
                    context=ImportIssueContext(
                        role=role
                        if role
                        in ("student", "teacher", "parent", "employee", "contact")
                        else None
                    ),
                    field="records."
                    + str(index)
                    + "."
                    + ".".join(map(str, item["loc"])),
                    message=item["msg"],
                )
                for item in error.errors(include_input=False)
            )
    for index, raw_link in enumerate(payload.parent_links):
        try:
            ImportParentLinkRow.model_validate(raw_link)
        except ValidationError as error:
            issues.extend(
                ImportRowIssue(
                    row=index,
                    section="parent_links",
                    code="invalid_field",
                    field="parent_links."
                    + str(index)
                    + "."
                    + ".".join(map(str, item["loc"])),
                    message=item["msg"],
                )
                for item in error.errors(include_input=False)
            )
    request = payload.model_dump(mode="json")
    revision = import_revision(current, request, profile)
    plan = OperationPlan(
        kind="school.import",
        created_by=actor.user.id,
        revision=revision,
        data={},
        expires_at=utcnow() + timedelta(hours=1),
    )
    validation_issues: list[ImportValidationIssue] = []
    simulated: list[dict[str, Any]] = []

    def simulate() -> None:
        simulated.extend(apply_records(current, actor, payload, plan.id)["records"])

    # Use one savepoint on the common path. Only an invalid batch needs
    # row-level isolation to diagnose the remaining people and links.
    failure = None if issues else preview_validation(current.repo, simulate)
    if issues or failure is not None:
        errors: list[AccessError] = []
        simulated.clear()

        def diagnose() -> None:
            result = apply_records(
                current,
                actor,
                payload,
                plan.id,
                preview_errors=errors,
                invalid=frozenset((item.section, item.row) for item in issues),
            )
            simulated.extend(result["records"])

        batch_error = preview_validation(current.repo, diagnose)
        if batch_error is not None:
            errors.append(batch_error)
        if failure is not None and not errors:
            errors.append(failure)
        for validation_error in errors:
            validation_issues.append(
                ImportValidationIssue(
                    code=validation_error.code.value,
                    reason=validation_error.reason or "record_import_validation_failed",
                    context=validation_error.context or {},
                )
            )
    changes = ImportChanges(
        added=sum(r["change"] == "added" for r in simulated),
        changed=sum(r["change"] == "changed" for r in simulated),
        skipped=sum(r["change"] == "skipped" for r in simulated),
        unresolved=len(payload.records) - len(simulated),
    )
    replacements = grant_replacements(current, payload)
    plan.data = {
        "changes": changes.model_dump(),
        "grant_replacements": [item.model_dump(mode="json") for item in replacements],
        "request": request,
        "ignored_source_columns": ignored_source_columns,
        "issues": [issue.model_dump(mode="json") for issue in issues],
        "validation_issues": [
            issue.model_dump(mode="json") for issue in validation_issues
        ],
        "create_account_count": 0,
        "create_parent_account_count": 0,
        "create_person_count": changes.added,
    }
    if profile is not None:
        plan.data["profile"] = profile
    current.repo.add(plan)
    current.repo.flush()
    return ImportPreview(
        id=plan.id,
        revision=revision,
        expires_at=plan.expires_at,
        mode="records",
        ignored_source_columns=ignored_source_columns,
        create_person_count=changes.added,
        changes=changes,
        grant_replacements=replacements,
        can_confirm=not issues and not validation_issues,
        total_rows=len(payload.records),
        create_account_count=0,
        total_parent_links=len(payload.parent_links),
        issues=issues,
        validation_issues=validation_issues,
    )


class ImportSummary(DomainRead):
    id: UUID
    status: str
    created_at: datetime
    expires_at: datetime
    completed_at: datetime | None


class ImportResultPage(DomainRead):
    plan_id: UUID
    status: str
    rows: list[ImportedRow]
    total_rows: int
    offset: int
    limit: int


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


class CsvImportPreview(DomainInput):
    source: str = Field(min_length=1, max_length=100)
    content: str = Field(min_length=1, max_length=4 * 1024 * 1024)
    mode: Literal["accounts", "records"] = "accounts"
    record_type: Literal["student", "parent", "parent_link", "person"] = "student"
    delimiter: Literal["comma", "semicolon", "tab"] = "semicolon"
    columns: dict[str, str]
    defaults: dict[str, Any] = Field(default_factory=dict)


class RecordImportResultPage(DomainRead):
    plan_id: UUID
    status: str
    records: list[ImportedPerson]
    offset: int
    limit: int
    total_rows: int
