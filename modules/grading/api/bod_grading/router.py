from datetime import date
from typing import Literal
from uuid import UUID

from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.operations.schemas import RevisionCommand
from fastapi import Query

from . import assignment_links as assignment_links_service
from . import grade_changes as grade_changes_service
from . import grade_queries as grade_queries_service
from .schemas import (
    CreateGrade,
    GradeAssignmentLinkRead,
    GradeAssignmentUnlinkRead,
    GradeAverage,
    GradeCorrection,
    GradeHistoryRead,
    GradeRead,
    LinkAssignmentAttempt,
    UnlinkAssignmentAttempt,
    WithdrawGrade,
)

router = domain_router("/grading", "grading")


@router.post("/grades", response_model=GradeRead, status_code=201)
def create(
    payload: CreateGrade, actor: CurrentContextDep, session: SessionDep
) -> object:
    return grade_changes_service.create(payload=payload, actor=actor, session=session)


@router.post(
    "/grades/{grade_id}/assignment-attempt",
    response_model=GradeAssignmentLinkRead,
    status_code=201,
)
def link_assignment_attempt(
    grade_id: UUID,
    payload: LinkAssignmentAttempt,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return assignment_links_service.link_assignment_attempt(
        grade_id=grade_id, payload=payload, actor=actor, session=session
    )


@router.post(
    "/grades/{grade_id}/assignment-attempt/remove",
    response_model=GradeAssignmentUnlinkRead,
)
def unlink_assignment_attempt(
    grade_id: UUID,
    payload: UnlinkAssignmentAttempt,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return assignment_links_service.unlink_assignment_attempt(
        grade_id=grade_id, payload=payload, actor=actor, session=session
    )


@router.get(
    "/grades/{grade_id}/assignment-attempt",
    response_model=GradeAssignmentLinkRead | None,
)
def get_assignment_attempt_link(
    grade_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    return assignment_links_service.get_assignment_attempt_link(
        grade_id=grade_id, actor=actor, session=session
    )


@router.get("/grades", response_model=list[GradeRead])
def grades(
    actor: CurrentContextDep,
    session: SessionDep,
    student_id: UUID | None = None,
    subject_id: UUID | None = None,
    group_id: UUID | None = None,
    period_from: date | None = None,
    period_to: date | None = None,
    status: Literal["draft", "published", "withdrawn"] | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    """Učitel získá známky své výuky po zadání žáka, předmětu a celého období."""
    return grade_queries_service.grades(
        actor=actor,
        session=session,
        student_id=student_id,
        subject_id=subject_id,
        group_id=group_id,
        period_from=period_from,
        period_to=period_to,
        status=status,
        offset=offset,
        limit=limit,
    )


@router.get("/grades/average", response_model=GradeAverage)
def grade_average(
    actor: CurrentContextDep,
    session: SessionDep,
    student_id: UUID,
    subject_id: UUID,
    period_from: date,
    period_to: date,
) -> object:
    return grade_queries_service.grade_average(
        actor=actor,
        session=session,
        student_id=student_id,
        subject_id=subject_id,
        period_from=period_from,
        period_to=period_to,
    )


@router.patch("/grades/{grade_id}", response_model=GradeRead)
def correct(
    grade_id: UUID,
    payload: GradeCorrection,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return grade_changes_service.correct(
        grade_id=grade_id, payload=payload, actor=actor, session=session
    )


@router.post("/grades/{grade_id}/publish", response_model=GradeRead)
def publish(
    grade_id: UUID,
    payload: RevisionCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return grade_changes_service.publish(
        grade_id=grade_id, payload=payload, actor=actor, session=session
    )


@router.get("/grades/{grade_id}/history", response_model=list[GradeHistoryRead])
def history(
    grade_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    return grade_queries_service.history(
        grade_id=grade_id, actor=actor, session=session, offset=offset, limit=limit
    )


@router.post("/grades/{grade_id}/withdraw", response_model=GradeRead)
def withdraw_grade(
    grade_id: UUID,
    payload: WithdrawGrade,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return grade_changes_service.withdraw_grade(
        grade_id=grade_id, payload=payload, actor=actor, session=session
    )
