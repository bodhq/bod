from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import require
from bod_core.domain.workflows import audit, record_revision, service
from bod_core.operations.service import execute
from fastapi import Query
from sqlalchemy import select

from ..collections import (
    CollectionCreate,
    CollectionIssue,
    CollectionRead,
    CollectionValidation,
    view,
)
from ..models import RegistryCollectionPreparation
from ..report_access import ReportPermission

router = domain_router("/registry/collections", "registry collection preparation")


@router.post("", response_model=CollectionRead, status_code=201)
def create_collection(
    payload: CollectionCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    permission = ReportPermission.WRITE.for_actor(actor)
    current = service(
        session,
        "registry_collection_preparations",
        RegistryCollectionPreparation,
        permission,
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            require(
                not payload.variants,
                "Tato varianta není v profilu podporována.",
                reason="registry_collection_variant_unsupported",
                context={"variants": payload.variants},
            )
            current.repo.one("registry_institutions", id=payload.institution_id)
            require(
                len(payload.code_list_version_ids)
                == len(set(payload.code_list_version_ids)),
                "Verze číselníku smí být zadána pouze jednou.",
            )
            versions = [
                current.repo.one("registry_code_list_versions", id=identity)
                for identity in payload.code_list_version_ids
            ]
            require(
                all(
                    row["valid_from"] <= payload.reference_date < row["valid_to"]
                    for row in versions
                ),
                "Číselníky musí platit k rozhodnému dni.",
                reason="registry_collection_code_list_date_invalid",
            )
            require(
                len({row["code_list"] for row in versions}) == len(versions),
                "Pro číselník vyber nejvýše jednu verzi.",
            )
            entity = RegistryCollectionPreparation(
                institution_id=payload.institution_id,
                collection_code=payload.collection_code,
                reference_date=payload.reference_date,
                code_list_version_ids=sorted(map(str, payload.code_list_version_ids)),
                profile_id=payload.profile_id,
                school_part=payload.school_part,
                contact_name=payload.contact_name,
                contact_email=str(payload.contact_email)
                if payload.contact_email
                else None,
                contact_phone=payload.contact_phone,
                created_by=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "registry.collection_prepared", entity)
            return CollectionRead.model_validate(
                view(entity.model_dump(), current.repo)
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "registry.collection_prepare", None, apply
        )

    return current.transaction(actor, permission, action)


@router.get("", response_model=list[CollectionRead])
def list_collections(
    institution_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    permission = ReportPermission.READ.for_actor(actor)
    current = service(
        session,
        "registry_collection_preparations",
        RegistryCollectionPreparation,
        permission,
    )

    def read(fresh: AccessContext) -> list[CollectionRead]:
        table = current.repo.table("registry_collection_preparations")
        rows = current.repo.db.execute(
            select(table)
            .where(table.c.institution_id == institution_id)
            .order_by(table.c.reference_date.desc(), table.c.id)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [
            CollectionRead.model_validate(
                view(
                    dict(row),
                    current.repo,
                    can_export=ReportPermission.EXPORT.allowed(fresh),
                )
            )
            for row in rows
        ]

    return current.transaction(actor, permission, read)


@router.get("/{collection_id}/validation", response_model=CollectionValidation)
def validate_collection(
    collection_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    permission = ReportPermission.READ.for_actor(actor)
    current = service(
        session,
        "registry_collection_preparations",
        RegistryCollectionPreparation,
        permission,
    )

    def read(fresh: AccessContext) -> CollectionValidation:
        row = current.repo.one("registry_collection_preparations", id=collection_id)
        snapshots = current.repo.rows(
            "registry_collection_snapshots", collection_id=collection_id
        )
        if snapshots:
            snapshot = max(snapshots, key=lambda item: item["number"])
            return CollectionValidation(
                collection_id=collection_id,
                revision=record_revision(snapshot),
                snapshot_id=snapshot["id"],
                local_validation_completed=True,
                export_available=snapshot["encrypted_export"] is not None
                and ReportPermission.EXPORT.allowed(fresh),
                issues=[
                    CollectionIssue.model_validate(issue)
                    for issue in snapshot["issues"]
                ],
            )
        if row.get("profile_id"):
            from ..collection_engine import calculate_snapshot

            plan = calculate_snapshot(current.repo, row)
            return CollectionValidation(
                collection_id=collection_id,
                revision=plan["source_revision"],
                export_available=False,
                local_validation_completed=True,
                issues=[
                    CollectionIssue.model_validate(issue) for issue in plan["issues"]
                ],
            )
        issues = [
            CollectionIssue(code="student_data_not_checked", field="student_data"),
            CollectionIssue(code="export_format_unavailable", field="collection_code"),
        ]
        if not row["code_list_version_ids"]:
            issues.append(
                CollectionIssue(
                    code="code_lists_missing", field="code_list_version_ids"
                )
            )
        else:
            issues.append(
                CollectionIssue(
                    code="code_lists_unverified", field="code_list_version_ids"
                )
            )
        return CollectionValidation(
            collection_id=collection_id, revision=record_revision(row), issues=issues
        )

    return current.transaction(actor, permission, read)
