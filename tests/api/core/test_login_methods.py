import json
import time
from urllib.parse import parse_qs, urlsplit

import httpx
import jwt
import pyotp
import pytest
from bod_core.auth.models import IdentityDelivery
from bod_core.config import settings
from bod_core.users.models import utcnow
from cryptography.fernet import Fernet
from cryptography.hazmat.primitives.asymmetric import rsa
from pydantic import SecretStr
from sqlmodel import select

from tests.api.factories.accounts import create_user, login

BASE = "/api/v1/auth/methods"
PASSWORD = "TestovaciHeslo123"


@pytest.fixture(autouse=True)
def config(monkeypatch):
    monkeypatch.setattr(settings, "allowed_origins", ["https://school.example.org"])
    monkeypatch.setattr(settings, "oidc_issuer", "")
    monkeypatch.setattr(settings, "oidc_client_id", "")
    monkeypatch.setattr(settings, "smtp_host", None)
    key = Fernet.generate_key()
    monkeypatch.setattr(settings, "credential_encryption_key", SecretStr(key.decode()))
    return Fernet(key)


def test_methods_require_school_configuration(client, monkeypatch):
    assert client.get(BASE).json() == {
        "origin": "https://school.example.org",
        "email": False,
        "school": False,
    }
    assert client.post(BASE + "/school/start").status_code == 503
    monkeypatch.setattr(settings, "allowed_origins", ["http://example.org"])
    assert client.get(BASE).json()["origin"] is None
    assert client.post(BASE + "/passkeys/challenge").status_code == 503


def test_key_requires_fresh_proof_and_a_real_credential(client, db):
    user = create_user(db)
    assert login(client, user.username, PASSWORD).status_code == 200
    setup = BASE + "/passkeys/setup"
    assert (
        client.post(setup, json={"name": "Test", "password": "wrong"}).status_code
        == 401
    )
    start = client.post(setup, json={"name": "Test", "password": PASSWORD}).json()
    options = json.loads(start["options"])
    assert options["rp"]["id"] == "school.example.org"
    assert options["authenticatorSelection"]["userVerification"] == "required"
    assert options["authenticatorSelection"]["residentKey"] == "required"
    payload = {"ticket": start["ticket"], "credential": "{}"}
    assert client.post(BASE + "/passkeys/register", json=payload).status_code == 401
    assert client.get(BASE + "/linked").json()["passkeys"] == []
    assert client.post(BASE + "/passkeys/verify", json=payload).status_code == 401
    challenge = client.post(BASE + "/passkeys/challenge").json()
    assert json.loads(challenge["options"])["userVerification"] == "required"
    payload["ticket"] = challenge["ticket"]
    assert client.post(BASE + "/passkeys/verify", json=payload).status_code == 401


def test_device_requires_approval_and_single_use(client, db):
    user = create_user(db)
    assert login(client, user.username, PASSWORD).status_code == 200
    request = client.post(
        BASE + "/device/request", json={"username": user.username}
    ).json()
    verify = {"ticket": request["ticket"]}
    status = BASE + "/device/status"
    assert client.post(status, json=verify).json() is False
    assert client.post(status, json={"ticket": request["code"]}).status_code == 422
    assert client.post(BASE + "/device/verify", json=verify).status_code == 401
    approval = {"code": request["code"], "password": PASSWORD}
    assert client.post(BASE + "/device/approve", json=approval).status_code == 204
    assert client.post(BASE + "/device/approve", json=approval).status_code == 401
    client.cookies.clear()
    assert client.post(status, json={"ticket": "a" * 43}).json() is False
    assert client.post(status, json=verify).json() is True
    assert client.post(status, json=verify).json() is True
    response = client.post(BASE + "/device/verify", json=verify)
    assert client.post(status, json=verify).json() is False
    assert response.status_code == 200
    assert client.post(BASE + "/device/verify", json=verify).status_code == 401
    finish = {"ticket": response.json()["ticket"]}
    assert client.post(BASE + "/finish", json=finish).status_code == 200
    assert client.get("/api/v1/auth/me").json()["username"] == user.username
    assert client.post(BASE + "/finish", json=finish).status_code == 401


