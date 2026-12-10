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
from bod_core.domain.schemas import DomainRead
from bod_core.domain.services import require
from bod_core.domain.workflows import audit, check_revision, record_revision, service
from bod_core.operations.service import IdempotentCommand, RevisionCommand, execute
from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import select

from .models import RegistryInstitution, RegistryOrganization

router = APIRouter(
    prefix="/registry",
    tags=["registry profiles"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class OrganizationCreate(IdempotentCommand):
    name: str = Field(min_length=1, max_length=250)
    red_izo: str = Field(pattern=r"^[0-9]{9}$")
    founder: str = Field(min_length=1, max_length=250)


class OrganizationUpdate(RevisionCommand):
    name: str = Field(min_length=1, max_length=250)
    red_izo: str = Field(pattern=r"^[0-9]{9}$")
    founder: str = Field(min_length=1, max_length=250)
    reason: str = Field(min_length=1, max_length=1000)


class OrganizationRead(DomainRead):
    id: UUID
    name: str
    red_izo: str
    founder: str
    created_by: UUID
    created_at: datetime
    revision: str
    verification_status: Literal["unverified"] = "unverified"


class InstitutionCreate(IdempotentCommand):
    organization_id: UUID
    name: str = Field(min_length=1, max_length=250)
    izo: str = Field(pattern=r"^[0-9]{9}$")
    kind: str = Field(min_length=1, max_length=100)
    activity_codes: list[str] = Field(default_factory=list, max_length=100)


class InstitutionUpdate(RevisionCommand):
    name: str = Field(min_length=1, max_length=250)
    izo: str = Field(pattern=r"^[0-9]{9}$")
    kind: str = Field(min_length=1, max_length=100)
    activity_codes: list[str] = Field(default_factory=list, max_length=100)
    reason: str = Field(min_length=1, max_length=1000)


class InstitutionRead(DomainRead):
    id: UUID
    organization_id: UUID
    name: str
    izo: str
    kind: str
    activity_codes: list[str]
    created_by: UUID
    created_at: datetime
    revision: str
    verification_status: Literal["unverified"] = "unverified"


def view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {"revision": record_revision(row)}


def validate_activities(values: list[str]) -> None:
    require(
        len(values) == len(set(values))
        and all(value.strip() == value and 0 < len(value) <= 100 for value in values),
        "Činnosti musí mít jedinečné neprázdné kódy bez krajních mezer.",
        reason="registry_activity_codes_invalid",
    )


@router.post("/organizations", response_model=OrganizationRead, status_code=201)
def create_organization(
    payload: OrganizationCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "registry_organizations", RegistryOrganization, "registry.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            entity = RegistryOrganization(
                **payload.model_dump(exclude={"command_id"}), created_by=fresh.user.id
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "registry.organization_created", entity)
            return OrganizationRead.model_validate(
                view(entity.model_dump())
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "registry.organization_create", None, apply
        )

    return current.transaction(actor, "registry.manage", action)


@router.get("/organizations", response_model=list[OrganizationRead])
def list_organizations(
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session, "registry_organizations", RegistryOrganization, "registry.manage"
    )

    def read(_fresh: AccessContext) -> list[OrganizationRead]:
        table = current.repo.table("registry_organizations")
        rows = current.repo.db.execute(
            select(table).order_by(table.c.name, table.c.id).offset(offset).limit(limit)
        ).mappings()
        return [OrganizationRead.model_validate(view(dict(row))) for row in rows]

    return current.transaction(actor, "registry.manage", read)


@router.patch("/organizations/{organization_id}", response_model=OrganizationRead)
def update_organization(
    organization_id: UUID,
    payload: OrganizationUpdate,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "registry_organizations", RegistryOrganization, "registry.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            entity = current.repo.entity(RegistryOrganization, {"id": organization_id})
            old = entity.model_dump()
            check_revision(payload, old)
            entity.name, entity.red_izo, entity.founder = (
                payload.name,
                payload.red_izo,
                payload.founder,
            )
            current.repo.add(entity)
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "registry.organization_updated",
                "registry_organizations",
                str(entity.id),
                before=old,
                after=entity.model_dump(mode="json") | {"reason": payload.reason},
                operation="updated",
            )
            return OrganizationRead.model_validate(
                view(entity.model_dump())
            ).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "registry.organization_update",
            organization_id,
            apply,
        )

    return current.transaction(actor, "registry.manage", action)


@router.post("/institutions", response_model=InstitutionRead, status_code=201)
def create_institution(
    payload: InstitutionCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "registry_institutions", RegistryInstitution, "registry.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            current.repo.one("registry_organizations", id=payload.organization_id)
            validate_activities(payload.activity_codes)
            entity = RegistryInstitution(
                **payload.model_dump(exclude={"command_id"}), created_by=fresh.user.id
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "registry.institution_created", entity)
            return InstitutionRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo, fresh, payload, "registry.institution_create", None, apply
        )

    return current.transaction(actor, "registry.manage", action)


@router.get("/institutions", response_model=list[InstitutionRead])
def list_institutions(
    organization_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session, "registry_institutions", RegistryInstitution, "registry.manage"
    )

    def read(_fresh: AccessContext) -> list[InstitutionRead]:
        table = current.repo.table("registry_institutions")
        rows = current.repo.db.execute(
            select(table)
            .where(table.c.organization_id == organization_id)
            .order_by(table.c.name, table.c.id)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [InstitutionRead.model_validate(view(dict(row))) for row in rows]

    return current.transaction(actor, "registry.manage", read)


@router.patch("/institutions/{institution_id}", response_model=InstitutionRead)
def update_institution(
    institution_id: UUID,
    payload: InstitutionUpdate,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "registry_institutions", RegistryInstitution, "registry.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            validate_activities(payload.activity_codes)
            entity = current.repo.entity(RegistryInstitution, {"id": institution_id})
            old = entity.model_dump()
            check_revision(payload, old)
            entity.name, entity.izo, entity.kind = (
                payload.name,
                payload.izo,
                payload.kind,
            )
            entity.activity_codes = payload.activity_codes
            current.repo.add(entity)
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "registry.institution_updated",
                "registry_institutions",
                str(entity.id),
                before=old,
                after=entity.model_dump(mode="json") | {"reason": payload.reason},
                operation="updated",
            )
            return InstitutionRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo,
            fresh,
            payload,
            "registry.institution_update",
            institution_id,
            apply,
        )

    return current.transaction(actor, "registry.manage", action)
