import hashlib
import logging
import secrets
from dataclasses import replace
from datetime import date, timedelta
from typing import Annotated, Any
from urllib.parse import unquote, urlsplit, urlunsplit
from uuid import UUID

from bod_core.access.repository import AccessError
from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.auth.models import AuthSession
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.service import authorize, require
from bod_core.operations.configuration import school_zone
from bod_core.users.models import utcnow
from fastapi import APIRouter, Depends, Header, Request, Response
from fastapi.security import HTTPBasic, HTTPBasicCredentials

from ..calendar import (
    SubscriptionCreate,
    SubscriptionCreated,
    SubscriptionRead,
    calendar_content,
    personal_scope,
)
from ..models import CalendarSubscriptions
from ..planning import service


class CalendarAccessLogFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        message = record.getMessage()
        return "/timetable/calendar-feed" not in unquote(unquote(message))


logging.getLogger("uvicorn.access").addFilter(CalendarAccessLogFilter())

router = APIRouter(
    prefix="/timetable", tags=["personal calendars"], responses=ERROR_RESPONSES
)

CALENDAR_RESPONSES: dict[int | str, dict[str, Any]] = {
    200: {
        "content": {"text/calendar": {"schema": {"type": "string", "format": "binary"}}}
    },
    304: {"description": "Kalendář se nezměnil."},
}
calendar_auth = HTTPBasic(auto_error=False)


@router.post(
    "/calendar-subscriptions",
    response_model=SubscriptionCreated,
    status_code=201,
    dependencies=[Depends(mutation_guard), Depends(no_store)],
)
def create_subscription(
    payload: SubscriptionCreate,
    request: Request,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session)

    def action(fresh: AccessContext) -> dict[str, Any]:
        target = personal_scope(current, fresh, payload.student_id)
        require(fresh.active_role_code is not None, "Vyber aktivní roli.")
        token = secrets.token_urlsafe(32)
        entity = CalendarSubscriptions(
            owner_id=fresh.user.id,
            student_id=target,
            role_code=fresh.active_role_code,
            token_hash=hashlib.sha256(token.encode("ascii")).hexdigest(),
        )
        current.repo.add(entity)
        current.repo.flush()
        current.access.repo.audit(
            fresh,
            "timetable.calendar_subscription_created",
            "timetable_calendar_subscriptions",
            str(entity.id),
            after={"student_id": str(target) if target else None},
            operation="created",
        )
        url = urlsplit(str(request.url_for("calendar_subscription_feed")))
        secret_url = urlunsplit(
            (url.scheme, f"{token}:@{url.netloc}", url.path, url.query, url.fragment)
        )
        return entity.model_dump(exclude={"token_hash"}) | {"url": secret_url}

    return current.transaction(actor, "timetable.read", action)


@router.get(
    "/calendar-subscriptions",
    response_model=list[SubscriptionRead],
    dependencies=[Depends(no_store)],
)
def list_subscriptions(actor: CurrentContextDep, session: SessionDep) -> object:
    current = service(session, readonly=True)
    return current.transaction(
        actor,
        "profile.self.read",
        lambda fresh: current.repo.rows(
            "timetable_calendar_subscriptions", owner_id=fresh.user.id
        ),
    )


@router.delete(
    "/calendar-subscriptions/{subscription_id}",
    status_code=204,
    dependencies=[Depends(mutation_guard), Depends(no_store)],
)
def revoke_subscription(
    subscription_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> Response:
    current = service(session)

    def action(fresh: AccessContext) -> None:
        entity = current.repo.entity(CalendarSubscriptions, {"id": subscription_id})
        authorize(entity.owner_id == fresh.user.id, "Odběr patří jinému uživateli.")
        if entity.revoked_at is None:
            entity.revoked_at = utcnow()
            current.repo.add(entity)
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "timetable.calendar_subscription_revoked",
                "timetable_calendar_subscriptions",
                str(entity.id),
                operation="updated",
            )

    current.transaction(actor, "profile.self.read", action)
    return Response(status_code=204)


def calendar_response(
    content: bytes, if_none_match: str | None, *, attachment: bool = False
) -> Response:
    etag = '"' + hashlib.sha256(content).hexdigest() + '"'
    headers = {
        "ETag": etag,
        "Cache-Control": "private, no-cache",
        "X-Content-Type-Options": "nosniff",
    }
    if attachment:
        headers["Content-Disposition"] = 'attachment; filename="timetable.ics"'
    if if_none_match and any(
        tag.strip().removeprefix("W/") in {etag, "*"}
        for tag in if_none_match.split(",")
    ):
        return Response(status_code=304, headers=headers)
    return Response(content=content, media_type="text/calendar", headers=headers)


@router.get(
    "/calendar-export.ics",
    dependencies=[Depends(no_store)],
    response_class=Response,
    responses=CALENDAR_RESPONSES,
)
def calendar_export(
    actor: CurrentContextDep,
    session: SessionDep,
    date_from: date,
    date_to: date,
    student_id: UUID | None = None,
    if_none_match: str | None = Header(default=None),
) -> Response:
    current = service(session, readonly=True)
    content = current.transaction(
        actor,
        "timetable.read",
        lambda fresh: calendar_content(current, fresh, student_id, date_from, date_to),
    )
    return calendar_response(content, if_none_match, attachment=True)


@router.get(
    "/calendar-feed.ics",
    name="calendar_subscription_feed",
    response_class=Response,
    responses=CALENDAR_RESPONSES,
)
def calendar_subscription_feed(
    session: SessionDep,
    credentials: Annotated[HTTPBasicCredentials | None, Depends(calendar_auth)],
    if_none_match: str | None = Header(default=None),
) -> Response:
    if credentials is None or credentials.password:
        raise AccessError("not_found", "Odběr není dostupný.")
    token = credentials.username
    if len(token) != 43 or not all(
        c.isascii() and (c.isalnum() or c in "-_") for c in token
    ):
        raise AccessError("not_found", "Odběr není dostupný.")
    current = service(session, readonly=True)
    try:
        current.access.repo.lock_authorization()
        current.repo.lock_school(shared=True)
        hashed = hashlib.sha256(token.encode("ascii")).hexdigest()
        rows = current.repo.rows("timetable_calendar_subscriptions", token_hash=hashed)
        if not rows or rows[0]["revoked_at"] is not None:
            raise AccessError("not_found", "Odběr není dostupný.")
        subscription = rows[0]
        user = current.access.repo.user(subscription["owner_id"])
        if not user.is_active:
            raise AccessError("not_found", "Odběr není dostupný.")
        synthetic = AuthSession.model_construct(
            user_id=user.id, active_role_code=subscription["role_code"]
        )
        actor = current.access.context(user, synthetic)
        current.access.require(actor, "timetable.read")
        actor = replace(actor, permissions={"timetable.read"})
        today = utcnow().astimezone(school_zone(current.repo)).date()
        content = calendar_content(
            current,
            actor,
            subscription["student_id"],
            today - timedelta(days=30),
            today + timedelta(days=63),
        )
        current.repo.commit()
        return calendar_response(content, if_none_match)
    except Exception:
        current.repo.rollback()
        raise
