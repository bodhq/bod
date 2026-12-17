from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import require
from bod_core.domain.workflows import audit, service
from bod_core.operations.service import execute

from ..models import GradingPolicyConstraintDraft
from ..policy_checks import (
    CheckGrade,
    ConstraintCreate,
    ConstraintRead,
    DraftCheck,
    Finding,
)

router = domain_router("/grading/policy-drafts", "grading policy checks")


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
