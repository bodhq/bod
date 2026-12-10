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
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.services import require
from bod_core.domain.workflows import audit, record_revision, service
from bod_core.operations.service import IdempotentCommand, execute
from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import select

from .models import RegistryCodeListVersion

router = APIRouter(
    prefix="/registry/code-lists",
    tags=["registry code lists"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class CodeListEntry(DomainInput):
    code: str = Field(min_length=1, max_length=100)
    label: str = Field(min_length=1, max_length=500)


class CodeListCreate(IdempotentCommand):
    code_list: str = Field(min_length=1, max_length=100, pattern=r"^[a-zA-Z0-9_-]+$")
    version_label: str = Field(min_length=1, max_length=100)
    source_reference: str = Field(min_length=1, max_length=1000)
    valid_from: date
    valid_to: date
    entries: list[CodeListEntry] = Field(min_length=1, max_length=5000)


class CodeListRead(DomainRead):
    id: UUID
    code_list: str
    version_label: str
    source_reference: str
    valid_from: date
    valid_to: date
    entries: list[CodeListEntry]
    created_by: UUID
    created_at: datetime
    revision: str
    verified_official: Literal[False] = False
    used_for_export: Literal[False] = False


def view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {"revision": record_revision(row)}


@router.post("", response_model=CodeListRead, status_code=201)
def create_code_list(
    payload: CodeListCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session,
        "registry_code_list_versions",
        RegistryCodeListVersion,
        "registry.manage",
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            require(
                payload.valid_from < payload.valid_to,
                "Konec účinnosti musí následovat po začátku.",
            )
            codes = [item.code for item in payload.entries]
            require(
                len(codes) == len(set(codes)), "Kódy v číselníku musí být jedinečné."
            )
            entity = RegistryCodeListVersion(
                **payload.model_dump(exclude={"command_id"}), created_by=fresh.user.id
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "registry.code_list_created", entity)
            return CodeListRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo, fresh, payload, "registry.code_list_create", None, apply
        )

    return current.transaction(actor, "registry.manage", action)


@router.get("", response_model=list[CodeListRead])
def list_code_lists(
    actor: CurrentContextDep,
    session: SessionDep,
    code_list: str,
    valid_on: date | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(10, ge=1, le=50),
) -> object:
    current = service(
        session,
        "registry_code_list_versions",
        RegistryCodeListVersion,
        "registry.manage",
    )

    def read(_fresh: AccessContext) -> list[CodeListRead]:
        table = current.repo.table("registry_code_list_versions")
        query = select(table).where(table.c.code_list == code_list)
        if valid_on is not None:
            query = query.where(
                table.c.valid_from <= valid_on, table.c.valid_to > valid_on
            )
        rows = current.repo.db.execute(
            query.order_by(table.c.valid_from.desc(), table.c.id)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [CodeListRead.model_validate(view(dict(row))) for row in rows]

    return current.transaction(actor, "registry.manage", read)