def test_other_account_cannot_approve_or_reuse_device_code(client, db):
    user = create_user(db)
    assert login(client, user.username, PASSWORD).status_code == 200
    request = client.post(BASE + "/device/request", json={"username": "other"}).json()
    approval = {"code": request["code"], "password": PASSWORD}
    assert client.post(BASE + "/device/approve", json=approval).status_code == 401
    assert (
        client.post(
            BASE + "/device/verify", json={"ticket": request["ticket"]}
        ).status_code
        == 401
    )


def test_revoke_approver_before_finish(client, db):
    user = create_user(db)
    assert login(client, user.username, PASSWORD).status_code == 200
    request = client.post(
        BASE + "/device/request", json={"username": user.username}
    ).json()
    assert (
        client.post(
            BASE + "/device/approve",
            json={"code": request["code"], "password": PASSWORD},
        ).status_code
        == 204
    )
    grant = client.post(
        BASE + "/device/verify", json={"ticket": request["ticket"]}
    ).json()
    assert client.post("/api/v1/auth/logout").status_code == 204
    assert (
        client.post(BASE + "/finish", json={"ticket": grant["ticket"]}).status_code
        == 401
    )


def test_mail_bound_to_browser_and_existing_mfa(client, db, monkeypatch, config):
    monkeypatch.setattr(settings, "smtp_host", "smtp.example.org")
    monkeypatch.setattr(settings, "smtp_sender", "info@example.org")
    user = create_user(db)
    user.email = "student@example.org"
    db.commit()
    user.email_verified_at = utcnow()
    db.commit()
    assert login(client, user.username, PASSWORD).status_code == 200
    setup = client.post("/api/v1/auth/mfa/enroll", json={"password": PASSWORD}).json()
    code = pyotp.parse_uri(setup["provisioning_uri"]).now()
    codes = client.post(
        "/api/v1/auth/mfa/confirm", json={"password": PASSWORD, "otp": code}
    ).json()["codes"]
    client.cookies.clear()
    unknown = client.post(
        BASE + "/email/request", json={"email": "unknown@example.org"}
    )
    known = client.post(BASE + "/email/request", json={"email": user.email})
    assert unknown.status_code == known.status_code == 202
    assert unknown.json() == known.json()
    delivery = db.exec(select(IdentityDelivery)).one()
    token = json.loads(config.decrypt(delivery.encrypted_payload.encode()))["token"]
    cookie = client.cookies.get("bod_email_login")
    client.cookies.clear()
    assert client.post(BASE + "/email/verify", json={"token": token}).status_code == 401
    client.cookies.set("bod_email_login", cookie)
    grant = client.post(BASE + "/email/verify", json={"token": token}).json()
    assert grant["factor_required"]
    assert client.post(BASE + "/email/verify", json={"token": token}).status_code == 401
    assert (
        client.post(BASE + "/finish", json={"ticket": grant["ticket"]}).status_code
        == 401
    )
    assert client.get("/api/v1/auth/me").status_code == 401
    client.cookies.clear()
    assert (
        client.post(BASE + "/email/request", json={"email": user.email}).status_code
        == 202
    )
    delivery = db.exec(
        select(IdentityDelivery).where(IdentityDelivery.id != delivery.id)
    ).one()
    token = json.loads(config.decrypt(delivery.encrypted_payload.encode()))["token"]
    grant = client.post(BASE + "/email/verify", json={"token": token}).json()
    assert (
        client.post(
            BASE + "/finish",
            json={"ticket": grant["ticket"], "recovery_code": codes[0]},
        ).status_code
        == 200
    )


