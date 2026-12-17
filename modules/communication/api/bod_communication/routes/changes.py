import asyncio
import json
from dataclasses import replace
from typing import Any

from bod_core.access.repository import AccessError, AccessRepository
from bod_core.access.service import AccessService
from bod_core.auth.dependencies import CurrentContextDep, SessionDep, no_store
from bod_core.auth.models import AuthSession
from bod_core.database import engine
from bod_core.domain.repository import DomainRepository
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.service import require
from bod_core.domain.workflows import service
from fastapi import APIRouter, Depends, Header, Query, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from sqlmodel import Session

from .. import changes as feed
from ..changes import ChangeAfter, ChangePage, change_page
from ..models import Conversation

router = APIRouter(
    prefix="/communication",
    tags=["communication changes"],
    dependencies=[Depends(no_store)],
    responses=ERROR_RESPONSES,
)


@router.get("/changes", response_model=ChangePage)
def changes(
    actor: CurrentContextDep,
    session: SessionDep,
    after: ChangeAfter = 0,
    limit: int = Query(100, ge=1, le=100),
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")
    return current.transaction(
        actor,
        "communication.use",
        lambda fresh: change_page(
            current.repo,
            fresh,
            feed.current_cursor(current.repo) if after == "now" else after,
            limit,
        ),
    )


@router.get(
    "/changes/stream",
    response_class=StreamingResponse,
    responses={200: {"content": {"text/event-stream": {"schema": {"type": "string"}}}}},
)
def stream_changes(
    request: Request,
    actor: CurrentContextDep,
    session: SessionDep,
    after: ChangeAfter = 0,
    last_event_id: str | None = Header(
        default=None, alias="Last-Event-ID", max_length=20
    ),
) -> StreamingResponse:
    require(
        last_event_id is None or last_event_id.isascii() and last_event_id.isdigit(),
        "Neplatný kurzor změn.",
        reason="communication_cursor_invalid",
    )
    require(
        last_event_id is None or int(last_event_id) <= 9223372036854775807,
        "Neplatný kurzor změn.",
        reason="communication_cursor_invalid",
    )
    session_id = actor.session.id
    actor = replace(
        actor, session=AuthSession.model_validate(actor.session.model_dump())
    )
    current = service(session, "conversations", Conversation, "communication.use")
    if after == "now" and last_event_id is None:
        cursor = current.transaction(
            actor, "communication.use", lambda _fresh: feed.current_cursor(current.repo)
        )
    else:
        current.access.require(actor, "communication.use")
        cursor = max(
            after if isinstance(after, int) else 0,
            int(last_event_id) if last_event_id else 0,
        )
    session.close()

    def fetch(position: int) -> ChangePage:
        with Session(engine) as db:
            access = AccessService(AccessRepository(db))
            fresh = access.refresh_actor(actor, domain=True)
            require(fresh.session.id == session_id, "Přihlášení se změnilo.")
            access.require(fresh, "communication.use")
            return change_page(DomainRepository(db), fresh, position, 100)

    async def events() -> Any:
        nonlocal cursor
        deadline = feed.stream_deadline()
        while feed.stream_open(deadline) and not await request.is_disconnected():
            try:
                page = await run_in_threadpool(fetch, cursor)
            except AccessError:
                yield "event: access_revoked\ndata: {}\n\n"
                return
            if page.changes:
                for item in page.changes:
                    cursor = item.sequence
                    data = json.dumps(
                        item.model_dump(mode="json"), separators=(",", ":")
                    )
                    yield f"id: {item.sequence}\nevent: change\ndata: {data}\n\n"
            else:
                yield ": keepalive\n\n"
            await asyncio.sleep(2)

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )
