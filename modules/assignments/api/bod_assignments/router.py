from typing import Literal
from uuid import UUID

from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.operations.schemas import RevisionCommand
from fastapi import Query

from . import attempts as attempts_service
from . import drafts as drafts_service
from . import enrollment_impact as enrollment_impact_service
from . import lifecycle as lifecycle_service
from . import overview as overview_service
from . import submissions as submissions_service
from .schemas import (
    AssignmentAttemptGradesRead,
    AssignmentAttemptRead,
    AssignmentCreate,
    AssignmentDraftRead,
    AssignmentLifecycle,
    AssignmentProgress,
    AssignmentRead,
    AssignmentUpdate,
    AssignmentVersionRead,
    EnrollmentAssignmentImpactRead,
    EnrollmentAssignmentImpactRequest,
    Feedback,
    SaveAssignmentDraft,
    SubmissionHistoryRead,
    SubmissionRead,
    SubmitAssignment,
)

router = domain_router("/assignments", "assignments")


@router.post("/enrollment-impact", response_model=EnrollmentAssignmentImpactRead)
def enrollment_assignment_impact(
    payload: EnrollmentAssignmentImpactRequest,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    return enrollment_impact_service.enrollment_assignment_impact(
        payload=payload, actor=actor, session=session, offset=offset, limit=limit
    )


@router.post("", response_model=AssignmentRead, status_code=201)
def create(
    payload: AssignmentCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    return lifecycle_service.create(payload=payload, actor=actor, session=session)


@router.post("/{assignment_id}/publish", response_model=AssignmentRead)
def publish(
    assignment_id: UUID,
    payload: RevisionCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return lifecycle_service.publish(
        assignment_id=assignment_id, payload=payload, actor=actor, session=session
    )


@router.get("/{assignment_id}/versions/{number}", response_model=AssignmentVersionRead)
def get_assignment_version(
    assignment_id: UUID,
    number: int,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return lifecycle_service.get_assignment_version(
        assignment_id=assignment_id, number=number, actor=actor, session=session
    )


@router.patch("/{assignment_id}", response_model=AssignmentRead)
def update_assignment(
    assignment_id: UUID,
    payload: AssignmentUpdate,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return lifecycle_service.update_assignment(
        assignment_id=assignment_id, payload=payload, actor=actor, session=session
    )


@router.post("/{assignment_id}/lifecycle", response_model=AssignmentRead)
def assignment_lifecycle(
    assignment_id: UUID,
    payload: AssignmentLifecycle,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return lifecycle_service.assignment_lifecycle(
        assignment_id=assignment_id, payload=payload, actor=actor, session=session
    )


@router.get("", response_model=list[AssignmentRead])
def assignments(
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    return overview_service.assignments(
        actor=actor, session=session, offset=offset, limit=limit
    )


@router.get("/{assignment_id}/draft", response_model=AssignmentDraftRead | None)
def get_draft(
    assignment_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    return drafts_service.get_draft(
        assignment_id=assignment_id, actor=actor, session=session
    )


@router.put("/{assignment_id}/draft", response_model=AssignmentDraftRead)
def save_draft(
    assignment_id: UUID,
    payload: SaveAssignmentDraft,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return drafts_service.save_draft(
        assignment_id=assignment_id, payload=payload, actor=actor, session=session
    )


@router.get("/{assignment_id}/progress", response_model=AssignmentProgress)
def progress(
    assignment_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    state: Literal["missing", "submitted", "returned", "reviewed"] | None = None,
    late: bool | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
) -> object:
    return overview_service.progress(
        assignment_id=assignment_id,
        actor=actor,
        session=session,
        state=state,
        late=late,
        offset=offset,
        limit=limit,
    )


@router.post(
    "/{assignment_id}/submissions", response_model=SubmissionRead, status_code=201
)
def submit(
    assignment_id: UUID,
    payload: SubmitAssignment,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return submissions_service.submit(
        assignment_id=assignment_id, payload=payload, actor=actor, session=session
    )


@router.get("/{assignment_id}/submissions", response_model=list[SubmissionRead])
def submissions(
    assignment_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    return submissions_service.submissions(
        assignment_id=assignment_id,
        actor=actor,
        session=session,
        offset=offset,
        limit=limit,
    )


@router.post("/submissions/{submission_id}/return", response_model=SubmissionRead)
def return_submission(
    submission_id: UUID,
    payload: Feedback,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return submissions_service.return_submission(
        submission_id=submission_id, payload=payload, actor=actor, session=session
    )


@router.post("/submissions/{submission_id}/feedback", response_model=SubmissionRead)
def feedback(
    submission_id: UUID,
    payload: Feedback,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return submissions_service.feedback(
        submission_id=submission_id, payload=payload, actor=actor, session=session
    )


@router.get("/attempts/{attempt_id}/grades", response_model=AssignmentAttemptGradesRead)
def assignment_attempt_grades(
    attempt_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    return attempts_service.assignment_attempt_grades(
        attempt_id=attempt_id, actor=actor, session=session
    )


@router.get(
    "/submissions/{submission_id}/attempts", response_model=list[AssignmentAttemptRead]
)
def submission_attempts(
    submission_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    return attempts_service.submission_attempts(
        submission_id=submission_id,
        actor=actor,
        session=session,
        offset=offset,
        limit=limit,
    )


@router.get(
    "/submissions/{submission_id}/history", response_model=list[SubmissionHistoryRead]
)
def submission_history(
    submission_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    return attempts_service.submission_history(
        submission_id=submission_id,
        actor=actor,
        session=session,
        offset=offset,
        limit=limit,
    )
