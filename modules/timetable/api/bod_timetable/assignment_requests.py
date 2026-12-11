from datetime import date, datetime
from typing import Any, Literal
from uuid import UUID

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.schemas import DomainRead
from bod_core.domain.services import authorize, require
from bod_core.operations.configuration import school_zone
from bod_core.operations.service import (
    IdempotentCommand,
    RevisionCommand,
    digest,
    execute,
    reject,
)
from bod_core.users.models import utcnow
from fastapi import APIRouter, Query
from pydantic import Field

from .models import TeachingAssignmentRequests
from .planning_router import router as base_router
from .planning_router import service

router = APIRouter(
    prefix=base_router.prefix,
    tags=["teaching assignment requests"],
    dependencies=base_router.dependencies,
    responses=base_router.responses,
)


class AssignmentRequestCreate(IdempotentCommand):
    source_group_id: UUID
    target_school_year_id: UUID
    subject_id: UUID
    valid_from: date
    valid_to: date
    note: str | None = Field(default=None, max_length=10000)


class AssignmentRequestDecision(RevisionCommand):
    decision: Literal["approve", "reject", "withdraw"]
    note: str | None = Field(default=None, max_length=10000)


class AssignmentRequestRead(DomainRead):
    id: UUID
    teacher_id: UUID
    source_group_id: UUID
    target_school_year_id: UUID
    subject_id: UUID
    valid_from: date
    valid_to: date
    note: str | None
    status: Literal["proposed", "approved", "rejected", "withdrawn"]
    decided_by: UUID | None
    decision_note: str | None
    created_at: datetime
    decided_at: datetime | None
    revision: str


def project(row: dict[str, Any]) -> dict[str, Any]:
    return row | {"revision": digest(row)}


@router.get("/assignment-requests", response_model=list[AssignmentRequestRead])
def list_requests(
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, readonly=True)
    permission = (
        "timetable.assignment.review"
        if "timetable.assignment.review" in actor.permissions
        else "timetable.assignment.request"
    )

    def read(fresh: AccessContext) -> list[dict[str, Any]]:
        rows = [
            r
            for r in current.repo.rows("teaching_assignment_requests")
            if "timetable.assignment.review" in fresh.permissions
            or r["teacher_id"] == fresh.user.id
        ]
        return [
            project(r)
            for r in sorted(
                rows, key=lambda r: (r["created_at"], str(r["id"])), reverse=True
            )[offset : offset + limit]
        ]

    return current.transaction(actor, permission, read)


@router.post(
    "/assignment-requests", response_model=AssignmentRequestRead, status_code=201
)
def create_request(
    payload: AssignmentRequestCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session)

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            group = current.repo.one("teaching_groups", id=payload.source_group_id)
            source = current.repo.one("school_years", id=group["school_year_id"])
            target = current.repo.one("school_years", id=payload.target_school_year_id)
            current.repo.one("subjects", id=payload.subject_id)
            require(
                source["ends_on"] <= target["starts_on"],
                "Cílový rok musí následovat po zdrojovém.",
                reason="assignment_target_year_before_source",
            )
            require(
                target["starts_on"]
                > utcnow().astimezone(school_zone(current.repo)).date(),
                "Cílový školní rok musí být budoucí.",
                reason="assignment_target_year_not_future",
            )
            require(
                not any(
                    source["ends_on"] <= year["starts_on"] < target["starts_on"]
                    for year in current.repo.rows("school_years")
                ),
                "Cílový školní rok musí být nejbližší následující rok.",
                reason="assignment_target_year_not_next",
            )
            require(
                target["starts_on"]
                <= payload.valid_from
                < payload.valid_to
                <= target["ends_on"],
                "Platnost musí spadat do cílového roku.",
                reason="assignment_validity_outside_target_year",
            )
            entity = TeachingAssignmentRequests.model_validate(
                payload.model_dump(exclude={"command_id"})
                | {"teacher_id": fresh.user.id}
            )
            current.repo.add(entity)
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "timetable.assignment_requested",
                "teaching_assignment_requests",
                str(entity.id),
                after={
                    "source_group_id": str(entity.source_group_id),
                    "target_school_year_id": str(entity.target_school_year_id),
                    "subject_id": str(entity.subject_id),
                },
                operation="created",
            )
            return project(entity.model_dump())

        return execute(
            current.repo, fresh, payload, "timetable.assignment_requested", None, apply
        )

    return current.transaction(actor, "timetable.assignment.request", action)


@router.post(
    "/assignment-requests/{request_id}/decision", response_model=AssignmentRequestRead
)
def decide_request(
    request_id: UUID,
    payload: AssignmentRequestDecision,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session)
    permission = (
        "timetable.assignment.request"
        if payload.decision == "withdraw"
        else "timetable.assignment.review"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            entity = current.repo.entity(TeachingAssignmentRequests, {"id": request_id})
            old = entity.model_dump()
            if payload.decision == "withdraw":
                authorize(
                    entity.teacher_id == fresh.user.id,
                    "Stáhnout lze vlastní požadavek.",
                )
            if digest(old) != payload.expected_revision:
                reject(
                    "stale_assignment_request",
                    "Požadavek se změnil.",
                    current_revision=digest(old),
                )
            require(
                entity.status == "proposed",
                "O požadavku již bylo rozhodnuto.",
                reason="assignment_request_already_decided",
            )
            entity.status = {
                "approve": "approved",
                "reject": "rejected",
                "withdraw": "withdrawn",
            }[payload.decision]
            entity.decided_by = fresh.user.id
            entity.decided_at = utcnow()
            entity.decision_note = payload.note
            current.repo.add(entity)
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "timetable.assignment_request_decided",
                "teaching_assignment_requests",
                str(entity.id),
                before={"status": old["status"]},
                after={"status": entity.status},
                operation="updated",
            )
            return project(entity.model_dump())

        return execute(
            current.repo,
            fresh,
            payload,
            "timetable.assignment_request_decided",
            request_id,
            apply,
        )

    return current.transaction(actor, permission, action)
