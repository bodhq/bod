import base64
import ipaddress
import json
import logging
import socket
import threading
from datetime import timedelta
from functools import lru_cache
from typing import Any
from urllib.parse import urlsplit
from uuid import UUID

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from sqlalchemy import Engine, or_, select
from sqlmodel import Session, col

from bod_core.access.repository import AccessRepository
from bod_core.access.service import AccessService
from bod_core.auth.mfa import cipher
from bod_core.auth.models import AuthSession
from bod_core.config import settings
from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import instant, require
from bod_core.exceptions import AppException
from bod_core.users.models import User, utcnow

from .models import Notification, PushDelivery, PushDevice
from .service import allowed

logger = logging.getLogger(__name__)
_stopping = threading.Event()
_thread: threading.Thread | None = None
MAX_ATTEMPTS = 5
MAX_AGE = timedelta(days=1)


def encode(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).rstrip(b"=").decode()


def decode(value: str) -> bytes:
    return base64.b64decode(
        value + "=" * (-len(value) % 4), altchars=b"-_", validate=True
    )


@lru_cache(maxsize=2)
def private_key(value: str) -> ec.EllipticCurvePrivateKey:
    key = serialization.load_der_private_key(decode(value), password=None)
    if not isinstance(key, ec.EllipticCurvePrivateKey) or not isinstance(
        key.curve, ec.SECP256R1
    ):
        raise ValueError("VAPID vyžaduje soukromý klíč P-256.")
    return key


def public_configuration() -> dict[str, Any]:
    reason = "push_disabled"
    public = None
    if settings.push_enabled:
        reason = "push_configuration_incomplete"
        if (
            settings.push_vapid_private_key
            and settings.push_vapid_subject
            and settings.credential_encryption_key
            and settings.push_allowed_hosts
        ):
            try:
                subject = settings.push_vapid_subject
                url = urlsplit(subject)
                valid = (
                    url.scheme == "mailto"
                    and "@" in url.path
                    or url.scheme == "https"
                    and bool(url.hostname)
                )
                if not valid:
                    raise ValueError("Neplatný kontakt VAPID.")
                key = private_key(settings.push_vapid_private_key.get_secret_value())
                public = encode(
                    key.public_key().public_bytes(
                        serialization.Encoding.X962,
                        serialization.PublicFormat.UncompressedPoint,
                    )
                )
                cipher()
                reason = "push_available"
            except (ValueError, TypeError, AppException):
                reason = "push_configuration_invalid"
    return {
        "delivery_available": reason == "push_available",
        "reason": reason,
        "vapid_public_key": public if reason == "push_available" else None,
        "registration_method": "push_manager_subscription",
        "registration_path": "/api/v1/notifications/push-devices",
        "content_encoding": "aes128gcm",
        "payload_kind": "inbox_signal",
    }


def validate_subscription(
    endpoint: str, p256dh: str, auth: str, *, resolve: bool = False
) -> None:
    try:
        url = urlsplit(endpoint)
        host = url.hostname or ""
        valid = (
            url.scheme == "https"
            and host.lower() in settings.push_allowed_hosts
            and url.username is None
            and url.password is None
            and not url.fragment
            and url.port in {None, 443}
        )
    except ValueError:
        valid = False
    require(
        valid,
        "Adresa push služby není povolená.",
        reason="push_device_endpoint_invalid",
    )
    try:
        point = decode(p256dh)
        ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), point)
        valid_keys = len(point) == 65 and len(decode(auth)) == 16
    except (ValueError, TypeError):
        valid_keys = False
    require(
        valid_keys, "Klíče zařízení nejsou platné.", reason="push_device_keys_invalid"
    )
    if resolve:
        addresses = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
        if not addresses or any(
            not ipaddress.ip_address(row[4][0]).is_global for row in addresses
        ):
            raise ValueError("Push služba musí používat veřejnou adresu.")


def enqueue(repo: DomainRepository, notification: Notification) -> None:
    if not public_configuration()["delivery_available"]:
        return
    for device in repo.rows("notification_push_devices", user_id=notification.user_id):
        if device["revoked_at"] is None and device["encrypted_payload"]:
            repo.add(
                PushDelivery(notification_id=notification.id, device_id=device["id"])
            )


def cancel_pending(repo: DomainRepository, device_id: UUID, reason: str) -> None:
    for row in repo.rows("notification_push_deliveries", device_id=device_id):
        if row["status"] in {"pending", "sending"}:
            entity = repo.entity(PushDelivery, {"id": row["id"]})
            finish(entity, "cancelled", reason)
            repo.add(entity)
    repo.flush()


def recipient_allowed(
    repo: DomainRepository, user: User, event: dict[str, Any]
) -> bool:
    if not user.is_active or user.must_change_password:
        return False
    access = AccessService(AccessRepository(repo.db))
    for role in access.repo.role_codes(user.id):
        # slouzi pouze jako kontext aktualni role, nevytvari prihlaseni ani token
        context = access.context(
            user,
            AuthSession(
                user_id=user.id,
                # neperzistentni kontext; prazdny otisk nelze pouzit k prihlaseni
                token_hash="",  # nosec B106
                active_role_code=role,
                expires_at=utcnow(),
            ),
        )
        if "profile.self.read" in context.permissions and allowed(repo, context, event):
            return True
    return False


