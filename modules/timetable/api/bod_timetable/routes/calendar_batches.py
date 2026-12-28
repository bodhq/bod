from uuid import UUID

from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from fastapi import APIRouter, Query

from ..calendar_batches import (
    APPLY,
    UNDO,
    ApplyDaysOff,
    CalendarBatchPreview,
    CalendarBatchResult,
    CalendarSelection,
    calendar_service,
    evaluate,
    history,
    persist,
)
from ..czech_terms import CzechProposals, proposals
from ..planning import command
from ..planning_schemas import PlanningCommand

router = APIRouter(prefix="/teaching-plans/{plan_id}/calendar-batches")


@router.get("/proposals", response_model=CzechProposals)
def proposed_days_off(
    plan_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    region: str | None = Query(None, max_length=100),
) -> object:
    current = calendar_service(session)

    def read(_: object) -> CzechProposals:
        plan = current.repo.one("teaching_plans", id=plan_id)
        year = current.repo.one("school_years", id=plan["school_year_id"])
        return proposals(year["starts_on"], year["ends_on"], region)

    return current.transaction(actor, "timetable.edit", read)


@router.post("/preview", response_model=CalendarBatchPreview)
def preview_days_off(
    plan_id: UUID,
    payload: CalendarSelection,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = calendar_service(session)
    return current.transaction(
        actor,
        "timetable.edit",
        lambda fresh: evaluate(current, fresh, plan_id, payload),
    )


@router.post("", response_model=CalendarBatchResult)
def apply_days_off(
    plan_id: UUID, payload: ApplyDaysOff, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = calendar_service(session)
    return command(
        current,
        actor,
        payload,
        APPLY,
        plan_id,
        lambda fresh, _: persist(
            current, fresh, plan_id, payload, payload.expected_revision
        ),
        verify_revision=False,
    )


@router.get("", response_model=list[CalendarBatchResult])
def calendar_batch_history(
    plan_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = calendar_service(session)
    return current.transaction(
        actor,
        "timetable.edit",
        lambda _: history(current, plan_id, offset=offset, limit=limit),
    )


@router.post("/{batch_id}/undo-preview", response_model=CalendarBatchPreview)
def preview_calendar_undo(
    plan_id: UUID, batch_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = calendar_service(session)
    return current.transaction(
        actor,
        "timetable.edit",
        lambda fresh: evaluate(current, fresh, plan_id, batch_id),
    )


class UndoCalendarBatch(PlanningCommand):
    teaching_plan_id: UUID


@router.post("/{batch_id}/undo", response_model=CalendarBatchResult)
def undo_calendar_batch(
    plan_id: UUID,
    batch_id: UUID,
    payload: UndoCalendarBatch,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    from bod_core.domain.service import require

    require(plan_id == payload.teaching_plan_id, "Dávka patří jinému plánu.")
    current = calendar_service(session)
    return command(
        current,
        actor,
        payload,
        UNDO,
        batch_id,
        lambda fresh, _: persist(
            current, fresh, plan_id, batch_id, payload.expected_revision
        ),
        verify_revision=False,
    )
