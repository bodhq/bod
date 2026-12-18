import json

import pyotp
import pytest
from bod_core.auth.models import IdentityDelivery, IdentityToken
from bod_core.config import settings
from bod_core.users.models import utcnow
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
from pydantic import SecretStr
from server.main import app
from sqlalchemy import Engine
from sqlmodel import Session, select

from tests.api.factories.accounts import create_user, login


@pytest.fixture
def identity_key(monkeypatch: pytest.MonkeyPatch) -> Fernet:
    key = Fernet.generate_key()
    monkeypatch.setattr(settings, "credential_encryption_key", SecretStr(key.decode()))
    monkeypatch.setattr(settings, "smtp_host", "smtp.example.test")
    monkeypatch.setattr(settings, "smtp_sender", "bod@example.test")
    return Fernet(key)


def test_password_reset_is_private_single_use_and_revokes_sessions(
    client: TestClient, db: Session, db_engine: Engine, identity_key: Fernet
) -> None:
    user = create_user(db)
    user.email = "verified@example.com"
    db.add(user)
    db.commit()
    user.email_verified_at = utcnow()
    db.add(user)
    db.commit()
    assert login(client, user.username, "TestovaciHeslo123").status_code == 200

    unknown = client.post(
        "/api/v1/auth/password-reset/requests", json={"email": "missing@example.com"}
    )
    known = client.post(
        "/api/v1/auth/password-reset/requests", json={"email": user.email}
    )
    assert unknown.status_code == known.status_code == 202
    assert unknown.json() == known.json() == {"status": "accepted"}

    with Session(db_engine) as session:
        deliveries = session.exec(select(IdentityDelivery)).all()
        tokens = session.exec(select(IdentityToken)).all()
        assert len(deliveries) == len(tokens) == 1
        token = json.loads(
            identity_key.decrypt(deliveries[0].encrypted_payload.encode())
        )["token"]
        assert token not in deliveries[0].encrypted_payload
        assert token not in tokens[0].token_hash

    payload = {"token": token, "new_password": "NoveBezpecneHeslo123!"}
    assert (
        client.post("/api/v1/auth/password-reset/complete", json=payload).status_code
        == 204
    )
    assert client.get("/api/v1/auth/me").status_code == 401
    assert (
        client.post("/api/v1/auth/password-reset/complete", json=payload).status_code
        == 401
    )
    assert login(client, user.username, "TestovaciHeslo123").status_code == 401
    assert login(client, user.username, payload["new_password"]).status_code == 200


def test_mfa_enrollment_requires_password_and_recovery_codes_are_single_use(
    client: TestClient, db: Session, identity_key: Fernet
) -> None:
    user = create_user(db)
    password = "TestovaciHeslo123"
    assert login(client, user.username, password).status_code == 200
    status = client.get("/api/v1/auth/mfa")
    assert status.json() == {"enabled": False, "remaining_recovery_codes": 0}
    assert (
        client.post("/api/v1/auth/mfa/enroll", json={"password": "wrong"}).status_code
        == 401
    )

    enrollment = client.post("/api/v1/auth/mfa/enroll", json={"password": password})
    assert enrollment.status_code == 200
    totp = pyotp.parse_uri(enrollment.json()["provisioning_uri"])
    confirmation = client.post(
        "/api/v1/auth/mfa/confirm", json={"password": password, "otp": totp.now()}
    )
    assert confirmation.status_code == 200
    codes = confirmation.json()["codes"]
    assert len(codes) == len(set(codes)) == 10
    assert client.get("/api/v1/auth/me").status_code == 401
    assert login(client, user.username, password).status_code == 401

    credentials = {
        "username": user.username,
        "password": password,
        "recovery_code": codes[0],
    }
    assert client.post("/api/v1/auth/login", json=credentials).status_code == 200
    assert client.get("/api/v1/auth/mfa").json() == {
        "enabled": True,
        "remaining_recovery_codes": 9,
    }
    assert client.post("/api/v1/auth/logout").status_code == 204
    assert client.post("/api/v1/auth/login", json=credentials).status_code == 401
    assert (
        client.post(
            "/api/v1/auth/login", json=credentials | {"recovery_code": codes[1]}
        ).status_code
        == 200
    )
    rotated = client.post(
        "/api/v1/auth/mfa/recovery-codes",
        json={"password": password, "recovery_code": codes[2]},
    )
    assert rotated.status_code == 200, rotated.text
    new_codes = rotated.json()["codes"]
    assert len(new_codes) == 10
    assert not set(new_codes) & set(codes)
    rejected = client.post(
        "/api/v1/auth/mfa/disable",
        json={"password": password, "recovery_code": codes[3]},
    )
    assert rejected.status_code == 401
    disabled = client.post(
        "/api/v1/auth/mfa/disable",
        json={"password": password, "recovery_code": new_codes[0]},
    )
    assert disabled.status_code == 204, disabled.text
    assert client.get("/api/v1/auth/me").status_code == 401
    assert login(client, user.username, password).status_code == 200


