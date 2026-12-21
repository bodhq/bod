from datetime import timedelta
from typing import Any, Literal
from uuid import UUID

from bod_core.access.repository import AccessError
from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import authorize, instant, require
from bod_core.operations.models import OperationPlan
from bod_core.operations.schemas import RevisionCommand
from bod_core.operations.service import digest, execute, preview_validation, reject
from bod_core.users.models import utcnow
from fastapi import Query
from sqlalchemy import select

from ..import_profiles import (
    ProfileDescription,
    ProfileSelection,
    available_profile,
    checked_mapping,
)
from ..imports import (
    CsvImportPreview,
    ImportParentLinkRow,
    ImportParentRow,
    ImportPreview,
    ImportPreviewRequest,
    ImportResult,
    ImportResultPage,
    ImportStudentRow,
    ImportSummary,
    ImportValidationIssue,
    ParentImportResultPage,
    ParentLinkImportResultPage,
    RecordImportResultPage,
    apply_import_plan,
    grant_replacements,
    identity_updates,
    import_revision,
    preview_parent_links,
    preview_parent_rows,
    preview_records,
    preview_rows,
)
from ..people import RecordImportRow
from ..resources import RESOURCES
from ..service import SchoolDomainService

router = domain_router("/school/imports", "school imports")


@router.post("/previews", response_model=ImportPreview, status_code=201)
def preview(
    payload: ImportPreviewRequest, actor: CurrentContextDep, session: SessionDep
) -> object:
    return create_preview(payload, actor, session, ignored_source_columns=[])


