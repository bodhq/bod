"""Optional profile data stays compatible with clients that omit gender."""

import pytest
from server.core.legacy_migrations import migrate
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError


def test_gender_can_be_recorded_read_and_cleared(admin):
    response = admin.post(
        "/api/v1/admin/users",
        json={
            "username": "gender.student",
            "role_codes": ["student"],
            "gender": "female",
        },
    )
    assert response.status_code == 201, response.text
    user = response.json()["user"]
    assert user["gender"] == "female"
    path = f"/api/v1/admin/users/{user['id']}"
    assert admin.get(path).json()["gender"] == "female"
    # Existing clients update profiles without sending the new optional field.
    response = admin.patch(path, json={"first_name": "Jana"})
    assert response.status_code == 200, response.text
    assert response.json()["gender"] == "female"
    response = admin.patch(path, json={"gender": "guessed"})
    assert response.status_code == 422
    assert admin.get(path).json()["gender"] == "female"
    response = admin.patch(path, json={"gender": None})
    assert response.status_code == 200, response.text
    assert response.json()["gender"] is None


def test_existing_client_can_create_and_update_user_without_gender(admin):
    response = admin.post(
        "/api/v1/admin/users",
        json={"username": "legacy.student", "role_codes": ["student"]},
    )
    assert response.status_code == 201, response.text
    user = response.json()["user"]
    assert user["gender"] is None
    response = admin.patch(
        f"/api/v1/admin/users/{user['id']}", json={"first_name": "Jan"}
    )
    assert response.status_code == 200, response.text
    assert response.json()["first_name"] == "Jan"
    assert response.json()["gender"] is None


@pytest.mark.postgres
def test_gender_migration_preserves_existing_users_and_is_repeatable(admin, db_engine):
    response = admin.post(
        "/api/v1/admin/users",
        json={"username": "migrated.student", "role_codes": ["student"]},
    )
    assert response.status_code == 201, response.text
    user_id = response.json()["user"]["id"]
    with db_engine.begin() as connection:
        connection.execute(text("ALTER TABLE users DROP COLUMN gender"))
        connection.execute(
            text(
                "DELETE FROM schema_migrations "
                "WHERE version = '20261204_12_student_gender'"
            )
        )
    migrate(db_engine)
    path = f"/api/v1/admin/users/{user_id}"
    response = admin.get(path)
    assert response.status_code == 200, response.text
    assert response.json()["username"] == "migrated.student"
    assert response.json()["gender"] is None
    response = admin.patch(path, json={"gender": "male"})
    assert response.status_code == 200, response.text
    migrate(db_engine)
    assert admin.get(path).json()["gender"] == "male"
    with pytest.raises(IntegrityError), db_engine.begin() as connection:
        connection.execute(
            text("UPDATE users SET gender = 'invalid' WHERE id = :id"),
            {"id": user_id},
        )
    assert admin.get(path).json()["gender"] == "male"
