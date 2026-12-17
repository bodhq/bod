from datetime import timedelta
from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import instant, require
from bod_core.domain.workflows import audit, check_revision, service
from bod_core.operations.schemas import RevisionCommand
from bod_core.operations.service import execute
from bod_core.users.models import utcnow
from fastapi import Query
from sqlalchemy import select

from ..delegations import DelegationChoices, DelegationCreate, DelegationRead, project
from ..models import ClassTeacherDelegation

router = domain_router("/classbook/teacher-delegations", "classbook delegations")


@router.get("/choices", response_model=DelegationChoices)
def delegation_choices(
    actor: CurrentContextDep,
    session: SessionDep,
    q: str = Query("", max_length=100),
    school_year_id: UUID | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    from bod_school.people import role_filter

    current = service(
        session,
        "classbook_teacher_delegations",
        ClassTeacherDelegation,
        "classbook.manage",
    )

    def read(fresh: AccessContext) -> object:
        classes = sorted(
            (
                r
                for r in current.repo.rows("classes")
                if school_year_id is None or r["school_year_id"] == school_year_id
            ),
            key=lambda r: (r["name"], str(r["id"])),
        )
        people = current.repo.people()
        rows = current.repo.db.execute(
            select(people)
            .where(
                people.c.is_active.is_(True),
                role_filter(current.repo, people, "teacher"),
            )
            .order_by(people.c.last_name, people.c.first_name, people.c.id)
        ).mappings()
        teachers = [
            {
                "id": row["id"],
                "record_code": row["record_code"],
                "name": row["display_name"]
                or " ".join(filter(None, [row["first_name"], row["last_name"]]))
                or row["record_code"],
            }
            for row in rows
        ]
        teachers = [
            row
            for row in teachers
            if not q.strip()
            or q.strip().casefold() in str(row["name"]).casefold()
            or q.strip().casefold() in str(row["record_code"]).casefold()
        ]
        return {
            "classes": [
                {
                    "id": row["id"],
                    "name": row["name"],
                    "school_year_id": row["school_year_id"],
                }
                for row in classes[offset : offset + limit]
            ],
            "teachers": teachers[offset : offset + limit],
        }

    return current.transaction(actor, "classbook.manage", read)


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
            query = query.where(table.c.delegate_id == fresh.person_id)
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
