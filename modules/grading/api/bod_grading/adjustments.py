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
from bod_core.domain.services import authorize, require
from bod_core.domain.workflows import audit, check_revision, record_revision, service
from bod_core.modules import hook_results
from bod_core.operations.service import IdempotentCommand, RevisionCommand, execute
from bod_core.users.models import utcnow
from bod_school.repository import group_students
from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import select

from .models import GradingAdjustment

router = APIRouter(
    prefix="/grading/adjustments",
    tags=["grading adjustments"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class AdjustmentCreate(IdempotentCommand):
    student_id: UUID
    school_year_id: UUID
    subject_id: UUID | None = None
    valid_from: date
    valid_to: date
    instructions: str = Field(
        min_length=1,
        max_length=10000,
        description="Pouze nezbytné pokyny k hodnocení; nevkládat diagnózu.",
    )
    source_reference: str | None = Field(default=None, max_length=1000)


class AdjustmentRead(DomainRead):
    id: UUID
    student_id: UUID
    school_year_id: UUID
    subject_id: UUID | None
    valid_from: date
    valid_to: date
    instructions: str
    source_reference: str | None
    created_by: UUID
    created_at: datetime
    revoked_by: UUID | None
    revoked_at: datetime | None
    revocation_reason: str | None
    revision: str
    automatically_enforced: Literal[False] = False


class RevokeAdjustment(RevisionCommand):
    reason: str = Field(min_length=1, max_length=1000)


class TeachingAdjustment(DomainRead):
    id: UUID
    student_id: UUID
    subject_id: UUID | None
    valid_from: date
    valid_to: date
    instructions: str
    automatically_enforced: Literal[False] = False


def view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {"revision": record_revision(row)}


@router.post("", response_model=AdjustmentRead, status_code=201)
def create_adjustment(
    payload: AdjustmentCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "grading_adjustments", GradingAdjustment, "grading.adjustments.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            current.user_role(payload.student_id, "student")
            year = current.repo.one("school_years", id=payload.school_year_id)
            if payload.subject_id is not None:
                current.repo.one("subjects", id=payload.subject_id)
            require(
                year["starts_on"]
                <= payload.valid_from
                < payload.valid_to
                <= year["ends_on"],
                "Platnost musí patřit do školního roku.",
            )
            entity = GradingAdjustment(
                **payload.model_dump(exclude={"command_id"}), created_by=fresh.user.id
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "grading.adjustment_created", entity)
            return AdjustmentRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo, fresh, payload, "grading.adjustment_create", None, apply
        )

    return current.transaction(actor, "grading.adjustments.manage", action)


@router.get("", response_model=list[AdjustmentRead])
def list_adjustments(
    student_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    on_date: date | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session, "grading_adjustments", GradingAdjustment, "grading.adjustments.manage"
    )

    def read(_fresh: AccessContext) -> list[AdjustmentRead]:
        table = current.repo.table("grading_adjustments")
        query = select(table).where(table.c.student_id == student_id)
        if on_date is not None:
            query = query.where(
                table.c.valid_from <= on_date,
                table.c.valid_to > on_date,
                table.c.revoked_at.is_(None),
            )
        rows = current.repo.db.execute(
            query.order_by(table.c.valid_from.desc(), table.c.id)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [AdjustmentRead.model_validate(view(dict(row))) for row in rows]

    return current.transaction(actor, "grading.adjustments.manage", read)


@router.get("/for-teaching", response_model=list[TeachingAdjustment])
def teaching_adjustments(
    actor: CurrentContextDep,
    session: SessionDep,
    group_id: UUID,
    subject_id: UUID,
    student_id: UUID,
    on_date: date,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session, "grading_adjustments", GradingAdjustment, "grading.write"
    )

    def read(fresh: AccessContext) -> list[TeachingAdjustment]:
        group = current.repo.one("teaching_groups", id=group_id)
        authorize(
            fresh.context_type == "teacher"
            and any(
                result is True
                for result in hook_results(
                    "school.teaches_group",
                    current.repo,
                    fresh,
                    group_id,
                    on_date,
                    subject_id,
                )
            )
            and student_id in group_students(current.repo, group_id, on_date),
            "Pokyny jsou dostupné pouze pro vlastní výuku daného žáka.",
        )
        table = current.repo.table("grading_adjustments")
        rows = current.repo.db.execute(
            select(
                table.c.id,
                table.c.student_id,
                table.c.subject_id,
                table.c.valid_from,
                table.c.valid_to,
                table.c.instructions,
            )
            .where(
                table.c.student_id == student_id,
                table.c.school_year_id == group["school_year_id"],
                (table.c.subject_id.is_(None)) | (table.c.subject_id == subject_id),
                table.c.valid_from <= on_date,
                table.c.valid_to > on_date,
                table.c.revoked_at.is_(None),
            )
            .order_by(table.c.valid_from, table.c.id)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [TeachingAdjustment.model_validate(dict(row)) for row in rows]

    return current.transaction(actor, "grading.write", read)


@router.post("/{adjustment_id}/revoke", response_model=AdjustmentRead)
def revoke_adjustment(
    adjustment_id: UUID,
    payload: RevokeAdjustment,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "grading_adjustments", GradingAdjustment, "grading.adjustments.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            entity = current.repo.entity(GradingAdjustment, {"id": adjustment_id})
            old = entity.model_dump()
            check_revision(payload, old)
            require(entity.revoked_at is None, "Pokyn je již odvolaný.")
            entity.revoked_at, entity.revoked_by, entity.revocation_reason = (
                utcnow(),
                fresh.user.id,
                payload.reason,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "grading.adjustment_revoked", entity, old)
            return AdjustmentRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo,
            fresh,
            payload,
            "grading.adjustment_revoke",
            adjustment_id,
            apply,
        )

    return current.transaction(actor, "grading.adjustments.manage", action)
