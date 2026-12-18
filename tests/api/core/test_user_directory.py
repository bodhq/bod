"""Filtered account directory, including Czech names and roleless accounts."""

import pytest
from fastapi.testclient import TestClient
from server.main import app

from tests.api.factories.accounts import complete_password, issue, sign_in
from tests.api.support.http import HEADERS


@pytest.fixture
def directory(admin):
    users = []
    for payload in [
        {
            "username": "directory.a",
            "display_name": "Žluťoučký Kůň",
            "first_name": "Jiří",
            "last_name": "Šťastný",
            "email": "jiri@example.org",
            "role_codes": ["teacher", "parent"],
        },
        {"username": "directory.b", "role_codes": ["teacher"]},
        {"username": "directory.c", "role_codes": ["student"], "is_active": False},
        {"username": "directory.d", "role_codes": []},
        {"username": "directory.e", "role_codes": [], "is_active": False},
    ]:
        active = payload.pop("is_active", True)
        response = admin.post("/api/v1/admin/users", json=payload)
        assert response.status_code == 201, response.text
        user = response.json()["user"]
        if not active:
            response = admin.patch(
                f"/api/v1/admin/users/{user['id']}", json={"is_active": False}
            )
            assert response.status_code == 200, response.text
            user = response.json()
        users.append(user)
    return users


@pytest.mark.parametrize(
    "search",
    [
        "DIRECTORY.A",
        "zlutoucky kun",
        "ŽLUŤOUČKÝ KŮŇ",
        "jiri",
        "STASTNY",
        "JIRI@EXAMPLE.ORG",
        "jiri stastny",
        "  JIR\u030cI\u0301  ",
    ],
)
def test_directory_searches_all_public_name_fields(admin, directory, search):
    response = admin.get("/api/v1/admin/user-directory", params={"search": search})
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["total"] == 1
    assert [row["id"] for row in result["items"]] == [directory[0]["id"]]
    assert result["items"][0]["roles"] == ["parent", "teacher"]
    assert "hashed_password" not in result["items"][0]
    assert "temporary_password" not in result["items"][0]


def test_directory_combines_filters_before_pagination_and_count(admin, directory):
    path = "/api/v1/admin/user-directory"
    filters = {"search": "directory", "active": "true", "role": "teacher", "limit": 1}
    first = admin.get(path, params=filters).json()
    second = admin.get(path, params=filters | {"offset": 1}).json()
    assert first["total"] == second["total"] == 2
    assert first["items"][0]["id"] == directory[0]["id"]
    assert second["items"][0]["id"] == directory[1]["id"]
    assert admin.get(path, params=filters | {"offset": 2}).json() == {
        "items": [],
        "total": 2,
    }
    roleless = admin.get(path, params={"role": "none", "active": "false"}).json()
    assert roleless["total"] == 1
    assert roleless["items"][0]["id"] == directory[4]["id"]
    assert roleless["items"][0]["roles"] == []
    assert (
        admin.get(path, params={"search": "directory", "role": "none"}).json()["total"]
        == 2
    )
    assert (
        admin.get(path, params={"search": "   ", "active": "false"}).json()["total"]
        == 2
    )
    assert admin.get(path, params={"search": "missing"}).json() == {
        "items": [],
        "total": 0,
    }
    assert admin.get(path, params={"role": "nonexistent"}).json() == {
        "items": [],
        "total": 0,
    }


@pytest.mark.parametrize(
    "params", [{"offset": -1}, {"limit": 0}, {"limit": 101}, {"active": "unknown"}]
)
def test_directory_validates_filters(admin, params):
    assert admin.get("/api/v1/admin/user-directory", params=params).status_code == 422


def test_directory_requires_users_manage(admin):
    account = issue(admin)
    with TestClient(app, headers=HEADERS) as user:
        assert user.get("/api/v1/admin/user-directory").status_code == 401
        sign_in(user, account)
        assert user.get("/api/v1/admin/user-directory").status_code == 403
        complete_password(user, account)
        assert user.get("/api/v1/admin/user-directory").status_code == 403


@pytest.mark.postgres
def test_directory_postgres(admin, directory):
    test_directory_combines_filters_before_pagination_and_count(admin, directory)
    test_directory_searches_all_public_name_fields(admin, directory, "zlutoucky kun")
