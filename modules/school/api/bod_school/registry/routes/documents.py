from datetime import date
from typing import Any
from uuid import UUID, uuid4

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import require
from bod_core.domain.workflows import audit, record_revision, service
from bod_core.operations.service import execute, reject
from fastapi import Query
from sqlalchemy import select

from ..documents import (
    ApprovalRead,
    ApproveDocument,
    DocumentCreate,
    DocumentRead,
    view,
)
from ..models import RegistryDocumentApproval, RegistryDocumentVersion

router = domain_router("/registry/documents", "registry documents")


@router.post("", response_model=DocumentRead, status_code=201)
def create_document(
    payload: DocumentCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session,
        "registry_document_versions",
        RegistryDocumentVersion,
        "registry.manage",
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            current.repo.one("registry_institutions", id=payload.institution_id)
            require(
                current.repo.one("users", id=payload.owner_user_id)["is_active"],
                "Vlastník dokumentu musí mít aktivní účet.",
            )
            require(
                payload.valid_to is None or payload.valid_from < payload.valid_to,
                "Neplatná účinnost dokumentu.",
            )
            if payload.document_id is not None:
                rows = current.repo.rows(
                    "registry_document_versions", document_id=payload.document_id
                )
                require(
                    bool(rows)
                    and all(
                        row["institution_id"] == payload.institution_id
                        and row["document_type"] == payload.document_type
                        for row in rows
                    ),
                    "Nová verze musí zachovat zařízení a druh dokumentu.",
                )
            entity = RegistryDocumentVersion(
                **payload.model_dump(exclude={"command_id", "document_id"}),
                document_id=payload.document_id or uuid4(),
                created_by=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "registry.document_version_created", entity)
            return DocumentRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo,
            fresh,
            payload,
            "registry.document_version_create",
            None,
            apply,
        )

    return current.transaction(actor, "registry.manage", action)


@router.get("", response_model=list[DocumentRead])
def list_documents(
    institution_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    valid_on: date | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    from sqlalchemy import or_

    current = service(
        session,
        "registry_document_versions",
        RegistryDocumentVersion,
        "registry.manage",
    )

    def read(_fresh: AccessContext) -> list[DocumentRead]:
        versions = current.repo.table("registry_document_versions")
        approvals = current.repo.table("registry_document_approvals")
        query = (
            select(
                *versions.c,
                approvals.c.id.label("approval_id"),
                approvals.c.approved_by,
                approvals.c.approved_at,
            )
            .outerjoin(approvals, approvals.c.version_id == versions.c.id)
            .where(versions.c.institution_id == institution_id)
        )
        if valid_on is not None:
            query = query.where(
                versions.c.valid_from <= valid_on,
                or_(versions.c.valid_to.is_(None), versions.c.valid_to > valid_on),
            )
        rows = current.repo.db.execute(
            query.order_by(versions.c.valid_from.desc(), versions.c.id)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [DocumentRead.model_validate(view(dict(row))) for row in rows]

    return current.transaction(actor, "registry.manage", read)


@router.post("/{version_id}/approval", response_model=ApprovalRead, status_code=201)
def approve_document(
    version_id: UUID,
    payload: ApproveDocument,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session,
        "registry_document_versions",
        RegistryDocumentVersion,
        "registry.manage",
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            version = current.repo.one("registry_document_versions", id=version_id)
            if record_revision(version) != payload.expected_revision:
                reject("stale_revision", "Verze dokumentu se změnila.")
            require(
                not current.repo.rows(
                    "registry_document_approvals", version_id=version_id
                ),
                "Tato verze již má evidované schválení.",
            )
            entity = RegistryDocumentApproval(
                version_id=version_id, approved_by=fresh.user.id, note=payload.note
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "registry.document_approved", entity)
            return ApprovalRead.model_validate(entity).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "registry.document_approve", version_id, apply
        )

    return current.transaction(actor, "registry.manage", action)
