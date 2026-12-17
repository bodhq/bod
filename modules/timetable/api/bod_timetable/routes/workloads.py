from uuid import UUID

from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router

from ..workloads import ConfirmWorkloads, WorkloadResult, Workloads, workloads

router = domain_router("/timetable/teaching-plans", "timetable planning")


@router.post("/{plan_id}/workloads/preview", response_model=WorkloadResult)
def preview(
    plan_id: UUID, payload: Workloads, actor: CurrentContextDep, session: SessionDep
) -> object:
    return workloads(plan_id, payload, actor, session)


@router.post("/{plan_id}/workloads/confirm", response_model=WorkloadResult)
def confirm(
    plan_id: UUID,
    payload: ConfirmWorkloads,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return workloads(plan_id, payload, actor, session)
