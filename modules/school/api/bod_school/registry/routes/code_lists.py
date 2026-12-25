from datetime import date
from typing import Any

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import require
from bod_core.domain.workflows import audit, service
from bod_core.operations.service import execute
from fastapi import Query
from sqlalchemy import select

from ..code_lists import CodeListCreate, CodeListRead, view
from ..models import RegistryCodeListVersion
from ..report_access import ReportPermission

router = domain_router("/registry/code-lists", "registry code lists")


@router.post("", response_model=CodeListRead, status_code=201)
def create_code_list(
    payload: CodeListCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    permission = ReportPermission.WRITE.for_actor(actor)
    current = service(
        session,
        "registry_code_list_versions",
        RegistryCodeListVersion,
        permission,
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

    return current.transaction(actor, permission, action)


@router.get("", response_model=list[CodeListRead])
def list_code_lists(
    actor: CurrentContextDep,
    session: SessionDep,
    code_list: str,
    valid_on: date | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(10, ge=1, le=50),
) -> object:
    permission = ReportPermission.READ.for_actor(actor)
    current = service(
        session,
        "registry_code_list_versions",
        RegistryCodeListVersion,
        permission,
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
        return [
            CodeListRead.model_validate(view(dict(row), current.repo)) for row in rows
        ]

    return current.transaction(actor, permission, read)
