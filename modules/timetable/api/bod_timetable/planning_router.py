from dataclasses import replace
from uuid import UUID

from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.router import ERROR_RESPONSES
from fastapi import APIRouter, Depends
from pydantic import Field

from .block_management import BlockResult, BlockWrite, save_block
from .cycle_management import cycle_overview, replace_cycle
from .planning import apply_placements, command
from .planning_schemas import (
    ApplyPlacements,
    CycleOverview,
    CycleResult,
    PlacementResult,
    PlanningCommand,
    PlanningErrorResponse,
    RecommendationRequest,
    RecommendationResult,
    ReplaceCycle,
)
from .recommendations import recommend
from .replacement import (
    ReplacementCommand,
    ReplacementPreview,
    ReplacementPreviewRequest,
    confirm_replacement,
    preview_replacement,
)
from .repository import PlanningSnapshot
from .resources import RESOURCES
from .schemas import TimetableVersionsRead
from .services import TimetableService

router = APIRouter(
    prefix="/timetable",
    tags=["timetable planning"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES | {409: {"model": PlanningErrorResponse}},
)


def service(session: SessionDep, *, readonly: bool = False) -> TimetableService:
    resource = next(r for r in RESOURCES if r.name == "timetable_versions")
    return TimetableService(session, replace(resource, shared_lock=readonly))


@router.get(
    "/timetable-versions/{version_id}/replacement-preview",
    response_model=ReplacementPreview,
)
def replacement_preview(
    version_id: UUID,
    original_version_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, readonly=True)
    return current.transaction(
        actor,
        "timetable.publish",
        lambda _fresh: preview_replacement(current, original_version_id, version_id),
    )


@router.post(
    "/timetable-versions/{version_id}/replacement-preview",
    response_model=ReplacementPreview,
)
def replacement_preview_with_mappings(
    version_id: UUID,
    payload: ReplacementPreviewRequest,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, readonly=True)
    return current.transaction(
        actor,
        "timetable.publish",
        lambda _fresh: preview_replacement(
            current,
            payload.original_version_id,
            version_id,
            payload.mappings,
            payload.retire_occurrence_ids,
        ),
    )


@router.post(
    "/timetable-versions/{version_id}/replace-published-command",
    response_model=TimetableVersionsRead,
)
def replacement_confirm(
    version_id: UUID,
    payload: ReplacementCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return confirm_replacement(service(session), actor, version_id, payload)


@router.put("/teaching-blocks/{block_id}/command", response_model=BlockResult)
def write_block(
    block_id: UUID, payload: BlockWrite, actor: CurrentContextDep, session: SessionDep
) -> object:
    return save_block(service(session), actor, block_id, payload)


@router.get("/teaching-plans/{plan_id}/cycle", response_model=CycleOverview)
def read_cycle(plan_id: UUID, actor: CurrentContextDep, session: SessionDep) -> object:
    current = service(session, readonly=True)
    return current.transaction(
        actor,
        "timetable.edit",
        lambda _fresh: cycle_overview(PlanningSnapshot(current.repo), plan_id),
    )


@router.put("/teaching-plans/{plan_id}/cycle", response_model=CycleResult)
def write_cycle(
    plan_id: UUID, payload: ReplaceCycle, actor: CurrentContextDep, session: SessionDep
) -> object:
    return replace_cycle(service(session), actor, plan_id, payload)


@router.post(
    "/timetable-versions/{version_id}/placement-recommendations",
    response_model=RecommendationResult,
)
def placement_recommendations(
    version_id: UUID,
    payload: RecommendationRequest,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    """Doporučení navazujících hodin bez změny rozvrhu nebo auditu."""
    return recommend(service(session, readonly=True), actor, version_id, payload)


@router.post(
    "/timetable-versions/{version_id}/placements", response_model=PlacementResult
)
def write_placements(
    version_id: UUID,
    payload: ApplyPlacements,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    """Atomická náhrada celých rozvrhů zadaných dvojic zadání a typu týdne."""
    return apply_placements(service(session), actor, version_id, payload)


class CloneCommand(PlanningCommand):
    name: str = Field(min_length=1, max_length=150)
    plan_name: str = Field(min_length=1, max_length=150)


@router.post(
    "/timetable-versions/{version_id}/clone-command",
    response_model=TimetableVersionsRead,
    status_code=201,
)
def safe_clone(
    version_id: UUID,
    payload: CloneCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    from .cloning import clone_version

    current = service(session)
    return command(
        current,
        actor,
        payload,
        "clone",
        version_id,
        lambda fresh, _snapshot: TimetableVersionsRead.model_validate(
            clone_version(
                current,
                fresh,
                version_id,
                payload.name,
                payload.plan_name,
                _actor=fresh,
            )
        ),
    )


@router.post(
    "/timetable-versions/{version_id}/publish-command",
    response_model=TimetableVersionsRead,
)
def safe_publish(
    version_id: UUID,
    payload: PlanningCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session)
    return command(
        current,
        actor,
        payload,
        "publish",
        version_id,
        lambda fresh, _snapshot: TimetableVersionsRead.model_validate(
            current.publish(fresh, {"id": version_id}, _actor=fresh)
        ),
        permission="timetable.publish",
    )
