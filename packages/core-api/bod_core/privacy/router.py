from datetime import datetime
from typing import Any
from uuid import UUID

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.resource import Resource
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.services import DomainService, require
from bod_core.domain.workflows import check_revision, record_revision
from bod_core.operations.service import RevisionCommand, execute
from bod_core.users.models import utcnow
from fastapi import APIRouter, Depends
from pydantic import Field

from .models import DataPolicy

DATASETS = {
    "users.identity",
    "users.contacts",
    "users.gender",
    "school.enrollments",
    "school.teacher_qualifications",
    "school.student_access_contexts",
    "school.parent_relationships",
    "school.group_memberships",
    "timetable.inputs_and_snapshots",
    "classbook.lessons",
    "classbook.attendance",
    "classbook.excuse_requests",
    "communication.messages",
    "grading.grades",
    "assignments.submissions",
    "calendar.events",
    "reservations.records",
    "forms.responses",
    "core.media",
    "core.notifications",
    "core.audit",
    "core.import_plans",
}

router = APIRouter(
    prefix="/admin/data-policies",
    tags=["data policies"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class PolicyRead(DomainRead):
    dataset: str
    purpose: str | None = None
    lawful_basis: str | None = None
    source: str | None = None
    recipients: list[str] = Field(default_factory=list)
    retention_days: int | None = None
    retention_rule: str | None = None
    reviewed_at: datetime | None = None
    reviewed_by: UUID | None = None
    configured: bool
    revision: str


class PolicyWrite(RevisionCommand):
    purpose: str = Field(min_length=1, max_length=2000)
    lawful_basis: str = Field(min_length=1, max_length=2000)
    source: str = Field(min_length=1, max_length=2000)
    recipients: list[str] = Field(min_length=1, max_length=100)
    retention_days: int | None = Field(default=None, ge=1, le=36500, strict=True)
    retention_rule: str = Field(min_length=1, max_length=2000)


def service(session: SessionDep) -> DomainService:
    return DomainService(
        session,
        Resource(
            "data_policies",
            DataPolicy,
            DomainInput,
            DomainInput,
            PolicyRead,
            "audit.read",
        ),
    )


def policy_view(dataset: str, row: dict[str, Any] | None) -> dict[str, Any]:
    data = row or {"dataset": dataset}
    return data | {"configured": row is not None, "revision": record_revision(data)}


@router.get("", response_model=list[PolicyRead])
def policies(actor: CurrentContextDep, session: SessionDep) -> object:
    current = service(session)
    permission = "audit.read" if "audit.read" in actor.permissions else "school.manage"
    return current.transaction(
        actor,
        permission,
        lambda _fresh: [
            policy_view(
                dataset,
                next(iter(current.repo.rows("data_policies", dataset=dataset)), None),
            )
            for dataset in sorted(DATASETS)
        ],
    )


@router.put("/{dataset}", response_model=PolicyRead)
def configure(
    dataset: str, payload: PolicyWrite, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session)
    permission = (
        "school.manage" if "school.manage" in actor.permissions else "roles.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            require(dataset in DATASETS, "Neznámá datová oblast.")
            old_rows = current.repo.rows("data_policies", dataset=dataset)
            before = old_rows[0] if old_rows else {"dataset": dataset}
            check_revision(payload, before)
            entity = (
                current.repo.entity(DataPolicy, {"dataset": dataset})
                if old_rows
                else DataPolicy(
                    dataset=dataset,
                    purpose="",
                    lawful_basis="",
                    source="",
                    recipients=[],
                    retention_rule="",
                    reviewed_by=fresh.user.id,
                )
            )
            for k, v in payload.model_dump(
                exclude={"command_id", "expected_revision"}
            ).items():
                setattr(entity, k, v)
            entity.reviewed_by = fresh.user.id
            entity.reviewed_at = utcnow()
            current.repo.add(entity)
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "privacy.policy_configured",
                "data_policies",
                dataset,
                before=before,
                after=entity.model_dump(mode="json"),
            )
            return PolicyRead.model_validate(
                policy_view(dataset, entity.model_dump())
            ).model_dump(mode="json")

        return execute(current.repo, fresh, payload, "privacy.policy", dataset, apply)

    return current.transaction(actor, permission, action)
