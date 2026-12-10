from datetime import date, datetime, timedelta
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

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
from bod_core.domain.services import instant, require
from bod_core.domain.workflows import audit, service
from bod_core.operations.configuration import configuration
from bod_core.operations.service import RevisionCommand, digest, execute, reject
from bod_school.parent_access import school_today
from fastapi import APIRouter, Depends
from pydantic import Field, StrictBool, StrictInt, model_validator

from .models import AbsenceDeadlinePolicy

router = APIRouter(
    prefix="/classbook",
    tags=["absence deadlines"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class CreateDeadlinePolicy(RevisionCommand):
    effective_from: date
    enabled: StrictBool
    submission_days: StrictInt = Field(
        ge=0,
        le=365,
        description="Kalendářní dny od konce hodiny v časovém pásmu pravidla.",
    )
    reminder_days_before: StrictInt | None = Field(
        default=None, ge=0, le=365, description="Null vypíná podklad pro připomenutí."
    )
    escalation_days_after: StrictInt | None = Field(
        default=None, ge=0, le=365, description="Null vypíná podklad pro eskalaci."
    )

    @model_validator(mode="after")
    def valid_reminder(self) -> "CreateDeadlinePolicy":
        if (
            self.reminder_days_before is not None
            and self.reminder_days_before > self.submission_days
        ):
            raise ValueError("reminder_outside_deadline")
        return self


class DeadlinePolicyRead(DomainRead):
    id: UUID
    effective_from: date
    version: int
    enabled: bool
    timezone: str
    submission_days: int
    reminder_days_before: int | None
    escalation_days_after: int | None
    created_by: UUID
    created_at: datetime


class DeadlinePoliciesRead(DomainRead):
    revision: str
    current_timezone: str
    policies: list[DeadlinePolicyRead]


def policy_rows(repo: DomainRepository) -> list[dict[str, Any]]:
    return sorted(
        repo.rows("classbook_absence_deadline_policies"),
        key=lambda row: (row["effective_from"], row["version"], str(row["id"])),
    )


def policy_revision(repo: DomainRepository, rows: list[dict[str, Any]]) -> str:
    return digest({"policies": rows, "timezone": configuration(repo)["timezone"]})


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


def deadline_projection(
    row: dict[str, Any], policies: list[dict[str, Any]], now: datetime
) -> dict[str, Any]:
    lesson_day = instant(row["starts_at"]).astimezone(ZoneInfo(row["timezone"])).date()
    policy = next(
        (item for item in reversed(policies) if item["effective_from"] <= lesson_day),
        None,
    )
    unresolved = (
        row["status"] != "present"
        and not row["is_excused"]
        and row["unexcused_at"] is None
    )
    pending = unresolved and row["request_id"] is not None
    submitted_at = row.get("pending_item_submitted_at") if pending else None
    submission_source = "item" if submitted_at is not None else None
    announced_from = row.get("pending_announced_from")
    announced_to = row.get("pending_announced_to")
    request_created_at = row.get("pending_request_created_at")
    if (
        pending
        and announced_from is not None
        and announced_to is not None
        and request_created_at is not None
        and instant(announced_from) <= instant(row["starts_at"])
        and instant(announced_to) >= instant(row["ends_at"])
        and instant(request_created_at) <= instant(row["starts_at"])
    ):
        submitted_at = request_created_at
        submission_source = "notice"
    result: dict[str, Any] = {
        "deadline_policy_id": policy["id"]
        if policy and row["status"] != "present"
        else None,
        "deadline_at": None,
        "reminder_at": None,
        "escalation_at": None,
        "deadline_passed": False,
        "reminder_due": False,
        "escalation_due": False,
        "decision_required": pending,
        "submission_at": submitted_at,
        "submission_time_source": submission_source,
        "submitted_after_deadline": None,
    }
    if row["status"] == "present" or not policy or not policy["enabled"]:
        return result
    lesson_end = instant(row["ends_at"]).astimezone(ZoneInfo(policy["timezone"]))
    deadline = lesson_end + timedelta(days=policy["submission_days"])
    reminder = (
        deadline - timedelta(days=policy["reminder_days_before"])
        if policy["reminder_days_before"] is not None
        else None
    )
    escalation = (
        deadline + timedelta(days=policy["escalation_days_after"])
        if policy["escalation_days_after"] is not None
        else None
    )
    result.update(
        deadline_at=deadline,
        reminder_at=reminder,
        escalation_at=escalation,
        submitted_after_deadline=(
            instant(submitted_at) > instant(deadline)
            if submitted_at is not None
            else None
        ),
        deadline_passed=unresolved and not pending and now > deadline,
        reminder_due=unresolved
        and not pending
        and reminder is not None
        and reminder <= now,
        escalation_due=unresolved
        and not pending
        and escalation is not None
        and now > deadline
        and now >= escalation,
    )
    return result
