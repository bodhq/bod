from datetime import date, datetime
from typing import Any, Literal
from uuid import UUID, uuid4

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
from bod_core.domain.workflows import audit, record_revision, service
from bod_core.operations.service import IdempotentCommand, execute, reject
from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import select

from .models import GradingPolicyDraft

router = APIRouter(
    prefix="/grading/policy-drafts",
    tags=["grading policy drafts"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class PolicyDraftCreate(IdempotentCommand):
    previous_id: UUID | None = None
    expected_previous_revision: str | None = Field(
        default=None, pattern=r"^[0-9a-f]{64}$"
    )
    school_year_id: UUID
    subject_id: UUID | None = None
    title: str = Field(min_length=1, max_length=200)
    source_document_reference: str = Field(min_length=1, max_length=500)
    policy_text: str = Field(min_length=1, max_length=50000)
    effective_from: date
    effective_to: date


class PolicyDraftRead(DomainRead):
    id: UUID
    series_id: UUID
    version: int
    previous_id: UUID | None
    school_year_id: UUID
    subject_id: UUID | None
    title: str
    source_document_reference: str
    policy_text: str
    effective_from: date
    effective_to: date
    created_by: UUID
    created_at: datetime
    revision: str
    status: Literal["draft"] = "draft"
    enforced: Literal[False] = False


def view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {"revision": record_revision(row)}


@router.post("", response_model=PolicyDraftRead, status_code=201)
def create_policy_draft(
    payload: PolicyDraftCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "grading_policy_drafts", GradingPolicyDraft, "grading.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            require(
                (payload.previous_id is None)
                == (payload.expected_previous_revision is None),
                "Předchozí návrh a jeho revizi je nutné zadat společně.",
                reason="grading_policy_previous_revision_required",
            )
            year = current.repo.one("school_years", id=payload.school_year_id)
            if payload.subject_id is not None:
                current.repo.one("subjects", id=payload.subject_id)
            require(
                year["starts_on"]
                <= payload.effective_from
                < payload.effective_to
                <= year["ends_on"],
                "Účinnost návrhu musí být uvnitř školního roku.",
                reason="grading_policy_interval_invalid",
            )
            series_id, version = uuid4(), 1
            if payload.previous_id is not None:
                previous = current.repo.one(
                    "grading_policy_drafts", id=payload.previous_id
                )
                actual_revision = record_revision(previous)
                if actual_revision != payload.expected_previous_revision:
                    reject("stale_revision", "Předchozí návrh se změnil.")
                require(
                    previous["school_year_id"] == payload.school_year_id
                    and previous["subject_id"] == payload.subject_id,
                    "Nová verze musí zachovat školní rok a předmět.",
                    reason="grading_policy_scope_changed",
                )
                versions = current.repo.rows(
                    "grading_policy_drafts", series_id=previous["series_id"]
                )
                require(
                    previous["version"] == max(row["version"] for row in versions),
                    "Novou verzi lze vytvořit pouze z posledního návrhu řady.",
                    reason="grading_policy_previous_not_latest",
                )
                series_id, version = previous["series_id"], previous["version"] + 1
            entity = GradingPolicyDraft(
                **payload.model_dump(
                    exclude={"command_id", "expected_previous_revision"}
                ),
                series_id=series_id,
                version=version,
                created_by=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "grading.policy_draft_created", entity)
            return PolicyDraftRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo, fresh, payload, "grading.policy_draft_create", None, apply
        )

    return current.transaction(actor, "grading.manage", action)


@router.get("", response_model=list[PolicyDraftRead])
def list_policy_drafts(
    actor: CurrentContextDep,
    session: SessionDep,
    school_year_id: UUID,
    series_id: UUID | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session, "grading_policy_drafts", GradingPolicyDraft, "grading.manage"
    )

    def read(_fresh: AccessContext) -> list[PolicyDraftRead]:
        table = current.repo.table("grading_policy_drafts")
        query = select(table).where(table.c.school_year_id == school_year_id)
        if series_id is not None:
            query = query.where(table.c.series_id == series_id)
        rows = current.repo.db.execute(
            query.order_by(table.c.created_at.desc(), table.c.id.desc())
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [PolicyDraftRead.model_validate(view(dict(row))) for row in rows]

    return current.transaction(actor, "grading.manage", read)
