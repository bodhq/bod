from datetime import date, datetime
from typing import Any, Literal
from uuid import UUID

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainRead
from bod_core.domain.services import require
from bod_core.domain.workflows import audit, record_revision, service
from bod_core.operations.service import IdempotentCommand, execute
from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import select

from .models import RegistryCollectionPreparation

router = APIRouter(
    prefix="/registry/collections",
    tags=["registry collection preparation"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class CollectionCreate(IdempotentCommand):
    institution_id: UUID
    collection_code: str = Field(min_length=1, max_length=100)
    reference_date: date
    code_list_version_ids: list[UUID] = Field(default_factory=list, max_length=100)


class CollectionRead(DomainRead):
    id: UUID
    institution_id: UUID
    collection_code: str
    reference_date: date
    code_list_version_ids: list[UUID]
    created_by: UUID
    created_at: datetime
    revision: str
    status: Literal["preparing"] = "preparing"
    export_available: Literal[False] = False


class CollectionIssue(DomainRead):
    code: Literal[
        "code_lists_missing",
        "code_lists_unverified",
        "student_data_not_checked",
        "export_format_unavailable",
    ]
    severity: Literal["error"] = "error"
    field: str | None


class CollectionValidation(DomainRead):
    collection_id: UUID
    revision: str
    export_available: Literal[False] = False
    issues: list[CollectionIssue]


def view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {"revision": record_revision(row)}


@router.post("", response_model=CollectionRead, status_code=201)
def create_collection(
    payload: CollectionCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session,
        "registry_collection_preparations",
        RegistryCollectionPreparation,
        "registry.manage",
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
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
                created_by=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "registry.collection_prepared", entity)
            return CollectionRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo, fresh, payload, "registry.collection_prepare", None, apply
        )

    return current.transaction(actor, "registry.manage", action)


@router.get("", response_model=list[CollectionRead])
def list_collections(
    institution_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session,
        "registry_collection_preparations",
        RegistryCollectionPreparation,
        "registry.manage",
    )

    def read(_fresh: AccessContext) -> list[CollectionRead]:
        table = current.repo.table("registry_collection_preparations")
        rows = current.repo.db.execute(
            select(table)
            .where(table.c.institution_id == institution_id)
            .order_by(table.c.reference_date.desc(), table.c.id)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [CollectionRead.model_validate(view(dict(row))) for row in rows]

    return current.transaction(actor, "registry.manage", read)


@router.get("/{collection_id}/validation", response_model=CollectionValidation)
def validate_collection(
    collection_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session,
        "registry_collection_preparations",
        RegistryCollectionPreparation,
        "registry.manage",
    )

    def read(_fresh: AccessContext) -> CollectionValidation:
        row = current.repo.one("registry_collection_preparations", id=collection_id)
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

    return current.transaction(actor, "registry.manage", read)
