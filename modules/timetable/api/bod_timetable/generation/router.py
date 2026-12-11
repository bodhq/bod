from uuid import UUID

from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from fastapi import APIRouter, Query

from ..planning_router import router as base_router
from ..planning_router import service
from ..planning_schemas import PlacementResult, PlanningCommand
from ..repository import PlanningSnapshot
from .progress import placement_result_revision
from .schemas import (
    GenerationAccept,
    GenerationCapabilities,
    GenerationPreview,
    GenerationRequest,
    GenerationResult,
    GenerationResultPage,
    GenerationRunRead,
)
from .service import accept_run, assess_acceptance, control_run, start_run

router = APIRouter(
    prefix=base_router.prefix,
    tags=["timetable generation"],
    dependencies=base_router.dependencies,
    responses=base_router.responses,
)


@router.get("/generation-capabilities", response_model=GenerationCapabilities)
def capabilities(actor: CurrentContextDep, session: SessionDep) -> object:
    current = service(session, readonly=True)
    return current.transaction(
        actor, "timetable.edit", lambda _fresh: GenerationCapabilities()
    )


@router.post(
    "/timetable-versions/{version_id}/generation-runs",
    response_model=GenerationRunRead,
    status_code=202,
)
def create_run(
    version_id: UUID,
    payload: GenerationRequest,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return start_run(service(session), actor, version_id, payload)


@router.get("/generation-runs/{run_id}", response_model=GenerationResultPage)
def run_status(
    run_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, readonly=True)

    def read(_fresh: object) -> GenerationResultPage:
        run = current.repo.one("timetable_runs", id=run_id)
        result = (
            GenerationResult.model_validate(run["result"]) if run["result"] else None
        )
        total = len(result.replacements) if result else 0
        differences = len(result.differences) if result else 0
        if result:
            assess_acceptance(current, PlanningSnapshot(current.repo), run, result)
            result.replacements = result.replacements[offset : offset + limit]
            result.differences = result.differences[offset : offset + limit]
        return GenerationResultPage(
            result_revision=placement_result_revision(run["result"])
            if run["result"]
            else None,
            run=GenerationRunRead.model_validate(
                run | {"has_result": result is not None}
            ),
            result=result,
            total_replacements=total,
            total_differences=differences,
            offset=offset,
            limit=limit,
        )

    return current.transaction(actor, "timetable.edit", read)


@router.get(
    "/timetable-versions/{version_id}/generation-runs",
    response_model=list[GenerationRunRead],
)
def list_runs(
    version_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, readonly=True)
    return current.transaction(
        actor,
        "timetable.edit",
        lambda _fresh: [
            r | {"has_result": r["result"] is not None}
            for r in sorted(
                current.repo.rows("timetable_runs", timetable_version_id=version_id),
                key=lambda r: (r["created_at"], str(r["id"])),
                reverse=True,
            )[offset : offset + limit]
        ],
    )


@router.post("/generation-runs/{run_id}/accept", response_model=PlacementResult)
def accept(
    run_id: UUID,
    payload: GenerationAccept,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return accept_run(service(session), actor, run_id, payload)


@router.post("/generation-runs/{run_id}/cancel", response_model=GenerationRunRead)
def cancel(
    run_id: UUID,
    payload: PlanningCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return control_run(service(session), actor, run_id, payload, False)


@router.post("/generation-runs/{run_id}/restart", response_model=GenerationRunRead)
def restart(
    run_id: UUID,
    payload: PlanningCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return control_run(service(session), actor, run_id, payload, True)


@router.get("/generation-runs/{run_id}/preview", response_model=GenerationPreview)
def run_preview(run_id: UUID, actor: CurrentContextDep, session: SessionDep) -> object:
    from .preview import preview

    current = service(session, readonly=True)
    return current.transaction(
        actor,
        "timetable.edit",
        lambda _fresh: preview(current, current.repo.one("timetable_runs", id=run_id)),
    )
