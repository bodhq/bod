from datetime import datetime, timedelta
from typing import Any
from uuid import UUID

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.repository import DomainRepository
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainRead
from bod_core.domain.services import instant, require
from bod_core.domain.workflows import audit, check_revision, record_revision, service
from bod_core.operations.service import IdempotentCommand, RevisionCommand, execute
from bod_core.users.models import utcnow
from fastapi import APIRouter, Depends, Query
from pydantic import Field, StrictBool
from sqlalchemy import select

from .models import ClassTeacherDelegation

router = APIRouter(
    prefix="/classbook/teacher-delegations",
    tags=["classbook delegations"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class DelegationCreate(IdempotentCommand):
    class_id: UUID
    delegate_id: UUID
    starts_at: datetime
    ends_at: datetime
    can_view_reason: StrictBool
    can_decide: StrictBool


class DelegationRead(DomainRead):
    id: UUID
    class_id: UUID
    delegate_id: UUID
    starts_at: datetime
    ends_at: datetime
    can_view_reason: bool
    can_decide: bool
    created_by: UUID
    created_at: datetime
    revoked_by: UUID | None
    revoked_at: datetime | None
    active: bool = Field(
        description=(
            "Časová platnost a neodvolání; skutečný přístup vyžaduje "
            "aktuální roli a oprávnění."
        )
    )
    revision: str
    class_name: str | None = None
    delegate_name: str | None = None
    created_by_name: str | None = None
    revoked_by_name: str | None = None


def view(row: dict[str, Any]) -> dict[str, Any]:
    now = utcnow()
    return row | {
        "active": row["revoked_at"] is None
        and instant(row["starts_at"]) <= now < instant(row["ends_at"]),
        "revision": record_revision(row),
    }


def project(repo: DomainRepository, rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if not rows:
        return []
    classes = repo.table("classes")
    users = repo.table("users")
    class_names = {
        row.id: row.name
        for row in repo.db.execute(
            select(classes.c.id, classes.c.name).where(
                classes.c.id.in_({item["class_id"] for item in rows})
            )
        )
    }
    identities = {
        item[field]
        for item in rows
        for field in ("delegate_id", "created_by", "revoked_by")
        if item[field] is not None
    }
    people = repo.db.execute(
        select(
            users.c.id,
            users.c.display_name,
            users.c.first_name,
            users.c.last_name,
            users.c.username,
        ).where(users.c.id.in_(identities))
    ).mappings()
    names = {
        person["id"]: person["display_name"]
        or " ".join(
            part for part in (person["first_name"], person["last_name"]) if part
        )
        or person["username"]
        for person in people
    }
    return [
        view(item)
        | {
            "class_name": class_names.get(item["class_id"]),
            "delegate_name": names.get(item["delegate_id"]),
            "created_by_name": names.get(item["created_by"]),
            "revoked_by_name": names.get(item["revoked_by"]),
        }
        for item in rows
    ]


@router.get("", response_model=list[DelegationRead])
def list_delegations(
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session,
        "classbook_teacher_delegations",
        ClassTeacherDelegation,
        "classbook.manage",
    )
    permission = (
        "classbook.manage"
        if "classbook.manage" in actor.permissions
        else "attendance.excuse"
    )

    def read(fresh: AccessContext) -> list[dict[str, Any]]:
        table = current.repo.table("classbook_teacher_delegations")
        query = select(table)
        if "classbook.manage" not in fresh.permissions:
            query = query.where(table.c.delegate_id == fresh.user.id)
        rows = current.repo.db.execute(
            query.order_by(table.c.starts_at.desc(), table.c.id)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return project(current.repo, [dict(row) for row in rows])

    return current.transaction(actor, permission, read)


@router.post("", response_model=DelegationRead, status_code=201)
def create_delegation(
    payload: DelegationCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session,
        "classbook_teacher_delegations",
        ClassTeacherDelegation,
        "classbook.manage",
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            require(
                payload.starts_at.tzinfo is not None
                and payload.ends_at.tzinfo is not None
                and payload.starts_at
                < payload.ends_at
                <= payload.starts_at + timedelta(days=366)
                and instant(payload.ends_at) > utcnow(),
                "Pověření musí mít platné období nejvýše jednoho roku.",
                reason="classbook_delegation_interval_invalid",
            )
            require(
                payload.can_view_reason or payload.can_decide,
                "Vyber alespoň jedno oprávnění.",
                reason="classbook_delegation_scope_empty",
            )
            current.repo.one("classes", id=payload.class_id)
            current.user_role(payload.delegate_id, "teacher")
            entity = ClassTeacherDelegation(
                **payload.model_dump(exclude={"command_id"}), created_by=fresh.user.id
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "classbook.delegation_created", entity)
            return {"id": str(entity.id)}

        result = execute(
            current.repo, fresh, payload, "classbook.delegation_create", None, apply
        )
        return project(
            current.repo,
            [current.repo.one("classbook_teacher_delegations", id=UUID(result["id"]))],
        )[0]

    return current.transaction(actor, "classbook.manage", action)


@router.post("/{delegation_id}/revoke", response_model=DelegationRead)
def revoke_delegation(
    delegation_id: UUID,
    payload: RevisionCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session,
        "classbook_teacher_delegations",
        ClassTeacherDelegation,
        "classbook.manage",
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            entity = current.repo.entity(ClassTeacherDelegation, {"id": delegation_id})
            before = entity.model_dump()
            check_revision(payload, before)
            require(
                entity.revoked_at is None,
                "Pověření je již odvolané.",
                reason="classbook_delegation_revoked",
            )
            entity.revoked_at = utcnow()
            entity.revoked_by = fresh.user.id
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "classbook.delegation_revoked", entity, before)
            return {"id": str(entity.id)}

        result = execute(
            current.repo,
            fresh,
            payload,
            "classbook.delegation_revoke",
            delegation_id,
            apply,
        )
        return project(
            current.repo,
            [current.repo.one("classbook_teacher_delegations", id=UUID(result["id"]))],
        )[0]

    return current.transaction(actor, "classbook.manage", action)
