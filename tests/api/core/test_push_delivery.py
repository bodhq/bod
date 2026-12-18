import json
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import pytest
from bod_core.config import settings
from bod_core.notifications import push
from bod_core.notifications.models import PushDelivery
from cryptography.fernet import Fernet
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from pydantic import SecretStr
from sqlmodel import Session, select

from tests.api.support.http import post


@pytest.fixture
def push_config(monkeypatch):
    monkeypatch.setattr(push, "start", lambda engine: None)
    key = ec.generate_private_key(ec.SECP256R1())
    der = key.private_bytes(
        serialization.Encoding.DER,
        serialization.PrivateFormat.PKCS8,
        serialization.NoEncryption(),
    )
    monkeypatch.setattr(settings, "push_enabled", True)
    monkeypatch.setattr(settings, "push_vapid_private_key", SecretStr(push.encode(der)))
    monkeypatch.setattr(settings, "push_vapid_subject", "mailto:school@example.cz")
    monkeypatch.setattr(
        settings, "credential_encryption_key", SecretStr(Fernet.generate_key().decode())
    )
    return key


def subscription():
    private = ec.generate_private_key(ec.SECP256R1())
    public = private.public_key().public_bytes(
        serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
    )
    return {
        "command_id": str(uuid4()),
        "endpoint": "https://fcm.googleapis.com/fcm/send/" + uuid4().hex,
        "p256dh": push.encode(public),
        "auth": push.encode(uuid4().bytes),
        "label": "Browser",
    }, private


def register(pupil):
    payload, key = subscription()
    return post(pupil, "notifications/push-devices", payload), payload, key


def publish_form(clients, pupil):
    author = clients("push_author", {"forms.write"})
    version = post(
        author,
        "forms",
        {
            "command_id": str(uuid4()),
            "title": "Tajný formulář",
            "fields": [{"id": "answer", "label": "Otázka", "type": "boolean"}],
            "recipient_ids": [str(pupil.actor_id)],
            "due_at": (datetime.now(UTC) + timedelta(days=1)).isoformat(),
        },
    )
    response = author.post(
        "/api/v1/forms/versions/" + version["id"] + "/publish",
        json={"command_id": str(uuid4()), "expected_revision": version["revision"]},
    )
    assert response.status_code == 200, response.text
    return author, version


def rows(engine):
    with Session(engine) as db:
        return [row.model_dump() for row in db.exec(select(PushDelivery)).all()]


def test_public_config_and_encrypted_authorized_delivery(
    push_config, clients, anonymous_client, engine, monkeypatch
):
    public = anonymous_client.get("/api/v1/notifications/push-config")
    assert public.status_code == 200, public.text
    config = public.json()
    assert config["delivery_available"] is True
    assert config["vapid_public_key"] == push.encode(
        push_config.public_key().public_bytes(
            serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
        )
    )
    assert "private" not in public.text
    pupil = clients(
        "push_pupil", {"forms.respond", "profile.self.read", "profile.self.update"}
    )
    device, data, receiver = register(pupil)
    assert device["delivery_available"] is True
    _, version = publish_form(clients, pupil)
    calls = []
    import http_ece
    import requests

    def collect(self, url, **kwargs):
        calls.append((url, kwargs))
        decoded = http_ece.decrypt(
            kwargs["data"],
            private_key=receiver,
            auth_secret=push.decode(data["auth"]),
            version="aes128gcm",
        )
        value = json.loads(decoded)
        assert set(value) == {"kind", "notification_id"}
        assert value["kind"] == "inbox_signal"
        assert kwargs["headers"]["authorization"].startswith("vapid ")
        assert kwargs["headers"]["ttl"] == "60"
        assert self.trust_env is False
        assert self.max_redirects == 0
        response = requests.Response()
        response.status_code = 201
        return response

    monkeypatch.setattr(requests.Session, "post", collect)
    monkeypatch.setattr(
        push.socket, "getaddrinfo", lambda *a, **k: [(2, 1, 6, "", ("8.8.8.8", 443))]
    )
    identity = push.claim_next(engine)
    assert identity is not None
    push.send_delivery(engine, identity)
    assert len(calls) == 1
    assert calls[0][0] == data["endpoint"]
    assert rows(engine)[0]["status"] == "accepted"
    push.send_delivery(engine, identity)
    assert len(calls) == 1
    inbox = pupil.get("/api/v1/notifications").json()["items"]
    assert inbox[0]["parameters"]["version_id"] == version["id"]
    deliveries = pupil.get(
        "/api/v1/notifications/push-devices/" + device["id"] + "/deliveries"
    ).json()
    assert deliveries[0]["last_reason"] == "push_provider_accepted"
    outsider = clients("push_other", {"profile.self.read"})
    assert (
        outsider.get(
            "/api/v1/notifications/push-devices/" + device["id"] + "/deliveries"
        ).status_code
        == 403
    )


