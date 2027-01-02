"""Krátkodobé povolení souhrnu v aktuální relaci správce školy."""

from datetime import UTC, datetime, timedelta
from uuid import UUID

from bod_core.access.repository import AccessError
from bod_core.access.service import AccessContext
from bod_core.operations.models import OperationPlan
from bod_core.users.models import utcnow
from pydantic import BaseModel
from sqlmodel import Session, col, select

KIND = "community.record_summary"
DURATION = timedelta(minutes=15)


class SummaryAccess(BaseModel):
    id: UUID
    expires_at: datetime


def active_accesses(
    session: Session, actor: AccessContext, approvals: set[str]
) -> dict[str, SummaryAccess]:
    if not approvals:
        return {}
    plans = session.exec(
        select(
            OperationPlan.id, OperationPlan.revision, OperationPlan.expires_at
        ).where(
            OperationPlan.kind == KIND,
            OperationPlan.created_by == actor.user.id,
            col(OperationPlan.revision).in_(approvals),
            OperationPlan.status == "approved",
            OperationPlan.expires_at > utcnow(),
        )
    )
    result: dict[str, SummaryAccess] = {}
    for key, revision, expires in plans:
        if revision in result:
            raise AccessError("conflict", "Nejednoznačné povolení souhrnu.")
        result[revision] = SummaryAccess(id=key, expires_at=expires.replace(tzinfo=UTC))
    return result


def active_access(
    session: Session, actor: AccessContext, approval: str
) -> SummaryAccess | None:
    return active_accesses(session, actor, {approval}).get(approval)


def change_access(
    session: Session, actor: AccessContext, approval: str, revoke: UUID | None
) -> SummaryAccess | None:
    current = active_access(session, actor, approval)
    if revoke is not None:
        if current is None or revoke != current.id:
            raise AccessError("conflict", "Povolení už není platné.")
        plan = session.get(OperationPlan, current.id)
        if plan is None:
            raise AccessError("conflict", "Povolení už není dostupné.")
        plan.status = "revoked"
        plan.completed_at = utcnow()
        session.add(plan)
        return None
    if current is not None:
        raise AccessError("conflict", "Souhrn už byl povolen.")
    expires = utcnow() + DURATION
    plan = OperationPlan(
        kind=KIND,
        created_by=actor.user.id,
        revision=approval,
        data={},
        status="approved",
        expires_at=expires,
    )
    session.add(plan)
    session.flush()
    return SummaryAccess(id=plan.id, expires_at=expires)
