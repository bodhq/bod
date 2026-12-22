import re
import secrets
from datetime import datetime, timedelta
from uuid import UUID, uuid4

from fastapi import Response
from sqlalchemy import delete, select
from sqlmodel import col

from bod_core.access.service import AccessContext, AccessService
from bod_core.config import settings
from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainRead
from bod_core.notifications.models import NotificationEvent
from bod_core.notifications.service import deliver
from bod_core.users.models import utcnow

from .methods import digest
from .models import LoginHistory

HISTORY_LIMIT = 50
HISTORY_DAYS = 90
DEVICE_COOKIE = "bod_browser"


class LoginEntry(DomainRead):
    id: UUID
    created_at: datetime
    method: str
    new_device: bool
    user_agent: str | None


def alert(service: AccessService, user_id: UUID, event_type: str) -> None:
    # bez adresy, nazvu zarizeni a citlivych udaju v oznameni i v push fronte
    event = NotificationEvent(
        deduplication_key=f"{event_type}:{uuid4()}",
        event_type=event_type,
        source_type="account_security",
        source_id=str(user_id),
        parameters={},
        recipients=[str(user_id)],
    )
    repo = DomainRepository(service.repo.db)
    repo.add(event)
    repo.flush()
    deliver(repo, event.model_dump())


def record_login(
    service: AccessService, context: AccessContext, method: str, browser: str | None
) -> str:
    user_id = context.user.id
    token = (
        browser
        if browser and re.fullmatch(r"[a-zA-Z0-9_-]{43}", browser)
        else secrets.token_urlsafe(32)
    )
    fingerprint = digest(f"{user_id}:{token}")
    db = service.repo.db
    known = db.scalar(
        select(LoginHistory)
        .where(
            col(LoginHistory.user_id) == user_id,
            col(LoginHistory.device_hash) == fingerprint,
            col(LoginHistory.created_at) > utcnow() - timedelta(days=HISTORY_DAYS),
        )
        .limit(1)
    )
    row = LoginHistory(
        user_id=user_id,
        method=method,
        user_agent=context.session.user_agent,
        device_hash=fingerprint,
        new_device=known is None,
    )
    db.add(row)
    db.flush()
    old = (
        select(col(LoginHistory.id))
        .where(col(LoginHistory.user_id) == user_id)
        .order_by(col(LoginHistory.created_at).desc(), col(LoginHistory.id))
        .offset(HISTORY_LIMIT)
    )
    db.execute(
        delete(LoginHistory)
        .where(col(LoginHistory.id).in_(old))
        .execution_options(synchronize_session=False)
    )
    if row.new_device:
        alert(service, user_id, "identity.new_browser")
    return token


def set_browser(response: Response, token: str) -> None:
    response.set_cookie(
        DEVICE_COOKIE,
        token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/api/v1/auth",
        max_age=HISTORY_DAYS * 86400,
    )
