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
from bod_core.domain.workflows import audit, record_revision, service
from bod_core.operations.service import IdempotentCommand, execute
from bod_school.audiences import teaches_group
from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import select

from .models import ClassificationDraft

router = APIRouter(
    prefix="/grading/classification-drafts",
    tags=["grading classification drafts"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class CreateClassificationDraft(IdempotentCommand):
    student_id: UUID
    group_id: UUID
    subject_id: UUID
    period_from: date
    period_to: date
    proposed_value: str = Field(min_length=1, max_length=100)
    justification: str = Field(min_length=1, max_length=10000)
    source_grade_ids: list[UUID] = Field(min_length=1, max_length=200)


class ClassificationDraftRead(DomainRead):
    id: UUID
    student_id: UUID
    group_id: UUID
    subject_id: UUID
    period_from: date
    period_to: date
    proposed_value: str
    justification: str
    source_grades: list[dict[str, Any]]
    created_by: UUID
    created_at: datetime
    status: Literal["draft"] = "draft"
    official_decision: Literal[False] = False


@router.post("", response_model=ClassificationDraftRead, status_code=201)
def create_draft(
    payload: CreateClassificationDraft, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "grading_classification_drafts", ClassificationDraft, "grading.write"
    )
    permission = (
        "grading.write" if "grading.write" in actor.permissions else "grading.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        for identity in payload.source_grade_ids:
            grade = current.repo.one("student_grades", id=identity)
            authorize(
                "grading.manage" in fresh.permissions
                or (
                    "grading.write" in fresh.permissions
                    and grade["status"] == "published"
                    and teaches_group(
                        current.repo,
                        fresh,
                        grade["group_id"],
                        grade["graded_on"],
                        grade["subject_id"],
                    )
                ),
                "Podklad nepatří do vlastní výuky.",
            )

        def apply() -> dict[str, Any]:
            require(
                len(payload.source_grade_ids) == len(set(payload.source_grade_ids)),
                "Známka je uvedena vícekrát.",
            )
            group = current.repo.one("teaching_groups", id=payload.group_id)
            year = current.repo.one("school_years", id=group["school_year_id"])
            require(
                year["starts_on"]
                <= payload.period_from
                < payload.period_to
                <= year["ends_on"],
                "Období musí patřit do školního roku skupiny.",
            )
            grades = [
                current.repo.one("student_grades", id=identity)
                for identity in payload.source_grade_ids
            ]
            for grade in grades:
                require(
                    grade["student_id"] == payload.student_id
                    and grade["group_id"] == payload.group_id
                    and grade["subject_id"] == payload.subject_id
                    and grade["period_from"] == payload.period_from
                    and grade["period_to"] == payload.period_to
                    and grade["status"] == "published"
                    and grade["published_at"] is not None,
                    "Podklady musí být zveřejněné známky daného žáka, výuky a období.",
                    reason="classification_draft_source_invalid",
                )
                authorize(
                    "grading.manage" in fresh.permissions
                    or (
                        "grading.write" in fresh.permissions
                        and teaches_group(
                            current.repo,
                            fresh,
                            grade["group_id"],
                            grade["graded_on"],
                            grade["subject_id"],
                        )
                    ),
                    "Podklad nepatří do vlastní výuky.",
                )
            snapshot = [
                {
                    "id": str(row["id"]),
                    "revision": record_revision(row),
                    "value": row["value"],
                    "weight": str(row["weight"]),
                    "graded_on": row["graded_on"].isoformat(),
                }
                for row in grades
            ]
            entity = ClassificationDraft(
                **payload.model_dump(exclude={"command_id", "source_grade_ids"}),
                source_grades=snapshot,
                created_by=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "grading.classification_draft_created", entity)
            return ClassificationDraftRead.model_validate(entity).model_dump(
                mode="json"
            )

        return execute(
            current.repo,
            fresh,
            payload,
            "grading.classification_draft_create",
            None,
            apply,
        )

    return current.transaction(actor, permission, action)


@router.get("", response_model=list[ClassificationDraftRead])
def list_drafts(
    student_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session, "grading_classification_drafts", ClassificationDraft, "grading.write"
    )
    permission = (
        "grading.write" if "grading.write" in actor.permissions else "grading.manage"
    )

    def read(fresh: AccessContext) -> list[ClassificationDraftRead]:
        table = current.repo.table("grading_classification_drafts")
        query = select(table).where(table.c.student_id == student_id)
        if "grading.manage" not in fresh.permissions:
            query = query.where(table.c.created_by == fresh.user.id)
        rows = current.repo.db.execute(
            query.order_by(table.c.created_at.desc(), table.c.id)
        ).mappings()
        result: list[ClassificationDraftRead] = []
        matched = 0
        for row in rows:
            if "grading.manage" not in fresh.permissions:
                allowed = True
                for item in row["source_grades"]:
                    grade = current.repo.one("student_grades", id=UUID(item["id"]))
                    if grade["status"] != "published" or not teaches_group(
                        current.repo,
                        fresh,
                        row["group_id"],
                        date.fromisoformat(item["graded_on"]),
                        row["subject_id"],
                    ):
                        allowed = False
                        break
                if not allowed:
                    continue
            if matched >= offset:
                result.append(ClassificationDraftRead.model_validate(dict(row)))
                if len(result) >= limit:
                    break
            matched += 1
        return result

    return current.transaction(actor, permission, read)
