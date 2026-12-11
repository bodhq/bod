import hashlib
from datetime import datetime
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
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.services import require
from bod_core.domain.workflows import audit, record_revision, service
from bod_core.operations.service import IdempotentCommand, execute, reject
from bod_core.users.models import utcnow
from defusedxml import ElementTree
from defusedxml.common import DefusedXmlException
from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import select

from .models import RegistryCollectionPreparation, RegistryExternalTestResult

router = APIRouter(
    prefix="/registry/collections",
    tags=["registry external testing"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class PreflightInput(DomainInput):
    xml: str = Field(
        min_length=1,
        max_length=1000000,
        description="Lokálně zpracovaný XML text; neodesílá se na portál.",
    )


class PreflightRead(DomainRead):
    collection_id: UUID
    sha256: str = Field(description="SHA-256 zadaného textu po zakódování do UTF-8.")
    well_formed: bool
    issue: Literal["xml_malformed", "xml_dtd_forbidden"] | None
    official_schema_checked: Literal[False] = False
    sent_to_portal: Literal[False] = False
    portal_url: Literal["https://profa.msmt.cz/matrikas/"] = (
        "https://profa.msmt.cz/matrikas/"
    )


class TestResultCreate(IdempotentCommand):
    file_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    collection_revision: str = Field(pattern=r"^[0-9a-f]{64}$")
    reported_outcome: Literal["passed", "failed", "inconclusive"]
    evidence_reference: str = Field(min_length=1, max_length=1000)
    tested_at: datetime


class TestResultRead(DomainRead):
    id: UUID
    collection_id: UUID
    file_sha256: str
    reported_outcome: Literal["passed", "failed", "inconclusive"]
    evidence_reference: str
    tested_at: datetime
    recorded_by: UUID
    recorded_at: datetime
    system_verified: Literal[False] = False
    sent_to_portal_by_system: Literal[False] = False


@router.post("/{collection_id}/test-preflight", response_model=PreflightRead)
def preflight(
    collection_id: UUID,
    payload: PreflightInput,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session,
        "registry_collection_preparations",
        RegistryCollectionPreparation,
        "registry.manage",
    )

    def read(_fresh: AccessContext) -> PreflightRead:
        current.repo.one("registry_collection_preparations", id=collection_id)
        content = payload.xml.encode("utf-8")
        issue: Literal["xml_malformed", "xml_dtd_forbidden"] | None = None
        if b"<!DOCTYPE" in content.upper() or b"<!ENTITY" in content.upper():
            issue = "xml_dtd_forbidden"
        else:
            try:
                ElementTree.fromstring(content, forbid_dtd=True)
            except DefusedXmlException:
                issue = "xml_dtd_forbidden"
            except (ElementTree.ParseError, ValueError):
                issue = "xml_malformed"
        return PreflightRead(
            collection_id=collection_id,
            sha256=hashlib.sha256(content).hexdigest(),
            well_formed=issue is None,
            issue=issue,
        )

    return current.transaction(actor, "registry.manage", read)


@router.post(
    "/{collection_id}/external-test-results",
    response_model=TestResultRead,
    status_code=201,
)
def record_test_result(
    collection_id: UUID,
    payload: TestResultCreate,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session,
        "registry_collection_preparations",
        RegistryCollectionPreparation,
        "registry.manage",
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        current.repo.one("registry_collection_preparations", id=collection_id)

        def apply() -> dict[str, Any]:
            collection = current.repo.one(
                "registry_collection_preparations", id=collection_id
            )
            if record_revision(collection) != payload.collection_revision:
                reject("stale_revision", "Podklad sběru se změnil.")
            require(
                payload.tested_at.tzinfo is not None and payload.tested_at <= utcnow(),
                "Čas testu musí být v minulosti a obsahovat časové pásmo.",
            )
            entity = RegistryExternalTestResult(
                collection_id=collection_id,
                file_sha256=payload.file_sha256,
                reported_outcome=payload.reported_outcome,
                evidence_reference=payload.evidence_reference,
                tested_at=payload.tested_at,
                recorded_by=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "registry.external_test_result_recorded", entity)
            return TestResultRead.model_validate(entity).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "registry.external_test_result_record",
            collection_id,
            apply,
        )

    return current.transaction(actor, "registry.manage", action)


@router.get(
    "/{collection_id}/external-test-results", response_model=list[TestResultRead]
)
def list_test_results(
    collection_id: UUID,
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

    def read(_fresh: AccessContext) -> list[TestResultRead]:
        current.repo.one("registry_collection_preparations", id=collection_id)
        table = current.repo.table("registry_external_test_results")
        rows = current.repo.db.execute(
            select(table)
            .where(table.c.collection_id == collection_id)
            .order_by(table.c.tested_at.desc(), table.c.id)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [TestResultRead.model_validate(dict(row)) for row in rows]

    return current.transaction(actor, "registry.manage", read)
