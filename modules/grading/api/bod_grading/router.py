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
from bod_core.domain.repository import DomainRepository
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainRead
from bod_core.domain.services import authorize, require
from bod_core.domain.workflows import audit, check_revision, record_revision, service
from bod_core.operations.service import IdempotentCommand, RevisionCommand, execute
from bod_core.users.models import utcnow
from bod_school.audiences import own_students, teaches_group
from bod_school.parent_access import student_scope
from bod_school.repository import group_students
from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import and_, false, or_, select, true

from .models import GradeRevision, StudentGrade

router = APIRouter(
    prefix="/grading",
    tags=["grading"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class CreateGrade(IdempotentCommand):
    group_id: UUID
    student_id: UUID
    subject_id: UUID
    period_from: date
    period_to: date
    graded_on: date
    scale: list[str] = Field(min_length=1, max_length=20)
    value: str = Field(min_length=1, max_length=100)
    comment: str | None = Field(default=None, max_length=10000)


class GradeRead(DomainRead):
    id: UUID
    group_id: UUID
    student_id: UUID
    subject_id: UUID
    period_from: date
    period_to: date
    graded_on: date
    scale: list[str]
    value: str
    comment: str | None
    status: Literal["draft", "published", "withdrawn"]
    created_by: UUID
    created_at: datetime
    updated_at: datetime
    published_at: datetime | None
    revision: str


def view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {"revision": record_revision(row)}


def editable(actor: AccessContext, row: dict[str, Any]) -> bool:
    return "grading.manage" in actor.permissions or (
        "grading.write" in actor.permissions and row["created_by"] == actor.user.id
    )


@router.post("/grades", response_model=GradeRead, status_code=201)
def create(
    payload: CreateGrade, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "student_grades", StudentGrade, "grading.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            authorize(
                teaches_group(
                    current.repo,
                    fresh,
                    payload.group_id,
                    payload.graded_on,
                    payload.subject_id,
                )
                or "grading.manage" in fresh.permissions,
                "Hodnocení se týká cizí výuky.",
            )
            require(
                payload.period_from <= payload.graded_on < payload.period_to,
                "Datum hodnocení je mimo období.",
            )
            group = current.repo.one("teaching_groups", id=payload.group_id)
            year = current.repo.one("school_years", id=group["school_year_id"])
            require(
                year["starts_on"]
                <= payload.period_from
                < payload.period_to
                <= year["ends_on"],
                "Období je mimo školní rok.",
            )
            require(
                payload.student_id
                in group_students(current.repo, payload.group_id, payload.graded_on),
                "Žák není členem výuky k datu hodnocení.",
            )
            require(
                len(set(payload.scale)) == len(payload.scale)
                and payload.value in payload.scale
                and all(0 < len(v.strip()) <= 100 for v in payload.scale),
                "Hodnota musí patřit do jednoznačné škály.",
            )
            current.repo.one("subjects", id=payload.subject_id)
            entity = StudentGrade(
                **payload.model_dump(exclude={"command_id"}), created_by=fresh.user.id
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "grading.grade_created", entity)
            return view(entity.model_dump(mode="json"))

        return execute(current.repo, fresh, payload, "grading.create", None, apply)

    return current.transaction(actor, "grading.write", action)


@router.get("/grades", response_model=list[GradeRead])
def grades(
    actor: CurrentContextDep,
    session: SessionDep,
    student_id: UUID | None = None,
    subject_id: UUID | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, "student_grades", StudentGrade, "grading.read")
    permission = next(
        (
            p
            for p in ("grading.read", "grading.write", "grading.manage")
            if p in actor.permissions
        ),
        "grading.read",
    )

    def read(fresh: AccessContext) -> object:
        grades = current.repo.table("student_grades")
        groups = current.repo.table("teaching_groups")
        year = (
            select(groups.c.school_year_id)
            .where(groups.c.id == grades.c.group_id)
            .correlate_except(groups)
            .scalar_subquery()
        )
        staff = (
            true()
            if "grading.manage" in fresh.permissions
            else (
                grades.c.created_by == fresh.user.id
                if "grading.write" in fresh.permissions
                else false()
            )
        )
        query = select(grades).where(
            or_(
                staff,
                and_(
                    grades.c.published_at.is_not(None),
                    student_scope(
                        current.repo,
                        fresh,
                        grades.c.student_id,
                        grades.c.graded_on,
                        year,
                    ),
                ),
            )
        )
        if student_id is not None:
            query = query.where(grades.c.student_id == student_id)
        if subject_id is not None:
            query = query.where(grades.c.subject_id == subject_id)
        return [
            view(dict(r))
            for r in current.repo.db.execute(
                query.order_by(grades.c.graded_on.desc(), grades.c.id.desc())
                .offset(offset)
                .limit(limit)
            ).mappings()
        ]

    return current.transaction(actor, permission, read)


class GradeCorrection(RevisionCommand):
    graded_on: date | None = None
    scale: list[str] | None = Field(default=None, min_length=1, max_length=20)
    value: str = Field(min_length=1, max_length=100)
    comment: str | None = Field(default=None, max_length=10000)
    reason: str = Field(min_length=1, max_length=10000)


@router.patch("/grades/{grade_id}", response_model=GradeRead)
def correct(
    grade_id: UUID,
    payload: GradeCorrection,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "student_grades", StudentGrade, "grading.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            entity = current.repo.entity(StudentGrade, {"id": grade_id})
            old = entity.model_dump(mode="json")
            authorize(
                editable(fresh, entity.model_dump()), "Hodnocení patří jinému učiteli."
            )
            check_revision(payload, old)
            require(entity.status != "withdrawn", "Zrušené hodnocení nelze opravit.")
            scale = payload.scale if payload.scale is not None else entity.scale
            require(
                len(set(scale)) == len(scale)
                and all(0 < len(value.strip()) <= 100 for value in scale)
                and payload.value in scale,
                "Hodnota musí patřit do jednoznačné neprázdné škály.",
            )
            graded_on = payload.graded_on or entity.graded_on
            require(
                entity.period_from <= graded_on < entity.period_to,
                "Datum je mimo hodnocené období.",
            )
            require(
                entity.student_id
                in group_students(current.repo, entity.group_id, graded_on),
                "Žák není k datu členem výuky.",
            )
            entity.graded_on = graded_on
            entity.scale = scale
            current.repo.add(
                GradeRevision(
                    grade_id=grade_id,
                    changed_by=fresh.user.id,
                    reason=payload.reason,
                    data=old,
                )
            )
            entity.value = payload.value
            entity.comment = payload.comment
            entity.updated_at = utcnow()
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "grading.grade_corrected", entity, old)
            return view(entity.model_dump(mode="json"))

        return execute(current.repo, fresh, payload, "grading.correct", grade_id, apply)

    return current.transaction(actor, "grading.write", action)


@router.post("/grades/{grade_id}/publish", response_model=GradeRead)
def publish(
    grade_id: UUID,
    payload: RevisionCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "student_grades", StudentGrade, "grading.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            entity = current.repo.entity(StudentGrade, {"id": grade_id})
            old = entity.model_dump(mode="json")
            authorize(
                editable(fresh, entity.model_dump()), "Hodnocení patří jinému učiteli."
            )
            check_revision(payload, old)
            if entity.status == "draft":
                entity.status = "published"
                entity.published_at = utcnow()
                entity.updated_at = utcnow()
                current.repo.add(entity)
                current.repo.flush()
                audit(current, fresh, "grading.grade_published", entity, old)
            return view(entity.model_dump(mode="json"))

        return execute(current.repo, fresh, payload, "grading.publish", grade_id, apply)

    return current.transaction(actor, "grading.write", action)


class GradeHistoryRead(DomainRead):
    id: UUID
    grade_id: UUID
    changed_by: UUID
    reason: str
    data: dict[str, Any]
    created_at: datetime


@router.get("/grades/{grade_id}/history", response_model=list[GradeHistoryRead])
def history(
    grade_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, "student_grades", StudentGrade, "grading.write")

    def read(fresh: AccessContext) -> object:
        grade = current.repo.one("student_grades", id=grade_id)
        authorize(editable(fresh, grade), "Historii spravuje autor hodnocení.")
        return sorted(
            current.repo.rows("grade_revisions", grade_id=grade_id),
            key=lambda r: (r["created_at"], str(r["id"])),
        )[offset : offset + limit]

    return current.transaction(actor, "grading.write", read)


def media_authorize(
    repo: DomainRepository,
    actor: AccessContext,
    source_type: str,
    source_id: UUID,
    write: bool,
) -> bool | None:
    if source_type != "student_grades":
        return None
    rows = repo.rows("student_grades", id=source_id)
    if not rows:
        return False
    grade = rows[0]
    return (
        editable(actor, grade)
        or not write
        and "grading.read" in actor.permissions
        and grade["status"] == "published"
        and grade["student_id"]
        in own_students(
            repo,
            actor,
            day=grade["graded_on"],
            school_year_id=repo.one("teaching_groups", id=grade["group_id"])[
                "school_year_id"
            ],
        )
    )


class WithdrawGrade(RevisionCommand):
    reason: str = Field(min_length=1, max_length=10000)


@router.post("/grades/{grade_id}/withdraw", response_model=GradeRead)
def withdraw_grade(
    grade_id: UUID,
    payload: WithdrawGrade,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "student_grades", StudentGrade, "grading.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            entity = current.repo.entity(StudentGrade, {"id": grade_id})
            before = entity.model_dump()
            authorize(editable(fresh, before), "Hodnocení patří jinému učiteli.")
            check_revision(payload, before)
            require(entity.status != "withdrawn", "Hodnocení je již zrušené.")
            current.repo.add(
                GradeRevision(
                    grade_id=grade_id,
                    changed_by=fresh.user.id,
                    reason=payload.reason,
                    data=entity.model_dump(mode="json"),
                )
            )
            entity.status = "withdrawn"
            entity.updated_at = utcnow()
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "grading.grade_withdrawn", entity, before)
            return GradeRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo, fresh, payload, "grading.withdraw", grade_id, apply
        )

    return current.transaction(actor, "grading.write", action)
