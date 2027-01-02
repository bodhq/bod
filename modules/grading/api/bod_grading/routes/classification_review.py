from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import require
from bod_core.domain.workflows import audit, service
from bod_core.operations.service import execute
from fastapi import Query
from sqlalchemy import select

from ..classification_review import (
    ClassificationReviewDraftCreate,
    ClassificationReviewDraftRead,
)
from ..models import ClassificationReviewDraft

router = domain_router(
    "/grading/classification-review-drafts", "grading classification review drafts"
)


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
            current.repo.one("people", id=payload.student_id)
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
