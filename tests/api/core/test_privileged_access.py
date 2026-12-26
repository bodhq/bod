from uuid import uuid4

import pyotp
import pytest
from bod_core.config import settings
from bod_core.migrations import sync_access_catalog
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
from pydantic import SecretStr
from server.main import app

from tests.api.factories.accounts import (
    complete_password,
    issue,
    login,
    role_revision,
    sign_in,
)
from tests.api.support.http import HEADERS

AUTH = "/api/v1/auth/"
ROLES = "/api/v1/admin/roles"
PASSWORD = "NoveHesloProAdmina2026!"


def restrict(admin, removed):
    original = set(admin.get(AUTH + "me").json()["permissions"])
    assert removed <= original
    expected = original - removed
    response = admin.put(
        ROLES + "/admin",
        json={
            "expected_revision": role_revision(admin, "admin"),
            "name": "Admin",
            "permission_codes": sorted(expected),
        },
    )
    assert response.status_code == 200
    assert set(admin.get(AUTH + "me").json()["permissions"]) == expected
    return expected


@pytest.mark.parametrize("both", [False, True])
def test_required_setup_without_profile(admin, monkeypatch, both):
    monkeypatch.setattr(settings, "require_privileged_mfa", False)
    removed = {"profile.self.update"}
    if both:
        removed.add("profile.self.read")
    restrict(admin, removed)
    monkeypatch.setattr(
        settings, "credential_encryption_key", SecretStr(Fernet.generate_key().decode())
    )
    monkeypatch.setattr(settings, "require_privileged_mfa", True)
    assert admin.post(AUTH + "logout").status_code == 204
    assert login(admin, "root", PASSWORD).status_code == 200
    with TestClient(app, headers=HEADERS) as other:
        for client, password in [
            (admin, PASSWORD),
            (other, "NoveHesloProStudenta2026!"),
        ]:
            if client is other:
                new = issue(admin, username="new.admin", roles=["admin"])
                sign_in(other, new)
                assert (
                    other.post(
                        AUTH + "mfa/enroll",
                        json={"password": new["temporary_password"]},
                    ).status_code
                    == 403
                )
                complete_password(other, new)
            me = client.get(AUTH + "me").json()
            assert me["mfa_setup_required"]
            assert set(me["permissions"]) == (set() if both else {"profile.self.read"})
            assert client.get(ROLES).status_code == 403
            assert (
                client.patch(
                    "/api/v1/users/me", json={"first_name": "Demo"}
                ).status_code
                == 403
            )
            assert client.get(AUTH + "mfa").status_code == 200
            setup = client.post(AUTH + "mfa/enroll", json={"password": password})
            assert setup.status_code == 200
            assert (
                client.post(AUTH + "mfa/enroll", json={"password": "bad"}).status_code
                == 401
            )
            assert client.get(ROLES).status_code == 403
            assert (
                client.post(
                    AUTH + "mfa/confirm", json={"password": password}
                ).status_code
                == 401
            )
            assert client.get(ROLES).status_code == 403
            otp = pyotp.parse_uri(setup.json()["provisioning_uri"]).now()
            result = client.post(
                AUTH + "mfa/confirm", json={"password": password, "otp": otp}
            )
            assert result.status_code == 200
            assert client.get(AUTH + "me").status_code == 401
            assert (
                client.post(
                    AUTH + "login",
                    json={
                        "username": me["username"],
                        "password": password,
                        "recovery_code": result.json()["codes"][0],
                    },
                ).status_code
                == 200
            )
            assert client.get(ROLES).status_code == 200


@pytest.mark.parametrize(
    "backend", ["sqlite", pytest.param("postgres", marks=pytest.mark.postgres)]
)
def test_permissions_survive_sync(admin, db_engine, backend):
    me = admin.get(AUTH + "me").json()
    role_path = f"/api/v1/accounts/{me['id']}/roles"
    revision = admin.get(role_path).json()["revision"]
    choice = {"people": [{"person_id": str(uuid4()), "username": "demo-test"}]}
    assert admin.post("/api/v1/accounts/issue-preview", json=choice).status_code == 200
    with TestClient(app, headers=HEADERS) as other:
        assert login(other, me["username"], PASSWORD).status_code == 200
        expected = restrict(
            admin, {"people.manage", "accounts.issue", "accounts.roles.assign"}
        )
        for cycle in range(3):
            if cycle:
                with db_engine.begin() as connection:
                    sync_access_catalog(connection)
            for client in (admin, other):
                assert set(client.get(AUTH + "me").json()["permissions"]) == expected
                for path in [
                    "people",
                    "accounts/issued-batches",
                    f"accounts/{me['id']}/roles",
                ]:
                    assert client.get("/api/v1/" + path).status_code == 403
                assert (
                    client.post(
                        "/api/v1/people",
                        json={
                            "command_id": str(uuid4()),
                            "first_name": "Demo",
                            "last_name": "Test",
                        },
                    ).status_code
                    == 403
                )
                assert (
                    client.post(
                        "/api/v1/accounts/issue-preview", json=choice
                    ).status_code
                    == 403
                )
                assert (
                    client.post(
                        "/api/v1/accounts/issue",
                        json=choice
                        | {"command_id": str(uuid4()), "expected_revision": "0" * 64},
                    ).status_code
                    == 403
                )
                assert (
                    client.put(
                        role_path,
                        json={
                            "command_id": str(uuid4()),
                            "expected_revision": revision,
                            "role_codes": ["admin"],
                        },
                    ).status_code
                    == 403
                )