def test_reset_request_does_not_issue_token_for_unverified_email(
    client: TestClient, db: Session, db_engine: Engine, identity_key: Fernet
) -> None:
    user = create_user(db)
    user.email = "unverified@example.com"
    db.add(user)
    db.commit()
    response = client.post(
        "/api/v1/auth/password-reset/requests", json={"email": user.email}
    )
    assert response.status_code == 202
    assert response.json() == {"status": "accepted"}
    with Session(db_engine) as session:
        assert session.exec(select(IdentityToken)).all() == []
        assert session.exec(select(IdentityDelivery)).all() == []


def test_reset_replaces_old_token_and_rejects_wrong_secret(
    client: TestClient, db: Session, db_engine: Engine, identity_key: Fernet
) -> None:
    user = create_user(db)
    user.email = "verified@example.com"
    db.add(user)
    db.commit()
    user.email_verified_at = utcnow()
    db.add(user)
    db.commit()
    for _ in range(2):
        response = client.post(
            "/api/v1/auth/password-reset/requests", json={"email": user.email}
        )
        assert response.status_code == 202
    with Session(db_engine) as session:
        tokens = session.exec(select(IdentityToken)).all()
        deliveries = session.exec(select(IdentityDelivery)).all()
        assert len(tokens) == len(deliveries) == 2
        assert sum(item.consumed_at is not None for item in tokens) == 1
        raw = {
            item.token_id: json.loads(
                identity_key.decrypt(item.encrypted_payload.encode())
            )["token"]
            for item in deliveries
        }
        old = next(raw[item.id] for item in tokens if item.consumed_at is not None)
        current = next(raw[item.id] for item in tokens if item.consumed_at is None)
    endpoint = "/api/v1/auth/password-reset/complete"
    new_password = "DalsiBezpecneHeslo123!"
    assert (
        client.post(
            endpoint, json={"token": old, "new_password": new_password}
        ).status_code
        == 401
    )
    identity, secret = current.split(".", 1)
    wrong = identity + "." + ("A" if secret[0] != "A" else "B") + secret[1:]
    assert (
        client.post(
            endpoint, json={"token": wrong, "new_password": new_password}
        ).status_code
        == 401
    )
    assert (
        client.post(
            endpoint, json={"token": current, "new_password": new_password}
        ).status_code
        == 204
    )


def test_contact_verification_token_is_bound_to_account_and_single_use(
    client: TestClient, db: Session, db_engine: Engine, identity_key: Fernet
) -> None:
    first = create_user(db, username="first_admin")
    second = create_user(db, username="second_admin")
    first.email = "first@example.com"
    second.email = "second@example.com"
    db.add(first)
    db.add(second)
    db.commit()
    assert login(client, first.username, "TestovaciHeslo123").status_code == 200
    requested = client.post("/api/v1/auth/contact-verification/requests")
    assert requested.status_code == 202, requested.text
    with Session(db_engine) as session:
        delivery = session.exec(select(IdentityDelivery)).one()
        token = json.loads(identity_key.decrypt(delivery.encrypted_payload.encode()))[
            "token"
        ]
    endpoint = "/api/v1/auth/contact-verification/complete"
    with TestClient(app, headers={"X-Requested-With": "bod"}) as other:
        assert login(other, second.username, "TestovaciHeslo123").status_code == 200
        assert other.post(endpoint, json={"token": token}).status_code == 403
    assert client.post(endpoint, json={"token": token}).status_code == 204
    assert client.post(endpoint, json={"token": token}).status_code == 401
    with Session(db_engine) as session:
        assert session.get(type(first), first.id).email_verified_at is not None
        assert session.get(type(second), second.id).email_verified_at is None
