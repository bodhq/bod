from datetime import date
from typing import Literal
from uuid import UUID

from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from fastapi import APIRouter, Query

from .analysis import (
    ReadinessResource,
    ReadinessStatus,
    SchoolReadiness,
    TimetableAnalysis,
    analyze,
    readiness,
)
from .planning_router import router as base_router
from .planning_router import service
from .repository import PlanningSnapshot

router = APIRouter(
    prefix=base_router.prefix,
    tags=["timetable analysis"],
    dependencies=base_router.dependencies,
    responses=base_router.responses,
)


@router.get(
    "/timetable-versions/{version_id}/analysis", response_model=TimetableAnalysis
)
def analysis(
    version_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    date_from: date | None = None,
    date_to: date | None = None,
    entity_type: Literal["school", "class", "group", "teacher", "room"] = "school",
    entity_id: UUID | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    issue_offset: int = Query(0, ge=0),
    issue_limit: int = Query(100, ge=1, le=100),
) -> object:
    current = service(session, readonly=True)
    return current.transaction(
        actor,
        "timetable.edit",
        lambda _fresh: analyze(
            current,
            PlanningSnapshot(current.repo),
            version_id,
            date_from=date_from,
            date_to=date_to,
            entity_type=entity_type,
            entity_id=entity_id,
            offset=offset,
            limit=limit,
            issue_offset=issue_offset,
            issue_limit=issue_limit,
        ),
    )


@router.get(
    "/timetable-versions/{version_id}/readiness", response_model=SchoolReadiness
)
def school_readiness(
    version_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    status: ReadinessStatus | None = None,
    resource_type: ReadinessResource | None = None,
    code: str | None = None,
    cycle_week_id: UUID | None = None,
) -> object:
    current = service(session, readonly=True)
    return current.transaction(
        actor,
        "timetable.edit",
        lambda _fresh: readiness(
            current,
            PlanningSnapshot(current.repo),
            version_id,
            offset,
            limit,
            status=status,
            resource_type=resource_type,
            code=code,
            cycle_week_id=cycle_week_id,
        ),
    )
