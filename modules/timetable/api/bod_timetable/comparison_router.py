from uuid import UUID

from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from fastapi import APIRouter, Query

from .comparison import SnapshotComparison, SnapshotRead, compare, create_snapshot
from .planning_router import router as base_router
from .planning_router import service
from .planning_schemas import PlanningCommand

router = APIRouter(
    prefix=base_router.prefix,
    tags=["timetable comparison"],
    dependencies=base_router.dependencies,
    responses=base_router.responses,
)


@router.post(
    "/timetable-versions/{version_id}/snapshots",
    response_model=SnapshotRead,
    status_code=201,
)
def snapshot(
    version_id: UUID,
    payload: PlanningCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return create_snapshot(service(session), actor, version_id, payload)


@router.get(
    "/timetable-versions/{version_id}/snapshots", response_model=list[SnapshotRead]
)
def snapshots(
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
        lambda _fresh: sorted(
            current.repo.rows("timetable_snapshots", timetable_version_id=version_id),
            key=lambda r: (r["created_at"], str(r["id"])),
            reverse=True,
        )[offset : offset + limit],
    )


@router.get("/snapshot-comparison", response_model=SnapshotComparison)
def comparison(
    before_snapshot_id: UUID,
    after_snapshot_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    metric_offset: int = Query(0, ge=0),
    metric_limit: int = Query(100, ge=1, le=100),
) -> object:
    current = service(session, readonly=True)
    return current.transaction(
        actor,
        "timetable.edit",
        lambda _fresh: compare(
            current,
            before_snapshot_id,
            after_snapshot_id,
            offset,
            limit,
            metric_offset,
            metric_limit,
        ),
    )
