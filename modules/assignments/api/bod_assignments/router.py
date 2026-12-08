from datetime import datetime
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
from bod_core.domain.services import authorize, instant, require
from bod_core.domain.workflows import audit, check_revision, record_revision, service
from bod_core.operations.service import IdempotentCommand, RevisionCommand, execute
from bod_core.users.models import utcnow
from bod_school.audiences import (
    SchoolAudience,
    record_recipient_allowed,
    record_students,
    teaches_group,
)
from bod_school.parent_access import school_today
from bod_school.repository import group_students
from fastapi import APIRouter, Depends, Query
from pydantic import Field

from .models import AssignmentSubmission, SchoolAssignment, SubmissionRevision

router = APIRouter(
    prefix="/assignments",
    tags=["assignments"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class AssignmentCreate(IdempotentCommand):
    group_id: UUID
    subject_id: UUID
    title: str = Field(min_length=1, max_length=200)
    instructions: str = Field(min_length=1, max_length=30000)
    due_at: datetime
    allow_late: bool = False
    allow_resubmission: bool = True


class AssignmentRead(DomainRead):
    id: UUID
    group_id: UUID
    subject_id: UUID
    title: str
    instructions: str
    due_at: datetime
    allow_late: bool
    allow_resubmission: bool
    status: Literal["draft", "published"]
    created_by: UUID
    created_at: datetime
    updated_at: datetime
    published_at: datetime | None
    revision: str


def editable(actor: AccessContext, row: dict[str, Any]) -> bool:
    return (
        "assignments.manage" in actor.permissions
        or "assignments.write" in actor.permissions
        and row["created_by"] == actor.user.id
    )


def view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {"revision": record_revision(row)}


@router.post("", response_model=AssignmentRead, status_code=201)
def create(
    payload: AssignmentCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.write"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            authorize(
                teaches_group(
                    current.repo,
                    fresh,
                    payload.group_id,
                    school_today(current.repo),
                    payload.subject_id,
                )
                or "assignments.manage" in fresh.permissions,
                "Zadání patří jiné výuce.",
            )
            current.repo.one("subjects", id=payload.subject_id)
            require(
                payload.due_at > utcnow(), "Termín odevzdání musí být v budoucnosti."
            )
            entity = SchoolAssignment(
                **payload.model_dump(exclude={"command_id"}), created_by=fresh.user.id
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "assignments.created", entity)
            return view(entity.model_dump())

        return execute(
            current.repo,
            fresh,
            payload,
            "assignments.create",
            None,
            lambda: AssignmentRead.model_validate(apply()).model_dump(mode="json"),
        )

    return current.transaction(actor, "assignments.write", action)


@router.post("/{assignment_id}/publish", response_model=AssignmentRead)
def publish(
    assignment_id: UUID,
    payload: RevisionCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.write"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            entity = current.repo.entity(SchoolAssignment, {"id": assignment_id})
            old = entity.model_dump()
            authorize(editable(fresh, old), "Úkol patří jinému učiteli.")
            check_revision(payload, old)
            require(entity.status == "draft", "Úkol je již zveřejněný.")
            recipients = group_students(
                current.repo, entity.group_id, school_today(current.repo)
            )
            require(bool(recipients), "Skupina nemá známé příjemce.")
            entity.recipient_ids = sorted(map(str, recipients))
            entity.status = "published"
            entity.published_at = utcnow()
            entity.updated_at = utcnow()
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "assignments.published", entity, old)
            return AssignmentRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo, fresh, payload, "assignments.publish", assignment_id, apply
        )

    return current.transaction(actor, "assignments.write", action)


@router.get("", response_model=list[AssignmentRead])
def assignments(
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.read"
    )
    permission = next(
        (
            p
            for p in ("assignments.read", "assignments.write", "assignments.manage")
            if p in actor.permissions
        ),
        "assignments.read",
    )

    def read(fresh: AccessContext) -> object:
        audience = SchoolAudience(current.repo, fresh)
        return [
            view(r)
            for r in sorted(
                current.repo.rows("school_assignments"),
                key=lambda r: (r["created_at"], str(r["id"])),
                reverse=True,
            )
            if editable(fresh, r)
            or r["status"] == "published"
            and audience.recipient_allowed(r)
        ][offset : offset + limit]

    return current.transaction(actor, permission, read)


class SubmitAssignment(IdempotentCommand):
    text: str = Field(min_length=1, max_length=50000)


class SubmissionRead(DomainRead):
    id: UUID
    assignment_id: UUID
    student_id: UUID
    text: str
    attempt: int
    submitted_at: datetime
    late: bool
    feedback: str | None
    feedback_by: UUID | None
    feedback_at: datetime | None
    revision: str


@router.post(
    "/{assignment_id}/submissions", response_model=SubmissionRead, status_code=201
)
def submit(
    assignment_id: UUID,
    payload: SubmitAssignment,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.submit"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            assignment = current.repo.one("school_assignments", id=assignment_id)
            authorize(
                fresh.context_type == "student"
                and assignment["status"] == "published"
                and str(fresh.user.id) in assignment["recipient_ids"],
                "Úkol nebyl zadán přihlášenému žákovi.",
            )
            late = utcnow() > instant(assignment["due_at"])
            require(
                not late or assignment["allow_late"], "Termín odevzdání již uplynul."
            )
            old = current.repo.rows(
                "assignment_submissions",
                assignment_id=assignment_id,
                student_id=fresh.user.id,
            )
            require(
                not old or assignment["allow_resubmission"],
                "Opakované odevzdání není povolené.",
            )
            entity = (
                current.repo.entity(AssignmentSubmission, {"id": old[0]["id"]})
                if old
                else AssignmentSubmission(
                    assignment_id=assignment_id,
                    student_id=fresh.user.id,
                    text=payload.text,
                )
            )
            if old:
                current.repo.add(
                    SubmissionRevision(
                        submission_id=entity.id, data=entity.model_dump(mode="json")
                    )
                )
                entity.attempt += 1
            entity.text = payload.text
            entity.submitted_at = utcnow()
            entity.late = late
            entity.feedback = None
            entity.feedback_by = None
            entity.feedback_at = None
            current.repo.add(entity)
            current.repo.flush()
            audit(
                current, fresh, "assignments.submitted", entity, old[0] if old else None
            )
            return SubmissionRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo, fresh, payload, "assignments.submit", assignment_id, apply
        )

    return current.transaction(actor, "assignments.submit", action)


@router.get("/{assignment_id}/submissions", response_model=list[SubmissionRead])
def submissions(
    assignment_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.read"
    )
    permission = next(
        (
            p
            for p in ("assignments.read", "assignments.write", "assignments.manage")
            if p in actor.permissions
        ),
        "assignments.read",
    )

    def read(fresh: AccessContext) -> object:
        assignment = current.repo.one("school_assignments", id=assignment_id)
        students = record_students(current.repo, fresh, assignment)
        authorize(
            editable(fresh, assignment)
            or assignment["status"] == "published"
            and record_recipient_allowed(current.repo, fresh, assignment),
            "K úkolu nemáš přístup.",
        )
        return [
            view(r)
            for r in sorted(
                current.repo.rows(
                    "assignment_submissions", assignment_id=assignment_id
                ),
                key=lambda r: (r["submitted_at"], str(r["id"])),
            )
            if editable(fresh, assignment) or r["student_id"] in students
        ][offset : offset + limit]

    return current.transaction(actor, permission, read)


class Feedback(RevisionCommand):
    feedback: str = Field(min_length=1, max_length=20000)


@router.post("/submissions/{submission_id}/feedback", response_model=SubmissionRead)
def feedback(
    submission_id: UUID,
    payload: Feedback,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.write"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            entity = current.repo.entity(AssignmentSubmission, {"id": submission_id})
            old = entity.model_dump()
            assignment = current.repo.one("school_assignments", id=entity.assignment_id)
            authorize(editable(fresh, assignment), "Odevzdání patří jiné výuce.")
            check_revision(payload, old)
            current.repo.add(
                SubmissionRevision(
                    submission_id=entity.id, data=entity.model_dump(mode="json")
                )
            )
            entity.feedback = payload.feedback
            entity.feedback_by = fresh.user.id
            entity.feedback_at = utcnow()
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "assignments.feedback_recorded", entity, old)
            return SubmissionRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo, fresh, payload, "assignments.feedback", submission_id, apply
        )

    return current.transaction(actor, "assignments.write", action)