@pytest.mark.postgres
@pytest.mark.parametrize("engine", ["fresh"], indirect=True)
def test_fresh_school_migrations_preserve_restrictions(school_admin, engine):
    from bod_core.migrations import migrate

    expected = restrict(
        school_admin, {"people.manage", "accounts.issue", "accounts.roles.assign"}
    )
    for _ in range(2):
        migrate(engine)
        assert set(school_admin.get(AUTH + "me").json()["permissions"]) == expected
        assert school_admin.get("/api/v1/accounts/issued-batches").status_code == 403


def test_mandatory_setup_rechecks_other_session_and_isolates_accounts(
    admin, monkeypatch
):
    monkeypatch.setattr(settings, "require_privileged_mfa", False)
    issued = issue(admin, username="second.admin", roles=["admin"])
    with (
        TestClient(app, headers=HEADERS) as other,
        TestClient(app, headers=HEADERS) as tab,
    ):
        sign_in(other, issued)
        complete_password(other, issued)
        assert login(tab, "root", PASSWORD).status_code == 200
        restrict(other, {"profile.self.update", "profile.self.read"})
        assert (
            admin.post(AUTH + "mfa/enroll", json={"password": PASSWORD}).status_code
            == 403
        )
        monkeypatch.setattr(
            settings,
            "credential_encryption_key",
            SecretStr(Fernet.generate_key().decode()),
        )
        monkeypatch.setattr(settings, "require_privileged_mfa", True)
        setup = admin.post(AUTH + "mfa/enroll", json={"password": PASSWORD})
        assert setup.status_code == 200
        otp = pyotp.parse_uri(setup.json()["provisioning_uri"]).now()
        assert (
            other.post(
                AUTH + "mfa/confirm",
                json={"password": "NoveHesloProStudenta2026!", "otp": otp},
            ).status_code
            == 404
        )
        assert tab.get(ROLES).status_code == 403
        assert (
            admin.post(
                AUTH + "mfa/confirm", json={"password": PASSWORD, "otp": otp}
            ).status_code
            == 200
        )
        assert tab.get(AUTH + "me").status_code == 401
        assert other.get(AUTH + "me").json()["mfa_setup_required"]
        assert other.get(ROLES).status_code == 403


@pytest.mark.parametrize(
    "backend", ["sqlite", pytest.param("postgres", marks=pytest.mark.postgres)]
)
def test_two_administrators_cannot_overwrite_revocation(admin, backend):
    issued = issue(admin, username="review.admin", roles=["admin"])
    with TestClient(app, headers=HEADERS) as other:
        sign_in(other, issued)
        complete_password(other, issued)
        old = next(r for r in other.get(ROLES).json() if r["code"] == "admin")
        stale = {"name": old["name"], "permission_codes": old["permission_codes"]}
        assert other.put(ROLES + "/admin", json=stale).status_code == 422
        new = restrict(admin, {"people.manage"})
        conflict = other.put(
            ROLES + "/admin", json=stale | {"expected_revision": old["revision"]}
        )
        assert conflict.status_code == 409
        error = conflict.json()["error"]
        assert error["reason"] == "stale_revision"
        assert (
            error["context"]["current_revision"]
            == role_revision(other, "admin")
            != old["revision"]
        )
        assert set(other.get(AUTH + "me").json()["permissions"]) == new


@pytest.mark.postgres
def test_simultaneous_role_updates_have_one_winner(admin):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier

    issued = issue(admin, username="concurrent.admin", roles=["admin"])
    with TestClient(app, headers=HEADERS) as other:
        sign_in(other, issued)
        complete_password(other, issued)
        clients = [admin, other]
        original = [
            next(r for r in c.get(ROLES).json() if r["code"] == "admin")
            for c in clients
        ]
        assert original[0] == original[1]
        barrier = Barrier(2)

        def submit(index):
            old = original[index]
            removed = ["accounts.issue", "people.manage"][index]
            assert removed in old["permission_codes"]
            barrier.wait(timeout=10)
            return clients[index].put(
                ROLES + "/admin",
                json=dict(
                    name=old["name"],
                    expected_revision=old["revision"],
                    permission_codes=sorted(set(old["permission_codes"]) - {removed}),
                ),
            )

        with ThreadPoolExecutor(max_workers=2) as pool:
            responses = list(pool.map(submit, [0, 1]))
        assert sorted(r.status_code for r in responses) == [200, 409]
        winner = next(r.json() for r in responses if r.status_code == 200)
        conflict = next(r.json()["error"] for r in responses if r.status_code == 409)
        assert conflict["reason"] == "stale_revision"
        assert conflict["context"]["current_revision"] == winner["revision"]
        for client in clients:
            current = next(r for r in client.get(ROLES).json() if r["code"] == "admin")
            assert current == winner
