from datetime import datetime
from typing import Literal
from uuid import UUID

from bod_core.access.services import AccessContext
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
    actor_id: UUID
    actor_name: str
    summary: "OperationSummary"


class OperationSummary(DomainRead):
    kind: Literal["placements"] = "placements"
    added_entries: int
    removed_entries: int
    changed_entries: int
    teaching_assignment_ids: list[UUID]
    cycle_week_ids: list[UUID]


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
    scope: Literal["own", "variant"] = "own",
) -> object:
    current = service(session, readonly=True)

    def read(fresh: AccessContext) -> object:
        current.repo.one("timetable_versions", id=version_id)
        selected = sorted(
            [
                r
                for r in current.repo.rows(
                    "timetable_operations", timetable_version_id=version_id
                )
                if scope == "variant" or r["actor_id"] == fresh.user.id
            ],
            key=lambda r: (r["created_at"], str(r["id"])),
            reverse=True,
        )[offset : offset + limit]
        authors = {
            r["id"]: r
            for r in current.repo.rows("users")
            if r["id"] in {o["actor_id"] for o in selected}
        }
        result = []
        for row in selected:
            author = authors[row["actor_id"]]
            before = {e["id"]: e for e in row["before"]}
            after = {e["id"]: e for e in row["after"]}
            result.append(
                row
                | {
                    "actor_name": author["display_name"]
                    or " ".join(
                        p for p in (author["first_name"], author["last_name"]) if p
                    )
                    or author["username"],
                    "summary": OperationSummary(
                        added_entries=len(after.keys() - before.keys()),
                        removed_entries=len(before.keys() - after.keys()),
                        changed_entries=sum(
                            before[i] != after[i] for i in before.keys() & after.keys()
                        ),
                        teaching_assignment_ids=sorted(
                            {
                                UUID(p["teaching_assignment_id"])
                                for p in row["replacements"]
                            },
                            key=str,
                        ),
                        cycle_week_ids=sorted(
                            {UUID(p["cycle_week_id"]) for p in row["replacements"]},
                            key=str,
                        ),
                    ),
                }
            )
        return result

    return current.transaction(actor, "timetable.edit", read)
