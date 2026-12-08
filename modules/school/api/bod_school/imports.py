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
from bod_core.operations.configuration import configuration
from bod_core.operations.models import OperationPlan
from bod_core.operations.service import RevisionCommand, execute, reject
from bod_core.security import generate_password
from bod_core.security import get_password_hash as hash_password
from bod_core.users.models import User, utcnow
from fastapi import APIRouter, Depends, Query
from pydantic import Field, ValidationError

from .domain_service import SchoolDomainService
from .group_preview import selection_revision
from .models import ClassEnrollments, SchoolImportIdentity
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
    class_id: UUID
    valid_from: date
    valid_to: date | None = None
    study_field_id: UUID | None = None
    specialization_id: UUID | None = None


class ImportPreviewRequest(DomainInput):
    source: str = Field(min_length=1, max_length=100)
    rows: list[ImportStudentRow | dict[str, Any]] = Field(
        min_length=1,
        max_length=2000,
        description=(
            "Řádky kontraktu ImportStudentRow; každá chyba je vrácena s indexem řádku."
        ),
    )


class ImportRowIssue(DomainRead):
    row: int
    code: str
    field: str | None = None
    message: str


class ImportPreview(DomainRead):
    ignored_source_columns: list[str] = Field(default_factory=list)
    status: str = "preview"
    id: UUID
    revision: str
    expires_at: datetime
    can_confirm: bool
    total_rows: int
    create_account_count: int
    issues: list[ImportRowIssue]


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
                require(
                    user["first_name"] == row.first_name
                    and user["last_name"] == row.last_name,
                    "Jméno existujícího účtu se liší; import nepřepisuje identitu.",
                )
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


@router.post("/previews", response_model=ImportPreview, status_code=201)
def preview(
    payload: ImportPreviewRequest, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def action(fresh: AccessContext) -> ImportPreview:
        parsed, issues, count = preview_rows(current, payload, fresh)
        revision = selection_revision(current)
        plan = OperationPlan(
            kind="school.import",
            created_by=fresh.user.id,
            revision=revision,
            data={
                "request": payload.model_dump(mode="json"),
                "issues": [i.model_dump(mode="json") for i in issues],
                "create_account_count": count,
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
            issues=issues,
        )

    return current.transaction(actor, "school.manage", action)


class ImportedRow(DomainRead):
    row: int
    external_id: str
    user_id: UUID
    class_enrollment_id: UUID
    created_account: bool
    credential_issuance_required: bool


class ImportResult(DomainRead):
    plan_id: UUID
    status: str = "completed"
    rows: list[ImportedRow]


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
            revision = selection_revision(current)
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
            request = ImportPreviewRequest.model_validate(plan.data["request"])
            rows, issues, _count = preview_rows(current, request, fresh)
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
                cls = current.repo.one("classes", id=row.class_id)
                year = current.repo.one("school_years", id=cls["school_year_id"])
                data = row.model_dump(
                    exclude={"external_id", "username", "first_name", "last_name"}
                ) | {"student_id": user_id, "valid_to": row.valid_to or year["ends_on"]}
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
                        class_enrollment_id=enrollment_id,
                        created_account=created,
                        credential_issuance_required=created,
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
                after={"row_count": len(result)},
                operation="updated",
            )
            response = ImportResult(plan_id=plan_id, rows=result).model_dump(
                mode="json"
            )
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


class CsvImportPreview(DomainInput):
    source: str = Field(min_length=1, max_length=100)
    content: str = Field(min_length=1, max_length=4 * 1024 * 1024)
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
    require(
        set(payload.columns) | set(payload.defaults)
        <= ImportStudentRow.model_fields.keys(),
        "Mapování obsahuje neznámé cílové pole.",
    )
    require(
        not set(payload.columns) & set(payload.defaults),
        "Pole má současně sloupec i výchozí hodnotu.",
    )
    rows: list[ImportStudentRow | dict[str, Any]] = []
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
            if None in record:
                data["unexpected_csv_columns"] = True
            rows.append(data)
    except csv.Error as error:
        raise AccessError("invalid_request", "CSV má neplatnou strukturu.") from error
    require(bool(rows), "CSV neobsahuje žádné datové řádky.")
    response = ImportPreview.model_validate(
        preview(ImportPreviewRequest(source=payload.source, rows=rows), actor, session)
    )
    response.ignored_source_columns = sorted(
        set(headers) - set(payload.columns.values())
    )
    return response
