from typing import Literal
from uuid import UUID

from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from fastapi import Query

from ..threads import (
    ThreadPage,
    ThreadSettings,
    ThreadUpdate,
    personal_threads,
    settings,
)

router = domain_router("/communication", "communication")


@router.get("/threads/{root_id}", response_model=ThreadSettings)
def get_thread(root_id: UUID, actor: CurrentContextDep, session: SessionDep) -> object:
    return settings(root_id, actor, session, None)


@router.put("/threads/{root_id}", response_model=ThreadSettings)
def update_thread(
    root_id: UUID, payload: ThreadUpdate, actor: CurrentContextDep, session: SessionDep
) -> object:
    return settings(root_id, actor, session, payload)


@router.get("/threads", response_model=ThreadPage)
def list_threads(
    actor: CurrentContextDep,
    session: SessionDep,
    scope: Literal["all", "following", "unread"] = "all",
    before: int | None = Query(None, ge=1),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    return personal_threads(actor, session, scope, before, limit)