def test_school_requires_explicit_link_state_and_nonce(client, db, monkeypatch):
    issuer = "https://id.example.org"
    monkeypatch.setattr(settings, "oidc_issuer", issuer)
    monkeypatch.setattr(settings, "oidc_client_id", "school")
    private = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    public = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(private.public_key()))
    nonce = ""

    def provider(request):
        if request.url.path.endswith("openid-configuration"):
            return httpx.Response(
                200,
                json={
                    "issuer": issuer,
                    "authorization_endpoint": issuer + "/authorize",
                    "token_endpoint": issuer + "/token",
                    "jwks_uri": issuer + "/keys",
                },
            )
        if request.url.path == "/keys":
            return httpx.Response(200, json={"keys": [public]})
        assert request.url.path == "/token"
        body = parse_qs(request.content.decode())
        assert "code_verifier" in body and "client_secret" not in body
        now = int(time.time())
        token = jwt.encode(
            {
                "iss": issuer,
                "sub": "student-42",
                "aud": "school",
                "nonce": nonce,
                "exp": now + 60,
                "iat": now,
            },
            private,
            algorithm="RS256",
        )
        return httpx.Response(200, json={"id_token": token})

    original = httpx.Client
    transport = httpx.MockTransport(provider)
    monkeypatch.setattr(
        httpx, "Client", lambda **kwargs: original(transport=transport, **kwargs)
    )
    monkeypatch.setattr(
        httpx, "get", lambda url, **kwargs: original(transport=transport).get(url)
    )

    def callback(link=False):
        nonlocal nonce
        response = client.post(
            BASE + ("/school/setup" if link else "/school/start"),
            json={"password": PASSWORD} if link else None,
        ).json()
        query = parse_qs(urlsplit(response["url"]).query)
        assert query["code_challenge_method"] == ["S256"]
        nonce = query["nonce"][0]
        return {
            "ticket": response["ticket"],
            "code": "code",
            "state": query["state"][0],
        }

    user = create_user(db)
    assert login(client, user.username, PASSWORD).status_code == 200
    assert client.post(BASE + "/school/verify", json=callback()).status_code == 401
    assert client.post(BASE + "/school/link", json=callback(True)).status_code == 204
    assert client.post("/api/v1/auth/logout").status_code == 204
    assert (
        client.post(
            BASE + "/school/verify", json=callback() | {"state": "wrong"}
        ).status_code
        == 401
    )
    invalid = callback()
    nonce = "different"
    assert client.post(BASE + "/school/verify", json=invalid).status_code == 401
    grant = client.post(BASE + "/school/verify", json=callback()).json()
    assert (
        client.post(BASE + "/finish", json={"ticket": grant["ticket"]}).status_code
        == 200
    )
    assert (
        client.post(BASE + "/school/unlink", json={"password": PASSWORD}).status_code
        == 204
    )
    assert client.post(BASE + "/school/verify", json=callback()).status_code == 401


def test_password_history_matches_browser_not_agent_and_survives_logout(client, db):
    user = create_user(db)
    for _ in range(2):
        assert login(client, user.username, PASSWORD).status_code == 200
        assert client.post("/api/v1/auth/logout").status_code == 204
    client.cookies.clear()
    assert login(client, user.username, PASSWORD).status_code == 200
    rows = client.get(BASE + "/history").json()
    assert [r["new_device"] for r in rows] == [True, False, True]
    assert all(r["method"] == "password" and "device_hash" not in r for r in rows)
    other = create_user(db, username="other")
    assert login(client, other.username, PASSWORD).status_code == 200
    assert len(client.get(BASE + "/history").json()) == 1


def test_policy_is_enforced_again_when_finishing_and_rejects_stale_write(client, db):
    user = create_user(db)
    assert login(client, user.username, PASSWORD).status_code == 200
    request = client.post(
        BASE + "/device/request", json={"username": user.username}
    ).json()
    assert (
        client.post(
            BASE + "/device/approve",
            json={"code": request["code"], "password": PASSWORD},
        ).status_code
        == 204
    )
    grant = client.post(
        BASE + "/device/verify", json={"ticket": request["ticket"]}
    ).json()
    url = BASE + "/policy/admin"
    initial = client.get(url).json()
    assert initial["device"]
    body = {
        "password": PASSWORD,
        "policy": initial | {"device": False, "passkey": False},
    }
    saved = client.put(url, json=body)
    assert saved.status_code == 200, saved.text
    assert not saved.json()["passkey_alone"]
    assert client.put(url, json=body).status_code == 409
    assert (
        client.post(BASE + "/finish", json={"ticket": grant["ticket"]}).status_code
        == 401
    )
    assert (
        client.post(
            BASE + "/passkeys/setup", json={"password": PASSWORD, "name": "work"}
        ).status_code
        == 401
    )


