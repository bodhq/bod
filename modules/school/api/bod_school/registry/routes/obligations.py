from datetime import date
from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import require
from bod_core.domain.workflows import audit, check_revision, service
from bod_core.operations.service import execute
from fastapi import Query
from sqlalchemy import select

from ..models import RegistryObligation
from ..obligations import (
    ObligationCreate,
    ObligationRead,
    ObligationUpdate,
    Status,
    validate_input,
    view,
)

router = domain_router("/registry/obligations", "registry obligations")


@router.post("", response_model=ObligationRead, status_code=201)
def create_obligation(
    payload: ObligationCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "registry_obligations", RegistryObligation, "registry.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            current.repo.one("registry_institutions", id=payload.institution_id)
            validate_input(
                current,
                payload.period_from,
                payload.period_to,
                payload.owner_user_id,
                "planned",
                None,
            )
            entity = RegistryObligation(
                **payload.model_dump(exclude={"command_id"}), created_by=fresh.user.id
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "registry.obligation_created", entity)
            return ObligationRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo, fresh, payload, "registry.obligation_create", None, apply
        )

    return current.transaction(actor, "registry.manage", action)


@router.get("", response_model=list[ObligationRead])
def list_obligations(
    institution_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    period_from: date | None = None,
    period_to: date | None = None,
    status: Status | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session, "registry_obligations", RegistryObligation, "registry.manage"
    )

    def read(_fresh: AccessContext) -> list[ObligationRead]:
        require(
            (period_from is None and period_to is None)
            or (
                period_from is not None
                and period_to is not None
                and period_from < period_to
            ),
            "Zadej platný interval nebo obě hranice vynech.",
        )
        table = current.repo.table("registry_obligations")
        query = select(table).where(table.c.institution_id == institution_id)
        if period_from is not None and period_to is not None:
            query = query.where(
                table.c.period_from < period_to, table.c.period_to > period_from
            )
        if status is not None:
            query = query.where(table.c.status == status)
        rows = current.repo.db.execute(
            query.order_by(table.c.period_from.desc(), table.c.id)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [ObligationRead.model_validate(view(dict(row))) for row in rows]

    return current.transaction(actor, "registry.manage", read)


@router.patch("/{obligation_id}", response_model=ObligationRead)
def update_obligation(
    obligation_id: UUID,
    payload: ObligationUpdate,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "registry_obligations", RegistryObligation, "registry.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            entity = current.repo.entity(RegistryObligation, {"id": obligation_id})
            old = entity.model_dump()
            check_revision(payload, old)
            validate_input(
                current,
                payload.period_from,
                payload.period_to,
                payload.owner_user_id,
                payload.status,
                payload.evidence_reference,
            )
            for key, value in payload.model_dump(
                exclude={"command_id", "expected_revision", "reason"}
            ).items():
                setattr(entity, key, value)
            current.repo.add(entity)
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "registry.obligation_updated",
                "registry_obligations",
                str(entity.id),
                before=old,
                after=entity.model_dump(mode="json") | {"reason": payload.reason},
                operation="updated",
            )
            return ObligationRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo,
            fresh,
            payload,
            "registry.obligation_update",
            obligation_id,
            apply,
        )

    return current.transaction(actor, "registry.manage", action)