def media_authorize(
    repo: DomainRepository,
    actor: AccessContext,
    source_type: str,
    source_id: UUID,
    write: bool,
) -> bool | None:
    if source_type not in {"school_assignments", "assignment_submissions"}:
        return None
    if (
        not {
            "assignments.read",
            "assignments.write",
            "assignments.submit",
            "assignments.manage",
        }
        & actor.permissions
    ):
        return False
    rows = repo.rows(source_type, id=source_id)
    if not rows:
        return False
    row = rows[0]
    assignment = (
        row
        if source_type == "school_assignments"
        else repo.one("school_assignments", id=row["assignment_id"])
    )
    if editable(actor, assignment):
        return True
    if assignment["status"] != "published":
        return False
    if source_type == "assignment_submissions":
        return (
            row["student_id"] == actor.user.id
            if write
            else row["student_id"] in record_students(repo, actor, assignment)
        )
    return not write and record_recipient_allowed(repo, actor, assignment)


class SubmissionHistoryRead(DomainRead):
    id: UUID
    submission_id: UUID
    data: dict[str, Any]
    created_at: datetime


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
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.read"
    )
    permission = next(
        (
            p
            for p in ("assignments.read", "assignments.write", "assignments.manage")
            if p in actor.permissions
        ),
        "assignments.read",
    )

    def read(fresh: AccessContext) -> object:
        submission = current.repo.one("assignment_submissions", id=submission_id)
        assignment = current.repo.one(
            "school_assignments", id=submission["assignment_id"]
        )
        authorize(
            editable(fresh, assignment)
            or assignment["status"] == "published"
            and submission["student_id"]
            in record_students(current.repo, fresh, assignment),
            "K historii odevzdání nemáš přístup.",
        )
        return sorted(
            current.repo.rows("submission_revisions", submission_id=submission_id),
            key=lambda r: (r["created_at"], str(r["id"])),
        )[offset : offset + limit]

    return current.transaction(actor, permission, read)
