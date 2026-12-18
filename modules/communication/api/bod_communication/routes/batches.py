from uuid import UUID

from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from fastapi import Query

from ..batches import BatchPlan, ConfirmBatch, Selection, Target, membership_batch, page

router = domain_router("/communication", "communication")


@router.post("/{target}/{target_id}/members/preview", response_model=BatchPlan)
def preview(
    target: Target,
    target_id: UUID,
    payload: Selection,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    result = BatchPlan.model_validate(
        membership_batch(target, target_id, payload, actor, session)
    )
    return page(result, offset, limit)


@router.post("/{target}/{target_id}/members/confirm", response_model=BatchPlan)
def confirm(
    target: Target,
    target_id: UUID,
    payload: ConfirmBatch,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return page(
        BatchPlan.model_validate(
            membership_batch(
                target, target_id, payload.selection, actor, session, payload
            )
        ),
        0,
        50,
    )
