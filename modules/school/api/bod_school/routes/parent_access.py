from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import require
from bod_core.domain.workflows import audit, check_revision
from bod_core.operations.service import execute, reject
from bod_core.users.models import utcnow
from fastapi import Query, Response
from sqlalchemy import func, select

from ..models import ParentAccessGrants, StudentAccessContexts
from ..parent_access import (
    AccessGrantCreate,
    AccessGrantRead,
    ConfirmFamilyLinks,
    FamilyLinks,
    FamilyPlan,
    ParentAccessContextRead,
    RevokeGrant,
    StudentAccessRead,
    StudentAccessWrite,
    change_family_links,
    grant_revision,
    validate_grant,
    view,
)
from ..resources import RESOURCES
from ..service import SchoolDomainService

router = domain_router("/school", "parent access")


@router.get(
    "/parent-access-grants/context/{parent_id}/{student_id}",
    response_model=ParentAccessContextRead,
)
def access_context(
    parent_id: UUID, student_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def read(_fresh: AccessContext) -> ParentAccessContextRead:
        revision = grant_revision(current, parent_id, student_id)
        rows = current.repo.rows(
            "parent_access_grants", parent_id=parent_id, student_id=student_id
        )
        contexts = current.repo.rows("student_access_contexts", student_id=student_id)
        return ParentAccessContextRead(
            parent_id=parent_id,
            student_id=student_id,
            revision=revision,
            adulthood_known=bool(contexts and contexts[0]["adulthood_on"] is not None),
            unrevoked_grant_count=sum(r["revoked_at"] is None for r in rows),
            legacy_grant_count=sum(
                r["legacy"] and r["revoked_at"] is None for r in rows
            ),
        )

    return current.transaction(actor, "school.manage", read)


@router.get(
    "/parent-access-grants",
    response_model=list[AccessGrantRead],
    responses={200: {"headers": {"X-Total-Count": {"schema": {"type": "integer"}}}}},
)
def listing(
    response: Response,
    actor: CurrentContextDep,
    session: SessionDep,
    review_required: bool | None = None,
    parent_id: UUID | None = None,
    student_id: UUID | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def read(_fresh: AccessContext) -> object:
        repo = current.repo
        grants = repo.table("parent_access_grants")
        query = select(grants)
        if parent_id:
            query = query.where(grants.c.parent_id == parent_id)
        if student_id:
            query = query.where(grants.c.student_id == student_id)
        if review_required is not None:
            review = grants.c.legacy.is_(True) & grants.c.revoked_at.is_(None)
            query = query.where(review if review_required else ~review)
        response.headers["X-Total-Count"] = str(
            repo.db.scalar(select(func.count()).select_from(query.subquery()))
        )
        rows = repo.db.execute(
            query.order_by(grants.c.created_at.desc(), grants.c.id.desc())
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [view(dict(row)) for row in rows]

    return current.transaction(actor, "school.manage", read)


@router.post("/parent-access-grants", response_model=AccessGrantRead, status_code=201)
def create(
    payload: AccessGrantCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            current.user_role(payload.parent_id, "parent")
            current.user_role(payload.student_id, "student")
            require(
                payload.parent_id != payload.student_id, "Rodič a žák se musí lišit."
            )
            current_revision = grant_revision(
                current, payload.parent_id, payload.student_id
            )
            if payload.expected_revision != current_revision:
                reject(
                    "stale_revision",
                    "Pověření se mezitím změnila. Načti aktuální kontext.",
                    expected_revision=payload.expected_revision,
                    current_revision=current_revision,
                )
            validate_grant(current.repo, payload)
            if payload.replace_existing:
                for row in current.repo.rows(
                    "parent_access_grants",
                    parent_id=payload.parent_id,
                    student_id=payload.student_id,
                ):
                    if row["revoked_at"] is None:
                        old = current.repo.entity(ParentAccessGrants, {"id": row["id"]})
                        old.revoked_at, old.revoked_by = utcnow(), fresh.user.id
                        old.revocation_reason = "replaced_by_explicit_grant"
                        current.repo.add(old)
                        audit(current, fresh, "school.parent_access_revoked", old, row)
            entity = ParentAccessGrants(
                **payload.model_dump(
                    exclude={"command_id", "expected_revision", "replace_existing"}
                ),
                created_by=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "school.parent_access_granted", entity)
            return view(entity.model_dump())

        return execute(
            current.repo,
            fresh,
            payload,
            "school.parent_access_grant",
            payload.student_id,
            apply,
        )

    return current.transaction(actor, "school.manage", action)


@router.post("/parent-access-grants/{grant_id}/revoke", response_model=AccessGrantRead)
def revoke(
    grant_id: UUID, payload: RevokeGrant, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            entity = current.repo.entity(ParentAccessGrants, {"id": grant_id})
            before = entity.model_dump()
            check_revision(payload, before)
            require(entity.revoked_at is None, "Pověření je již odvolané.")
            entity.revoked_at, entity.revoked_by = utcnow(), fresh.user.id
            entity.revocation_reason = payload.reason
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "school.parent_access_revoked", entity, before)
            return view(entity.model_dump())

        return execute(
            current.repo, fresh, payload, "school.parent_access_revoke", grant_id, apply
        )

    return current.transaction(actor, "school.manage", action)


@router.get("/student-access-contexts/{student_id}", response_model=StudentAccessRead)
def context(student_id: UUID, actor: CurrentContextDep, session: SessionDep) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def read(_fresh: AccessContext) -> object:
        current.repo.one("people", id=student_id)
        rows = current.repo.rows("student_access_contexts", student_id=student_id)
        return view(rows[0] if rows else {"student_id": student_id})

    return current.transaction(actor, "school.manage", read)


@router.put("/student-access-contexts/{student_id}", response_model=StudentAccessRead)
def configure(
    student_id: UUID,
    payload: StudentAccessWrite,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            current.user_role(student_id, "student")
            rows = current.repo.rows("student_access_contexts", student_id=student_id)
            check_revision(payload, rows[0] if rows else {"student_id": student_id})
            require(bool(payload.source.strip()), "Uveď zdroj ověření zletilosti.")
            entity = (
                current.repo.entity(StudentAccessContexts, {"student_id": student_id})
                if rows
                else StudentAccessContexts(
                    student_id=student_id,
                    source=payload.source,
                    updated_by=fresh.user.id,
                )
            )
            entity.adulthood_on, entity.source = payload.adulthood_on, payload.source
            entity.updated_by, entity.updated_at = fresh.user.id, utcnow()
            current.repo.add(entity)
            current.repo.flush()
            audit(
                current,
                fresh,
                "school.student_access_context_updated",
                entity,
                rows[0] if rows else None,
            )
            return view(entity.model_dump())

        return execute(
            current.repo,
            fresh,
            payload,
            "school.student_access_context",
            student_id,
            apply,
        )

    return current.transaction(actor, "school.manage", action)


@router.post("/family-links/preview", response_model=FamilyPlan)
def preview_family_links(
    payload: FamilyLinks, actor: CurrentContextDep, session: SessionDep
) -> object:
    return change_family_links(payload, actor, session)


@router.post("/family-links/confirm", response_model=FamilyPlan)
def confirm_family_links(
    payload: ConfirmFamilyLinks, actor: CurrentContextDep, session: SessionDep
) -> object:
    return change_family_links(payload, actor, session)