def create_preview(
    payload: ImportPreviewRequest,
    actor: AccessContext,
    session: SessionDep,
    *,
    ignored_source_columns: list[str],
) -> ImportPreview:
    current = SchoolDomainService(
        session, next(item for item in RESOURCES if item.name == "class_enrollments")
    )

    def action(fresh: AccessContext) -> ImportPreview:
        if payload.mode == "records":
            return preview_records(
                current, fresh, payload, ignored_source_columns=ignored_source_columns
            )
        parsed, issues, count = preview_rows(current, payload, fresh)
        parents, parent_issues, parent_count = preview_parent_rows(
            current, payload, fresh, parsed
        )
        issues.extend(parent_issues)
        links, link_issues = preview_parent_links(current, payload, parsed, parents)
        issues.extend(link_issues)
        updates = identity_updates(current, payload)
        replacements = grant_replacements(current, payload)
        request = payload.model_dump(mode="json")
        revision = import_revision(current, request)
        plan = OperationPlan(
            kind="school.import",
            created_by=fresh.user.id,
            revision=revision,
            data={
                "request": request,
                "ignored_source_columns": ignored_source_columns,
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
        validation_issues = []
        if not issues:
            error = preview_validation(
                current.repo,
                lambda: apply_import_plan(
                    current,
                    fresh,
                    payload,
                    parsed,
                    parents,
                    links,
                    plan.id,
                    validation_only=True,
                ),
            )
            if error is not None:
                validation_issues.append(
                    ImportValidationIssue(
                        code=error.code.value,
                        reason=error.reason or "school_import_validation_failed",
                        context=error.context or {},
                    )
                )
        plan.data = plan.data | {
            "validation_issues": [
                issue.model_dump(mode="json") for issue in validation_issues
            ]
        }
        current.repo.add(plan)
        current.repo.flush()
        return ImportPreview(
            validation_issues=validation_issues,
            ignored_source_columns=ignored_source_columns,
            id=plan.id,
            revision=revision,
            expires_at=plan.expires_at,
            can_confirm=not issues and not validation_issues,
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
        plan = current.repo.entity(OperationPlan, {"id": plan_id})
        authorize(
            plan.kind == "school.import" and plan.created_by == fresh.user.id,
            "Import patří jinému uživateli.",
        )
        if plan.data["request"].get("mode") == "records":
            current.access.require(fresh, "people.manage")

        def apply() -> dict[str, Any]:
            if plan.status == "revoked":
                reject("import_preview_revoked", "Náhled importu byl odvolán.")
            require(plan.status == "preview", "Import byl již potvrzen.")
            request = ImportPreviewRequest.model_validate(plan.data["request"])
            profile = plan.data.get("profile")
            if profile is not None:
                active = available_profile(fresh)
                if profile["approved_digest"] != digest(active.model_dump()):
                    reject(
                        "import_profile_changed",
                        "Profil se změnil. Potvrď aktuální verzi a vytvoř nový náhled.",
                    )
            revision = import_revision(current, plan.data["request"], profile)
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
            if plan.data.get("issues") or plan.data.get("validation_issues"):
                reject(
                    "school_import_conflict",
                    "Před potvrzením vyřeš překážky importu v novém náhledu.",
                    issues=plan.data.get("issues", []),
                    validation_issues=plan.data.get("validation_issues", []),
                )
            if request.mode == "records":
                from ..record_import import apply_records

                response = apply_records(current, fresh, request, plan_id)
            else:
                rows, issues, _count = preview_rows(current, request, fresh)
                parents, parent_issues, _parent_count = preview_parent_rows(
                    current, request, fresh, rows
                )
                issues.extend(parent_issues)
                links, link_issues = preview_parent_links(
                    current, request, rows, parents
                )
                issues.extend(link_issues)
                require(not issues, "Import obsahuje chyby; připrav nový náhled.")
                response = apply_import_plan(
                    current, fresh, request, rows, parents, links, plan_id
                )
            plan.status = "completed"
            plan.completed_at = utcnow()
            current.repo.add(plan)
            result_key = "records" if request.mode == "records" else "rows"
            current.access.repo.audit(
                fresh,
                "school.import_completed",
                "core_operation_plans",
                str(plan_id),
                after={
                    **({"profile": profile} if profile is not None else {}),
                    "row_count": len(response[result_key]),
                    "parent_row_count": len(response["parents"]),
                    "parent_link_count": len(response["parent_links"]),
                },
                operation="updated",
            )
            plan.data = plan.data | {"result": response}
            current.repo.add(plan)
            current.repo.flush()
            return {"plan_id": str(plan_id)}

        execute(current.repo, fresh, payload, "school.import_confirm", plan_id, apply)
        if plan.status != "completed" or "result" not in plan.data:
            reject("import_result_unavailable", "Výsledek importu není dostupný.")
        return dict(plan.data["result"])

    return current.transaction(actor, "school.manage", action)


@router.get("", response_model=list[ImportSummary])
def recent_imports(
    actor: CurrentContextDep,
    session: SessionDep,
    status: Literal["preview", "completed", "expired", "revoked"] | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def read(fresh: AccessContext) -> list[ImportSummary]:
        from sqlalchemy import case

        plans = current.repo.table("core_operation_plans")
        state = case(
            (
                (plans.c.status == "preview") & (plans.c.expires_at <= utcnow()),
                "expired",
            ),
            else_=plans.c.status,
        )
        query = select(
            plans.c.id,
            state.label("status"),
            plans.c.created_at,
            plans.c.expires_at,
            plans.c.completed_at,
        ).where(plans.c.created_by == fresh.user.id, plans.c.kind == "school.import")
        if "people.manage" not in fresh.permissions:
            from sqlalchemy import func

            query = query.where(
                func.coalesce(plans.c.data["request"]["mode"].as_string(), "accounts")
                == "accounts"
            )
        if status:
            query = query.where(state == status)
        rows = current.repo.db.execute(
            query.order_by(plans.c.created_at.desc(), plans.c.id)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [ImportSummary.model_validate(row) for row in rows]

    return current.transaction(actor, "school.manage", read)


@router.get("/profiles", response_model=list[ProfileDescription])
def migration_profiles(actor: CurrentContextDep) -> object:
    profile = available_profile(actor)
    return [
        ProfileDescription(
            profile=profile, approval_digest=digest(profile.model_dump())
        )
    ]


@router.post("/profile-previews", response_model=ImportPreview, status_code=201)
def profile_preview(
    payload: ProfileSelection, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def action(fresh: AccessContext) -> ImportPreview:
        request, ignored = parse_csv(checked_mapping(fresh, payload))
        preview = preview_records(
            current,
            fresh,
            request,
            ignored_source_columns=ignored,
            profile=payload.model_dump(exclude={"content"})
            | {
                "content_digest": digest(payload.content),
            },
        )
        current.access.repo.audit(
            fresh,
            "school.import_profile_selected",
            "core_operation_plans",
            str(preview.id),
            after=payload.model_dump(exclude={"content"}),
            operation="created",
        )
        return preview

    return current.transaction(actor, "school.manage", action)


def owned_import(
    current: SchoolDomainService, actor: AccessContext, plan_id: UUID
) -> dict[str, Any]:
    plan = current.repo.one("core_operation_plans", id=plan_id)
    authorize(
        plan["kind"] == "school.import" and plan["created_by"] == actor.user.id,
        "Import není dostupný.",
    )
    if plan["data"]["request"].get("mode") == "records":
        current.access.require(actor, "people.manage")
    return plan


@router.post("/{plan_id}/revoke", response_model=ImportSummary)
def revoke_preview(
    plan_id: UUID,
    payload: RevisionCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def action(fresh: AccessContext) -> ImportSummary:
        owned_import(current, fresh, plan_id)

        def apply() -> dict[str, Any]:
            plan = current.repo.entity(OperationPlan, {"id": plan_id})
            if (
                plan.status != "preview"
                or plan.revision != payload.expected_revision
                or instant(plan.expires_at) <= utcnow()
            ):
                reject("stale_import_preview", "Náhled importu už není aktuální.")
            plan.status = "revoked"
            current.repo.add(plan)
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "school.import_preview_revoked",
                "core_operation_plans",
                str(plan_id),
                after={"status": plan.status, "revision": plan.revision},
            )
            return {"plan_id": str(plan_id)}

        execute(current.repo, fresh, payload, "school.import_revoke", plan_id, apply)
        return ImportSummary.model_validate(owned_import(current, fresh, plan_id))

    return current.transaction(actor, "school.manage", action)


@router.get("/{plan_id}", response_model=ImportPreview)
def status(plan_id: UUID, actor: CurrentContextDep, session: SessionDep) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def read(fresh: AccessContext) -> ImportPreview:
        plan = owned_import(current, fresh, plan_id)
        profile = plan["data"].get("profile")
        can_confirm = (
            plan["status"] == "preview"
            and instant(plan["expires_at"]) > utcnow()
            and not plan["data"]["issues"]
            and not plan["data"].get("validation_issues")
        )
        request = plan["data"]["request"]
        if can_confirm:
            if profile is not None:
                try:
                    active = available_profile(fresh)
                    can_confirm = profile["approved_digest"] == digest(
                        active.model_dump()
                    )
                except AccessError:
                    can_confirm = False
            can_confirm = can_confirm and plan["revision"] == import_revision(
                current, request, profile
            )
        return ImportPreview(
            id=plan_id,
            ignored_source_columns=plan["data"].get("ignored_source_columns", []),
            status=plan["status"],
            revision=plan["revision"],
            expires_at=plan["expires_at"],
            can_confirm=can_confirm,
            validation_issues=plan["data"].get("validation_issues", []),
            mode=plan["data"]["request"].get("mode", "accounts"),
            create_person_count=plan["data"].get("create_person_count", 0),
            changes=plan["data"].get("changes"),
            total_rows=len(
                plan["data"]["request"].get("records")
                or plan["data"]["request"]["rows"]
            ),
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
        plan = owned_import(current, fresh, plan_id)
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
        plan = owned_import(current, fresh, plan_id)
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
        plan = owned_import(current, fresh, plan_id)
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


@router.post("/csv-previews", response_model=ImportPreview, status_code=201)
def preview_csv(
    payload: CsvImportPreview, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])
    current.access.require(actor, "school.manage")
    request, ignored = parse_csv(payload)
    return create_preview(request, actor, session, ignored_source_columns=ignored)


def parse_csv(payload: CsvImportPreview) -> tuple[ImportPreviewRequest, list[str]]:
    import csv
    from io import StringIO

    allowed_fields = {
        "student": set(ImportStudentRow.model_fields),
        "parent": set(ImportParentRow.model_fields),
        "parent_link": set(ImportParentLinkRow.model_fields),
        "person": set(RecordImportRow.model_fields),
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
            boolean_fields = ["update_identity"]
            if payload.record_type == "parent_link":
                boolean_fields = ["can_read", "can_request_excuse", "adult_consent"]
            if boolean_fields:
                for field in boolean_fields:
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
        mode="records" if payload.record_type == "person" else payload.mode,
        records=rows if payload.record_type == "person" else [],
        rows=rows if payload.record_type == "student" else [],
        parents=rows if payload.record_type == "parent" else [],
        parent_links=rows if payload.record_type == "parent_link" else [],
    )
    return request, sorted(set(headers) - set(payload.columns.values()))


@router.get("/{plan_id}/records-result", response_model=RecordImportResultPage)
def records_result(
    plan_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    unissued_only: bool = False,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def read(fresh: AccessContext) -> object:
        plan = owned_import(current, fresh, plan_id)
        if plan["data"]["request"].get("mode") != "records":
            current.access.require(fresh, "people.manage")
        records = plan["data"].get("result", {}).get("records", [])
        if unissued_only:
            from sqlalchemy import select

            current.access.require(fresh, "accounts.issue")
            users = current.repo.table("users")
            issued = set(
                current.repo.db.scalars(
                    select(users.c.person_id).where(
                        users.c.person_id.in_(
                            [UUID(str(row["person_id"])) for row in records]
                        )
                    )
                )
            )
            records = [
                row for row in records if UUID(str(row["person_id"])) not in issued
            ]
        return {
            "plan_id": plan_id,
            "status": plan["status"],
            "records": records[offset : offset + limit],
            "offset": offset,
            "limit": limit,
            "total_rows": len(records),
        }

    return current.transaction(actor, "school.manage", read)