def transport(subscription: dict[str, Any], payload: str) -> int:
    import requests
    from py_vapid import Vapid  # type: ignore[import-untyped]
    from pywebpush import WebPushException, webpush  # type: ignore[import-untyped]

    validate_subscription(
        subscription["endpoint"],
        subscription["p256dh"],
        subscription["auth"],
        resolve=True,
    )
    assert settings.push_vapid_private_key is not None
    with requests.Session() as client:
        client.trust_env = False
        client.max_redirects = 0
        try:
            response = webpush(
                {
                    "endpoint": subscription["endpoint"],
                    "keys": {
                        "p256dh": subscription["p256dh"],
                        "auth": subscription["auth"],
                    },
                },
                data=payload,
                vapid_private_key=Vapid(
                    private_key(settings.push_vapid_private_key.get_secret_value())
                ),
                vapid_claims={"sub": settings.push_vapid_subject or ""},
                content_encoding="aes128gcm",
                ttl=60,
                timeout=10,
                requests_session=client,
            )
            if isinstance(response, str):
                raise ValueError("Push služba nevrátila HTTP odpověď.")
            return int(response.status_code)
        except WebPushException as error:
            if error.response is not None:
                return int(error.response.status_code)
            raise OSError("Push služba neodpovídá.") from None
        except requests.TooManyRedirects:
            return 302


def claim_next(engine: Engine) -> UUID | None:
    if not public_configuration()["delivery_available"]:
        return None
    with Session(engine) as db:
        item = db.scalars(
            select(PushDelivery)
            .where(
                or_(
                    col(PushDelivery.status) == "pending",
                    (col(PushDelivery.status) == "sending")
                    & (col(PushDelivery.claimed_at) < utcnow() - timedelta(seconds=60)),
                ),
                col(PushDelivery.available_at) <= utcnow(),
            )
            .order_by(col(PushDelivery.available_at), col(PushDelivery.id))
            .with_for_update(skip_locked=True)
            .limit(1)
        ).first()
        if item is None:
            return None
        item.status, item.claimed_at = "sending", utcnow()
        item.attempts += 1
        db.add(item)
        db.commit()
        return item.id


def finish(item: PushDelivery, status: str, reason: str) -> None:
    item.status, item.last_reason, item.finished_at = status, reason, utcnow()


def send_delivery(engine: Engine, identity: UUID) -> None:
    with Session(engine) as db:
        access = AccessRepository(db)
        access.lock_authorization()
        repo = DomainRepository(db, "notifications")
        repo.lock_school(shared=True)
        item = db.scalars(
            select(PushDelivery)
            .where(col(PushDelivery.id) == identity)
            .with_for_update()
        ).first()
        if item is None or item.status != "sending":
            return
        device = db.get(PushDevice, item.device_id)
        notification = db.get(Notification, item.notification_id)
        if device is None or notification is None:
            return
        event = repo.one("notification_events", id=notification.event_id)
        user = db.get(User, device.user_id)
        preferences = repo.rows(
            "notification_preferences",
            user_id=device.user_id,
            event_type=event["event_type"],
        )
        if (
            device.revoked_at is not None
            or not device.encrypted_payload
            or user is None
            or notification.user_id != device.user_id
            or instant(notification.created_at) < utcnow() - MAX_AGE
            or preferences
            and not preferences[0]["enabled"]
            or user is not None
            and not recipient_allowed(repo, user, event)
        ):
            finish(item, "cancelled", "push_recipient_unavailable")
        elif item.attempts > MAX_ATTEMPTS:
            finish(item, "failed", "push_retry_exhausted")
        elif not public_configuration()["delivery_available"]:
            item.status, item.last_reason = "pending", "push_configuration_unavailable"
            item.available_at = utcnow() + timedelta(minutes=1)
        else:
            try:
                subscription = json.loads(
                    cipher().decrypt(device.encrypted_payload.encode())
                )
                validate_subscription(
                    subscription["endpoint"],
                    subscription["p256dh"],
                    subscription["auth"],
                )
            except Exception:
                device.revoked_at, device.encrypted_payload = utcnow(), None
                finish(item, "failed", "push_subscription_invalid")
            else:
                # signal neobsahuje jmeno, obsah, agendu ani identitu chraneneho zaznamu
                payload = json.dumps(
                    {"kind": "inbox_signal", "notification_id": str(notification.id)},
                    separators=(",", ":"),
                )
                try:
                    status = transport(subscription, payload)
                except Exception:
                    status = 503
                if 200 <= status <= 202:
                    finish(item, "accepted", "push_provider_accepted")
                elif status in {404, 410}:
                    device.revoked_at, device.encrypted_payload = utcnow(), None
                    finish(item, "failed", "push_subscription_gone")
                elif status == 429 or status >= 500:
                    if item.attempts >= MAX_ATTEMPTS:
                        finish(item, "failed", "push_retry_exhausted")
                    else:
                        item.status, item.last_reason = (
                            "pending",
                            "push_provider_unavailable",
                        )
                        item.available_at = utcnow() + timedelta(
                            seconds=min(3600, 30 * 2 ** (item.attempts - 1))
                        )
                else:
                    finish(item, "failed", "push_provider_rejected")
        db.add(item)
        db.add(device)
        db.commit()


def run(engine: Engine) -> None:
    while not _stopping.is_set():
        try:
            identity = claim_next(engine)
            if identity:
                send_delivery(engine, identity)
                continue
        except Exception:
            logger.warning("Pracovník push oznámení není dostupný.")
        _stopping.wait(1)


def start(engine: Engine) -> None:
    global _thread
    if not settings.push_enabled:
        return
    if not public_configuration()["delivery_available"]:
        raise ValueError("Push doručování nemá platnou konfiguraci.")
    if _thread and _thread.is_alive():
        return
    _stopping.clear()
    _thread = threading.Thread(
        target=run, args=(engine,), name="push-delivery", daemon=True
    )
    _thread.start()


def stop() -> None:
    _stopping.set()
    if _thread:
        _thread.join(timeout=12)