@pytest.mark.parametrize(
    "revocation", ["device", "permission", "preference", "source", "account"]
)
def test_revoked_access_cancels_pending_delivery(
    push_config, clients, engine, monkeypatch, revocation
):
    from bod_core.access.models import RolePermission
    from bod_core.users.models import User
    from bod_forms.models import FormVersion

    pupil = clients(
        "push_pupil", {"forms.respond", "profile.self.read", "profile.self.update"}
    )
    device, _, _ = register(pupil)
    _, version = publish_form(clients, pupil)
    identity = push.claim_next(engine)
    assert identity
    if revocation == "device":
        response = pupil.post(
            "/api/v1/notifications/push-devices/" + device["id"] + "/revoke",
            json={"command_id": str(uuid4())},
        )
        assert response.status_code == 200, response.text
    elif revocation == "preference":
        assert (
            pupil.put(
                "/api/v1/notifications/preferences",
                json={"event_type": "forms.published", "enabled": False},
            ).status_code
            == 200
        )
    else:
        with Session(engine) as db:
            if revocation == "permission":
                db.delete(db.get(RolePermission, ("push_pupil", "forms.respond")))
            elif revocation == "source":
                row = db.get(FormVersion, UUID(version["id"]))
                row.recipient_ids = []
                db.add(row)
            else:
                row = db.get(User, pupil.actor_id)
                row.is_active = False
                db.add(row)
            db.commit()
    monkeypatch.setattr(
        push,
        "transport",
        lambda *a: pytest.fail("Odvolaný příjemce nesmí dostat push."),
    )
    push.send_delivery(engine, identity)
    assert rows(engine)[0]["status"] == "cancelled"


@pytest.mark.parametrize("status", [404, 410, 429, 503, 401, 302])
def test_invalid_subscriptions_and_retry_limits(
    push_config, clients, engine, monkeypatch, status
):
    pupil = clients(
        "push_pupil", {"forms.respond", "profile.self.read", "profile.self.update"}
    )
    device, _, _ = register(pupil)
    publish_form(clients, pupil)
    monkeypatch.setattr(push, "transport", lambda *a: status)
    identity = push.claim_next(engine)
    push.send_delivery(engine, identity)
    row = rows(engine)[0]
    actual = pupil.get("/api/v1/notifications/push-devices").json()[0]
    if status in {404, 410}:
        assert actual["revoked_at"] is not None
        assert actual["delivery_available"] is False
        assert row["last_reason"] == "push_subscription_gone"
    elif status in {429, 503}:
        assert row["status"] == "pending"
        assert push.claim_next(engine) is None
        with Session(engine) as db:
            delivery = db.get(PushDelivery, row["id"])
            delivery.attempts = push.MAX_ATTEMPTS - 1
            delivery.available_at = datetime.now(UTC) - timedelta(seconds=1)
            db.add(delivery)
            db.commit()
        assert push.claim_next(engine) == identity
        push.send_delivery(engine, identity)
        assert rows(engine)[0]["last_reason"] == "push_retry_exhausted"
    else:
        assert row["status"] == "failed"
        assert actual["revoked_at"] is None


def test_configuration_disabled_invalid_and_subscription_validation(
    push_config, anonymous_client, clients, monkeypatch
):
    monkeypatch.setattr(settings, "push_enabled", False)
    assert (
        anonymous_client.get("/api/v1/notifications/push-config").json()[
            "delivery_available"
        ]
        is False
    )
    monkeypatch.setattr(settings, "push_enabled", True)
    monkeypatch.setattr(settings, "push_vapid_private_key", SecretStr("invalid"))
    assert (
        anonymous_client.get("/api/v1/notifications/push-config").json()["reason"]
        == "push_configuration_invalid"
    )
    pupil = clients("push_pupil", {"profile.self.read", "profile.self.update"})
    data, _ = subscription()
    for endpoint in [
        "https://127.0.0.1/x",
        "https://fcm.googleapis.com@evil.example/x",
        "https://fcm.googleapis.com:444/x",
        "http://fcm.googleapis.com/x",
    ]:
        response = pupil.post(
            "/api/v1/notifications/push-devices",
            json=data | {"command_id": str(uuid4()), "endpoint": endpoint},
        )
        assert response.status_code == 422, response.text
        assert response.json()["error"]["reason"] == "push_device_endpoint_invalid"
    response = pupil.post(
        "/api/v1/notifications/push-devices", json=data | {"p256dh": "invalid"}
    )
    assert response.status_code == 422
    assert response.json()["error"]["reason"] == "push_device_keys_invalid"


