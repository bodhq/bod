"""Account and session helpers shared across API tests."""

from concurrent.futures import ThreadPoolExecutor

from bod_core.access.models import UserRole
from bod_core.access.repository import AccessRepository
from bod_core.access.services import AccessService
from bod_core.security import get_password_hash
from bod_core.users.models import User
from fastapi.testclient import TestClient
from server.main import app
from sqlmodel import Session, select

from tests.api.support.http import HEADERS


def issue(admin, username="test.user", roles=None):
    response = admin.post(
        "/api/v1/admin/users",
        json={"username": username, "role_codes": roles or ["student"]},
    )
    assert response.status_code == 201, response.text
    return activate(admin, response.json())


def activate(admin, issued):
    activation = admin.post(
        "/api/v1/auth/activation/complete",
        json={
            "token": issued["activation_code"],
            "new_password": "NoveHesloProStudenta2026!",
        },
    )
    assert activation.status_code == 204, activation.text
    issued["user"] = admin.get("/api/v1/admin/users/" + issued["user"]["id"]).json()
    return issued


def sign_in(client, issued):
    response = client.post(
        "/api/v1/auth/login",
        json={
            "username": issued["user"]["username"],
            "password": issued.get("temporary_password", "NoveHesloProStudenta2026!"),
        },
    )
    assert response.status_code == 200, response.text
    return response


def reset(admin, issued):
    response = admin.post(
        "/api/v1/admin/users/" + issued["user"]["id"] + "/reset-password"
    )
    assert response.status_code == 200, response.text
    return response.json()


def complete_password(client, issued):
    response = client.post(
        "/api/v1/auth/change-password",
        json={
            "current_password": issued["temporary_password"],
            "new_password": "ZmeneneHesloProStudenta2026!",
        },
    )
    assert response.status_code == 200, response.text


def create_user(
    db: Session,
    *,
    username: str = "admin_bod",
    password: str = "TestovaciHeslo123",
    is_active: bool = True,
) -> User:
    user = User(
        username=username,
        hashed_password=get_password_hash(password),
        must_change_password=False,
        is_active=is_active,
    )

    db.add(user)
    db.commit()
    db.refresh(user)
    db.add(UserRole(user_id=user.id, role_code="admin"))
    db.commit()

    return user


def login(client: TestClient, username: str, password: str):
    return client.post(
        "/api/v1/auth/login",
        json={
            "username": username,
            "password": password,
        },
    )


def assert_concurrent_bootstrap(db_engine):
    def initialize(_):
        with Session(db_engine) as db:
            return AccessService(AccessRepository(db)).bootstrap()

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(initialize, range(2)))
    assert sum(result is not None for result in results) == 1
    with Session(db_engine) as db:
        assert len(db.exec(select(User)).all()) == 1


def assert_concurrent_admin_deactivation(admin):
    issued = issue(admin, username="second.admin", roles=["admin"])
    root_id = admin.get("/api/v1/auth/me").json()["id"]
    with TestClient(app, headers=HEADERS) as second:
        sign_in(second, issued)

        def deactivate(pair):
            client, user_id = pair
            return client.patch(
                "/api/v1/admin/users/" + user_id, json={"is_active": False}
            ).status_code

        with ThreadPoolExecutor(max_workers=2) as pool:
            statuses = list(
                pool.map(deactivate, [(admin, root_id), (second, issued["user"]["id"])])
            )
        assert sorted(statuses) == [200, 409]


def role_revision(client, code):
    roles = client.get("/api/v1/admin/roles").json()
    return next(row["revision"] for row in roles if row["code"] == code)
