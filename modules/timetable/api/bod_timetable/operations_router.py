from datetime import datetime
from typing import Literal
from uuid import UUID

from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.schemas import DomainRead
from fastapi import APIRouter, Query

from .operations import (
    ChangePreview,
    ChangePreviewRequest,
    apply_preview,
    preview,
    undo,
)
from .planning_router import router as base_router
from .planning_router import service
from .planning_schemas import PlacementResult, PlanningCommand

router = APIRouter(
    prefix=base_router.prefix,
    tags=["timetable operations"],
    dependencies=base_router.dependencies,
    responses=base_router.responses,
)


class OperationRead(DomainRead):
    id: UUID
    timetable_version_id: UUID
    revision: str
    status: Literal["preview", "applied", "undone"]
    created_at: datetime
    expires_at: datetime
    applied_at: datetime | None
    undone_by: UUID | None


@router.post(
    "/timetable-versions/{version_id}/change-previews", response_model=ChangePreview
)
def create_preview(
    version_id: UUID,
    payload: ChangePreviewRequest,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return preview(service(session), actor, version_id, payload)


@router.post("/change-previews/{preview_id}/apply", response_model=PlacementResult)
def confirm_preview(
    preview_id: UUID,
    payload: PlanningCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return apply_preview(service(session), actor, preview_id, payload)


@router.post("/operations/{operation_id}/undo", response_model=PlacementResult)
def undo_operation(
    operation_id: UUID,
    payload: PlanningCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return undo(service(session), actor, operation_id, payload)


@router.get(
    "/timetable-versions/{version_id}/operations", response_model=list[OperationRead]
)
def operations(
    version_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, readonly=True)

    def read(fresh: object) -> object:
        current.repo.one("timetable_versions", id=version_id)
        return sorted(
            [
                r
                for r in current.repo.rows(
                    "timetable_operations", timetable_version_id=version_id
                )
                if r["actor_id"] == actor.user.id
            ],
            key=lambda r: (r["created_at"], str(r["id"])),
            reverse=True,
        )[offset : offset + limit]

    return current.transaction(actor, "timetable.edit", read)