@pytest.mark.postgres
def test_delivery_migration_and_concurrent_claim(push_config, clients, engine):
    from concurrent.futures import ThreadPoolExecutor

    from bod_core.migrations import notification_push_delivery
    from sqlalchemy import text

    pupil = clients(
        "push_pupil", {"forms.respond", "profile.self.read", "profile.self.update"}
    )
    register(pupil)
    with engine.begin() as connection:
        connection.execute(text("DROP TABLE notification_push_deliveries"))
        notification_push_delivery(connection)
        notification_push_delivery(connection)
    publish_form(clients, pupil)
    with ThreadPoolExecutor(max_workers=2) as pool:
        values = list(pool.map(lambda _: push.claim_next(engine), range(2)))
    assert len([value for value in values if value is not None]) == 1
    assert rows(engine)[0]["attempts"] == 1


def test_subscription_replacement_cancels_old_queue_and_retry_keeps_identity(
    push_config, clients, engine
):
    pupil = clients(
        "push_pupil", {"forms.respond", "profile.self.read", "profile.self.update"}
    )
    device, payload, _ = register(pupil)
    retried = post(pupil, "notifications/push-devices", payload)
    assert retried == device
    collision = pupil.post(
        "/api/v1/notifications/push-devices", json=payload | {"label": "Other"}
    )
    assert collision.status_code == 409
    assert collision.json()["error"]["reason"] == "idempotency_key_reused"
    publish_form(clients, pupil)
    identity = push.claim_next(engine)
    assert identity is not None
    renewed = post(
        pupil, "notifications/push-devices", payload | {"command_id": str(uuid4())}
    )
    assert renewed["id"] == device["id"]
    assert rows(engine)[0]["last_reason"] == "push_subscription_replaced"
    assert push.claim_next(engine) is None
    other = clients("push_other", {"profile.self.read", "profile.self.update"})
    assert (
        other.post(
            "/api/v1/notifications/push-devices",
            json=payload | {"command_id": str(uuid4())},
        ).status_code
        == 403
    )


def test_crashed_claim_is_recovered_and_expired_signal_is_cancelled(
    push_config, clients, engine, monkeypatch
):
    from bod_core.notifications.models import Notification

    pupil = clients(
        "push_pupil", {"forms.respond", "profile.self.read", "profile.self.update"}
    )
    register(pupil)
    publish_form(clients, pupil)
    identity = push.claim_next(engine)
    assert identity is not None
    assert push.claim_next(engine) is None
    with Session(engine) as db:
        item = db.get(PushDelivery, identity)
        item.claimed_at = datetime.now(UTC) - timedelta(minutes=2)
        notification = db.get(Notification, item.notification_id)
        notification.created_at = datetime.now(UTC) - timedelta(days=2)
        db.add(notification)
        db.add(item)
        db.commit()
    assert push.claim_next(engine) == identity
    monkeypatch.setattr(
        push, "transport", lambda *a: pytest.fail("Starý signál se neodesílá.")
    )
    push.send_delivery(engine, identity)
    assert rows(engine)[0]["status"] == "cancelled"


def test_private_dns_and_redirects_are_not_followed(push_config, monkeypatch):
    import requests

    data, _ = subscription()
    monkeypatch.setattr(
        push.socket, "getaddrinfo", lambda *a, **k: [(2, 1, 6, "", ("127.0.0.1", 443))]
    )
    monkeypatch.setattr(
        requests.Session,
        "post",
        lambda *a, **k: pytest.fail("Soukromá adresa se nesmí kontaktovat."),
    )
    with pytest.raises(ValueError):
        push.transport(data, "{}")
    monkeypatch.setattr(
        push.socket, "getaddrinfo", lambda *a, **k: [(2, 1, 6, "", ("8.8.8.8", 443))]
    )

    def redirect(*args, **kwargs):
        raise requests.TooManyRedirects()

    monkeypatch.setattr(requests.Session, "post", redirect)
    assert push.transport(data, "{}") == 302
