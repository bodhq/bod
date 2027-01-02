import json
import logging
import threading
from datetime import timedelta
from uuid import UUID

from sqlalchemy import Engine, or_, select
from sqlmodel import Session, col

from bod_core.domain.repository import DomainRepository
from bod_core.users.models import User, utcnow

from .mfa import cipher
from .models import IdentityDelivery, IdentityToken

logger = logging.getLogger(__name__)
_stopping = threading.Event()
_thread: threading.Thread | None = None


def _next(engine: Engine) -> UUID | None:
    with Session(engine) as session:
        item = session.scalars(
            select(IdentityDelivery)
            .where(
                or_(
                    col(IdentityDelivery.status) == "pending",
                    (col(IdentityDelivery.status) == "sending")
                    & (
                        col(IdentityDelivery.claimed_at)
                        < utcnow() - timedelta(seconds=60)
                    ),
                ),
                col(IdentityDelivery.available_at) <= utcnow(),
            )
            .order_by(col(IdentityDelivery.available_at), col(IdentityDelivery.id))
            .with_for_update(skip_locked=True)
            .limit(1)
        ).first()
        if item is None:
            return None
        item.status = "sending"
        item.claimed_at = utcnow()
        item.attempts += 1
        session.add(item)
        session.commit()
        return item.id


def _send(engine: Engine, identity: UUID) -> None:
    from .identity import activation_allowed, deliver, token_available

    try:
        with Session(engine) as session:
            item = session.get(IdentityDelivery, identity)
            if item is None or item.status != "sending":
                return
            token = session.get(IdentityToken, item.token_id)
            user = session.get(User, token.user_id) if token else None
            if (
                token is None
                or token.delivery_method != "email"
                or not token_available(token)
                or user is None
                or user.email != token.address
                or (
                    not activation_allowed(
                        DomainRepository(session), user, token.address
                    )
                    if token.purpose == "account_activation"
                    else not user.is_active
                )
            ):
                item.status = "cancelled"
                item.finished_at = utcnow()
                session.add(item)
                session.commit()
                return
            payload = json.loads(
                cipher().decrypt(item.encrypted_payload.encode()).decode()
            )
        deliver(payload["address"], payload["purpose"], payload["token"])
    except Exception:
        logger.warning("Doručení ověřovací zprávy se nezdařilo.")
        with Session(engine) as session:
            failed = session.get(IdentityDelivery, identity)
            if failed:
                failed.status = "failed" if failed.attempts >= 3 else "pending"
                failed.available_at = utcnow() + timedelta(seconds=30 * failed.attempts)
                session.add(failed)
                session.commit()
        return
    with Session(engine) as session:
        sent = session.get(IdentityDelivery, identity)
        if sent:
            sent.status = "sent"
            sent.finished_at = utcnow()
            session.add(sent)
            session.commit()


def _run(engine: Engine) -> None:
    while not _stopping.is_set():
        try:
            identity = _next(engine)
            if identity:
                _send(engine, identity)
                continue
        except Exception:
            logger.warning("Pracovník ověřovacích zpráv není dostupný.")
        _stopping.wait(1)


def start(engine: Engine) -> None:
    global _thread
    _stopping.clear()
    _thread = threading.Thread(
        target=_run, args=(engine,), name="identity-delivery", daemon=True
    )
    _thread.start()


def stop() -> None:
    _stopping.set()
    if _thread:
        _thread.join(timeout=12)
