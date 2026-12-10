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
from bod_core.domain.services import require
from bod_core.domain.workflows import audit, service
from bod_core.operations.service import IdempotentCommand, execute
from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import select

from .models import ClassificationReviewDraft

router = APIRouter(
    prefix="/grading/classification-review-drafts",
    tags=["grading classification review drafts"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class ClassificationReviewDraftCreate(IdempotentCommand):
    student_id: UUID
    subject_id: UUID
    school_year_id: UUID
    period_from: date
    period_to: date
    classification_announced_on: date | None = None
    external_reference: str | None = Field(default=None, max_length=500)
    assigned_to: UUID | None = None
    note: str | None = Field(default=None, max_length=10000)


class ClassificationReviewDraftRead(DomainRead):
    id: UUID
    student_id: UUID
    subject_id: UUID
    school_year_id: UUID
    period_from: date
    period_to: date
    classification_announced_on: date | None
    external_reference: str | None
    assigned_to: UUID | None
    note: str | None
    created_by: UUID
    created_at: datetime
    status: Literal["draft"] = "draft"
    submitted_through_system: Literal[False] = False
    legal_deadline_calculated: Literal[False] = False
    student_eligibility_verified: Literal[False] = False
    assignee_authority_verified: Literal[False] = False


@router.post("", response_model=ClassificationReviewDraftRead, status_code=201)
def create_review_draft(
    payload: ClassificationReviewDraftCreate,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session,
        "grading_classification_review_drafts",
        ClassificationReviewDraft,
        "grading.manage",
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            year = current.repo.one("school_years", id=payload.school_year_id)
            require(
                year["starts_on"]
                <= payload.period_from
                < payload.period_to
                <= year["ends_on"],
                "Období musí patřit do zvoleného školního roku.",
                reason="grading_review_period_invalid",
            )
            current.repo.one("users", id=payload.student_id)
            current.repo.one("subjects", id=payload.subject_id)
            if payload.assigned_to is not None:
                require(
                    current.repo.one("users", id=payload.assigned_to)["is_active"],
                    "Pověřená osoba musí mít aktivní účet.",
                    reason="grading_review_assignee_inactive",
                )
            entity = ClassificationReviewDraft(
                **payload.model_dump(exclude={"command_id"}), created_by=fresh.user.id
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "grading.classification_review_draft_created", entity)
            return ClassificationReviewDraftRead.model_validate(entity).model_dump(
                mode="json"
            )

        return execute(
            current.repo,
            fresh,
            payload,
            "grading.classification_review_draft_create",
            None,
            apply,
        )

    return current.transaction(actor, "grading.manage", action)


@router.get("", response_model=list[ClassificationReviewDraftRead])
def list_review_drafts(
    actor: CurrentContextDep,
    session: SessionDep,
    school_year_id: UUID,
    student_id: UUID | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session,
        "grading_classification_review_drafts",
        ClassificationReviewDraft,
        "grading.manage",
    )

    def read(_fresh: AccessContext) -> list[ClassificationReviewDraftRead]:
        table = current.repo.table("grading_classification_review_drafts")
        query = select(table).where(table.c.school_year_id == school_year_id)
        if student_id is not None:
            query = query.where(table.c.student_id == student_id)
        rows = current.repo.db.execute(
            query.order_by(table.c.created_at.desc(), table.c.id.desc())
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [ClassificationReviewDraftRead.model_validate(dict(row)) for row in rows]

    return current.transaction(actor, "grading.manage", read)
