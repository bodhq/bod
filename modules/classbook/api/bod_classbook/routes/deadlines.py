from typing import Any

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import require
from bod_core.domain.workflows import audit, service
from bod_core.operations.configuration import configuration
from bod_core.operations.service import execute, reject
from bod_school.parent_access import school_today

from ..deadlines import (
    CreateDeadlinePolicy,
    DeadlinePoliciesRead,
    DeadlinePolicyRead,
    policy_revision,
    policy_rows,
)
from ..models import AbsenceDeadlinePolicy

router = domain_router("/classbook", "absence deadlines")


@router.get("/absence-deadline-policies", response_model=DeadlinePoliciesRead)
def policies(actor: CurrentContextDep, session: SessionDep) -> object:
    """Vrátí časovou osu pravidel a revizi pro vložení nové verze."""
    current = service(
        session,
        "classbook_absence_deadline_policies",
        AbsenceDeadlinePolicy,
        "classbook.manage",
    )
    permission = (
        "classbook.manage"
        if "classbook.manage" in actor.permissions
        else "attendance.excuse"
    )

    def read(_fresh: AccessContext) -> DeadlinePoliciesRead:
        rows = policy_rows(current.repo)
        return DeadlinePoliciesRead(
            revision=policy_revision(current.repo, rows),
            current_timezone=configuration(current.repo)["timezone"],
            policies=[DeadlinePolicyRead.model_validate(row) for row in rows],
        )

    return current.transaction(actor, permission, read)


@router.post(
    "/absence-deadline-policies", response_model=DeadlinePolicyRead, status_code=201
)
def create_policy(
    payload: CreateDeadlinePolicy, actor: CurrentContextDep, session: SessionDep
) -> object:
    """Vloží pravidlo od zvoleného dne; předání ani rozhodnutí tím nevzniká."""
    current = service(
        session,
        "classbook_absence_deadline_policies",
        AbsenceDeadlinePolicy,
        "classbook.manage",
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            rows = policy_rows(current.repo)
            revision = policy_revision(current.repo, rows)
            if payload.expected_revision != revision:
                reject(
                    "stale_revision",
                    "Pravidla omlouvání se změnila.",
                    current_revision=revision,
                )
            today = school_today(current.repo)
            require(
                payload.effective_from >= today,
                "Pravidlo nelze zavést zpětně.",
                reason="absence_policy_retroactive",
            )
            same_day = [
                row for row in rows if row["effective_from"] == payload.effective_from
            ]
            require(
                not same_day or payload.effective_from > today,
                "Již účinné pravidlo nelze přepsat pro stejný den.",
                reason="absence_policy_date_conflict",
            )
            entity = AbsenceDeadlinePolicy(
                effective_from=payload.effective_from,
                version=max((row["version"] for row in same_day), default=0) + 1,
                enabled=payload.enabled,
                timezone=configuration(current.repo)["timezone"],
                submission_days=payload.submission_days,
                reminder_days_before=payload.reminder_days_before,
                escalation_days_after=payload.escalation_days_after,
                created_by=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "classbook.absence_policy_created", entity)
            return DeadlinePolicyRead.model_validate(entity).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "classbook.absence_policy_create", None, apply
        )

    return current.transaction(actor, "classbook.manage", action)
