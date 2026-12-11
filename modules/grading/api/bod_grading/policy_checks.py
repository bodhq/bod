from datetime import datetime
from decimal import Decimal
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
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.services import require
from bod_core.domain.workflows import audit, service
from bod_core.operations.service import IdempotentCommand, execute
from fastapi import APIRouter, Depends
from pydantic import Field

from .models import GradingPolicyConstraintDraft

router = APIRouter(
    prefix="/grading/policy-drafts",
    tags=["grading policy checks"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)
Severity = Literal["error", "warning", "human_review"]


class ConstraintCreate(IdempotentCommand):
    min_weight: Decimal = Field(gt=0, max_digits=12, decimal_places=4)
    max_weight: Decimal = Field(gt=0, max_digits=12, decimal_places=4)
    allowed_values: list[str] = Field(min_length=1, max_length=100)
    severity: Severity


class ConstraintRead(DomainRead):
    id: UUID
    policy_draft_id: UUID
    min_weight: Decimal
    max_weight: Decimal
    allowed_values: list[str]
    severity: Severity
    created_by: UUID
    created_at: datetime
    enforced: Literal[False] = False


class CheckGrade(DomainInput):
    weight: Decimal = Field(gt=0, max_digits=12, decimal_places=4)
    scale: list[str] = Field(min_length=1, max_length=20)


class Finding(DomainRead):
    code: Literal[
        "weight_below_minimum", "weight_above_maximum", "scale_value_not_allowed"
    ]
    severity: Severity
    field: Literal["weight", "scale"]
    value: str | None = None


class DraftCheck(DomainRead):
    policy_draft_id: UUID
    enforced: Literal[False] = False
    findings: list[Finding]


@router.post(
    "/{policy_draft_id}/constraints", response_model=ConstraintRead, status_code=201
)
def create_constraints(
    policy_draft_id: UUID,
    payload: ConstraintCreate,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session,
        "grading_policy_constraint_drafts",
        GradingPolicyConstraintDraft,
        "grading.manage",
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            current.repo.one("grading_policy_drafts", id=policy_draft_id)
            require(payload.min_weight <= payload.max_weight, "Neplatný rozsah vah.")
            require(
                len(payload.allowed_values) == len(set(payload.allowed_values))
                and all(
                    value.strip() and len(value) <= 100
                    for value in payload.allowed_values
                ),
                "Položky škály musí být jedinečné a neprázdné.",
            )
            entity = GradingPolicyConstraintDraft(
                **payload.model_dump(exclude={"command_id"}),
                policy_draft_id=policy_draft_id,
                created_by=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "grading.policy_constraints_drafted", entity)
            return ConstraintRead.model_validate(entity).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "grading.policy_constraints_draft",
            policy_draft_id,
            apply,
        )

    return current.transaction(actor, "grading.manage", action)


@router.post("/{policy_draft_id}/check-grade", response_model=DraftCheck)
def check_draft(
    policy_draft_id: UUID,
    payload: CheckGrade,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session,
        "grading_policy_constraint_drafts",
        GradingPolicyConstraintDraft,
        "grading.manage",
    )

    def read(_fresh: AccessContext) -> DraftCheck:
        row = current.repo.one(
            "grading_policy_constraint_drafts", policy_draft_id=policy_draft_id
        )
        findings = []
        if payload.weight < row["min_weight"]:
            findings.append(
                Finding(
                    code="weight_below_minimum",
                    severity=row["severity"],
                    field="weight",
                    value=str(row["min_weight"]),
                )
            )
        if payload.weight > row["max_weight"]:
            findings.append(
                Finding(
                    code="weight_above_maximum",
                    severity=row["severity"],
                    field="weight",
                    value=str(row["max_weight"]),
                )
            )
        findings.extend(
            Finding(
                code="scale_value_not_allowed",
                severity=row["severity"],
                field="scale",
                value=value,
            )
            for value in payload.scale
            if value not in row["allowed_values"]
        )
        return DraftCheck(policy_draft_id=policy_draft_id, findings=findings)

    return current.transaction(actor, "grading.manage", read)