def enable_factor(client):
    setup = client.post("/api/v1/auth/mfa/enroll", json={"password": PASSWORD}).json()
    code = pyotp.parse_uri(setup["provisioning_uri"]).now()
    return client.post(
        "/api/v1/auth/mfa/confirm", json={"password": PASSWORD, "otp": code}
    ).json()["codes"]


def test_verified_key_can_replace_code_only_while_policy_permits(
    client, db, monkeypatch
):
    from types import SimpleNamespace

    from bod_core.auth import passkeys
    from bod_core.auth.models import LoginPolicy, Passkey
    from webauthn.helpers import bytes_to_base64url

    user = create_user(db)
    assert login(client, user.username, PASSWORD).status_code == 200
    enable_factor(client)
    client.cookies.clear()
    key = Passkey(
        user_id=user.id,
        credential_id="AQ",
        public_key=b"test",
        name="A",
        rp_id="school.example.org",
        sign_count=0,
    )
    db.add(key)
    db.commit()

    def verify(**kwargs):
        assert kwargs["require_user_verification"]
        return SimpleNamespace(
            credential_id=b"\x01",
            new_sign_count=kwargs["credential_current_sign_count"] + 1,
        )

    monkeypatch.setattr(passkeys, "verify_authentication_response", verify)

    def grant():
        challenge = client.post(BASE + "/passkeys/challenge").json()
        credential = {
            "id": "AQ",
            "response": {"userHandle": bytes_to_base64url(user.id.bytes)},
        }
        return client.post(
            BASE + "/passkeys/verify",
            json={"ticket": challenge["ticket"], "credential": json.dumps(credential)},
        ).json()

    approved = grant()
    assert approved["factor_required"] is False
    assert (
        client.post(BASE + "/finish", json={"ticket": approved["ticket"]}).status_code
        == 200
    )
    pending = grant()
    db.add(LoginPolicy(role_code="admin", passkey_alone=False))
    db.commit()
    assert client.get("/api/v1/auth/me").status_code == 401
    assert (
        client.post(BASE + "/finish", json={"ticket": pending["ticket"]}).status_code
        == 401
    )
    assert grant()["factor_required"] is True


def test_assisted_recovery_requires_another_admin_and_fresh_second_factor(client, db):
    user = create_user(db)
    other = create_user(db, username="other")
    assert login(client, other.username, PASSWORD).status_code == 200
    enable_factor(client)
    assert login(client, user.username, PASSWORD).status_code == 200
    url = BASE + "/recovery/" + str(other.id)
    data = {"password": PASSWORD, "confirmed_username": other.username}
    assert client.post(url, json=data).status_code == 403
    codes = enable_factor(client)
    assert (
        client.post(
            "/api/v1/auth/login",
            json={
                "username": user.username,
                "password": PASSWORD,
                "recovery_code": codes[0],
            },
        ).status_code
        == 200
    )
    assert client.post(url, json=data).status_code == 401
    assert (
        client.post(
            BASE + "/recovery/" + str(user.id),
            json=data
            | {"confirmed_username": user.username, "recovery_code": codes[1]},
        ).status_code
        == 403
    )
    result = client.post(url, json=data | {"recovery_code": codes[2]})
    assert result.status_code == 200, result.text
    assert login(client, other.username, PASSWORD).status_code == 401
    assert login(client, other.username, result.json()["temporary_password"]).json()[
        "must_change_password"
    ]
