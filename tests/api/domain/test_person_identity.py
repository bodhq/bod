import json
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from bod_core.auth.models import IdentityToken
from bod_core.config import settings
from bod_core.operations.models import CommandRecord
from bod_core.users.models import User
from cryptography.fernet import Fernet
from pydantic import SecretStr
from sqlalchemy import func, select
from sqlmodel import Session, SQLModel

from .test_er_workflows import post, publish, setup_plan


@pytest.fixture
def clerk(clients, monkeypatch):
    monkeypatch.setattr(
        settings, "credential_encryption_key", SecretStr(Fernet.generate_key().decode())
    )
    return clients(
        "record_clerk",
        {"school.manage", "people.manage", "accounts.issue", "accounts.roles.assign"},
    )


def preview_and_import(clerk, request):
    preview = post(clerk, "school/imports/previews", request)
    assert preview["can_confirm"] is True, preview
    command = {"command_id": str(uuid4()), "expected_revision": preview["revision"]}
    response = clerk.post(
        "/api/v1/school/imports/" + preview["id"] + "/confirm", json=command
    )
    assert response.status_code == 200, response.text
    assert (
        clerk.post(
            "/api/v1/school/imports/" + preview["id"] + "/confirm", json=command
        ).json()
        == response.json()
    )
    return response.json(), preview


def test_school_without_accounts_then_activation_keeps_roster_and_history(
    api, clerk, engine, client
):
    request = {
        "mode": "records",
        "source": "school-offline",
        "records": [
            {
                "external_id": external,
                "role": role,
                "first_name": first,
                "last_name": "Novák",
            }
            for external, role, first in [
                ("student", "student", "Žák"),
                ("teacher", "teacher", "Učitel"),
                ("parent", "parent", "Rodič"),
            ]
        ],
        "parent_links": [
            {
                "parent_external_id": "parent",
                "student_external_id": "student",
                "relationship": "parent",
                "access_from": "2026-09-01",
                "can_read": True,
                "can_request_excuse": False,
                "adult_consent": False,
                "grant_source": "school-offline",
            }
        ],
    }
    with Session(engine) as db:
        initial_accounts = db.scalar(select(func.count()).select_from(User))
    imported, preview = preview_and_import(clerk, request)
    people = {row["external_id"]: row for row in imported["records"]}
    assert preview["create_account_count"] == 0
    assert preview["create_person_count"] == 3
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(User)) == initial_accounts
        matrix = (
            db.execute(select(SQLModel.metadata.tables["registry_students"]))
            .mappings()
            .all()
        )
        assert len(matrix) == 1
        assert matrix[0]["person_id"] == UUID(people["student"]["person_id"])
        assert matrix[0]["linked_user_id"] is None
    plan = setup_plan(
        api,
        SimpleNamespace(actor_id=people["teacher"]["person_id"]),
        SimpleNamespace(actor_id=people["student"]["person_id"]),
    )
    publish(api, plan)
    enrollment_before = api.get("/api/v1/school/class-enrollments").json()
    assert (
        enrollment_before[0]["registry_student_id"]
        == people["student"]["registry_student_id"]
    )
    assert clerk.get("/api/v1/admin/users").status_code == 403
    choice = {
        "people": [
            {
                "person_id": people["student"]["person_id"],
                "username": "issued-student",
                "role_codes": ["student"],
                "delivery_method": "handoff",
            }
        ]
    }
    response = clerk.post("/api/v1/accounts/issue-preview", json=choice)
    assert response.status_code == 200, response.text
    snapshot = response.json()
    assert snapshot["confirmation_available"] is True, snapshot
    command = choice | {
        "command_id": str(uuid4()),
        "expected_revision": snapshot["revision"],
    }
    response = clerk.post("/api/v1/accounts/issue", json=command)
    assert response.status_code == 200, response.text
    issued = response.json()["people"][0]
    assert issued["created_account"] is True
    assert issued["person_id"] == people["student"]["person_id"]
    assert issued["account_id"] != issued["person_id"]
    assert clerk.post("/api/v1/accounts/issue", json=command).json() == response.json()
    invitations = clerk.get(
        "/api/v1/accounts/invitations", params={"person_id": issued["person_id"]}
    ).json()
    assert [item["id"] for item in invitations] == [issued["invitation_id"]]
    assert "token" not in invitations[0]
    matches = clerk.get(
        "/api/v1/accounts/invitations",
        params={"q": "issued-student", "status": "pending"},
    )
    assert matches.headers["X-Total-Count"] == "1"
    assert matches.json() == invitations
    assert (
        clerk.get(
            "/api/v1/accounts/invitations", params={"q": "%", "status": "pending"}
        ).json()
        == []
    )
    assert clerk.get("/api/v1/accounts/invitations?status=used").json() == []
    pending = api.get(
        "/api/v1/registry/students?account_status=pending&metadata_only=true"
    )
    assert pending.headers["X-Total-Count"] == "1"
    assert pending.json()[0]["account_id"] == issued["account_id"]
    invitation_path = "/api/v1/accounts/invitations/" + issued["invitation_id"]
    token = clerk.get(invitation_path + "/handoff").json()["token"]
    with Session(engine) as db:
        responses = db.scalars(select(CommandRecord.response)).all()
        assert token not in json.dumps(responses)
        registry = (
            db.execute(select(SQLModel.metadata.tables["registry_students"]))
            .mappings()
            .one()
        )
        assert str(registry["linked_user_id"]) == issued["account_id"]
    password = "NewStudentPassword2026!"
    denied = client.post(
        "/api/v1/auth/login", json={"username": "issued-student", "password": password}
    )
    assert denied.status_code == 401
    activated = client.post(
        "/api/v1/auth/activation/complete",
        json={"token": token, "new_password": password},
    )
    assert activated.status_code == 204, activated.text
    assert (
        client.post(
            "/api/v1/auth/activation/complete",
            json={"token": token, "new_password": password},
        ).status_code
        == 401
    )
    signed = client.post(
        "/api/v1/auth/login", json={"username": "issued-student", "password": password}
    )
    assert signed.status_code == 200, signed.text
    schedule = client.get(
        "/api/v1/timetable/schedule",
        params={"date_from": "2026-09-01", "date_to": "2026-09-02"},
    )
    assert schedule.status_code == 200, schedule.text
    assert schedule.json()[0]["group_id"] == plan["group"]["id"]
    assert api.get("/api/v1/school/class-enrollments").json() == enrollment_before
    assert clerk.get(invitation_path + "/handoff").status_code == 422
    assert clerk.get(invitation_path).json()["status"] == "used"
    assert (
        api.patch(
            "/api/v1/admin/users/" + issued["account_id"], json={"is_active": False}
        ).status_code
        == 200
    )
    assert api.get("/api/v1/school/class-enrollments").json() == enrollment_before
    still_student = clerk.get(
        "/api/v1/school/students/" + people["student"]["person_id"] + "/context",
        params={"school_year_id": plan["year"]["id"], "on_date": "2026-10-01"},
    )
    assert still_student.status_code == 200, still_student.text
    parent_account = issue_and_activate(
        clerk, client, people["parent"]["person_id"], "issued-parent", ["parent"]
    )
    assert parent_account["account_id"] != people["parent"]["person_id"]
    children = client.get("/api/v1/classbook/my-children")
    assert children.status_code == 200, children.text
    assert children.json()[0]["student_id"] == people["student"]["person_id"]
    schedule = client.get(
        "/api/v1/timetable/schedule",
        params={"date_from": "2026-09-01", "date_to": "2026-09-02"},
    )
    assert schedule.status_code == 200, schedule.text
    assert schedule.json()[0]["group_id"] == plan["group"]["id"]


def test_issue_requires_separate_role_permission_and_invitation_is_revocable(
    api, clients, clerk, engine, client
):
    imported, _ = preview_and_import(
        clerk,
        {
            "mode": "records",
            "source": "safe-access",
            "records": [
                {
                    "external_id": "child",
                    "role": "student",
                    "first_name": "Žák",
                    "last_name": "Novák",
                }
            ],
        },
    )
    identity = imported["records"][0]["person_id"]
    issuer = clients("issuer_only", {"accounts.issue"})
    choice = {
        "people": [
            {
                "person_id": identity,
                "username": "another-student",
                "role_codes": ["student"],
            }
        ]
    }
    preview = issuer.post("/api/v1/accounts/issue-preview", json=choice).json()
    assert preview["confirmation_available"] is False
    assert "role_assignment_forbidden" in preview["rows"][0]["conflicts"]
    dangerous = choice | {"people": [choice["people"][0] | {"role_codes": ["admin"]}]}
    assert (
        "role_not_delegable"
        in clerk.post("/api/v1/accounts/issue-preview", json=dangerous).json()["rows"][
            0
        ]["conflicts"]
    )
    preview = clerk.post("/api/v1/accounts/issue-preview", json=choice).json()
    result = clerk.post(
        "/api/v1/accounts/issue",
        json=choice
        | {"command_id": str(uuid4()), "expected_revision": preview["revision"]},
    )
    assert result.status_code == 200, result.text
    invitation = result.json()["people"][0]["invitation_id"]
    path = "/api/v1/accounts/invitations/" + invitation
    assert issuer.get(path + "/handoff").status_code == 403
    secret = clerk.get(path + "/handoff").json()["token"]
    status = clerk.get(path).json()
    revoked = clerk.post(
        path + "/revoke",
        json={"command_id": str(uuid4()), "expected_revision": status["revision"]},
    )
    assert revoked.status_code == 200, revoked.text
    assert revoked.json()["status"] == "revoked"
    assert (
        client.post(
            "/api/v1/auth/activation/complete",
            json={"token": secret, "new_password": "RevokedPassword2026!"},
        ).status_code
        == 401
    )


def test_issuance_cannot_reactivate_an_existing_disabled_account(
    clerk, clients, engine
):
    existing = clients("student")
    with Session(engine) as db:
        user = db.get(User, existing.actor_id)
        user.is_active = False
        user.must_change_password = True
        username = user.username
        identity = str(user.person_id)
        db.add(user)
        db.commit()
    choice = {
        "people": [
            {"person_id": identity, "username": username, "role_codes": ["student"]}
        ]
    }
    preview = clerk.post("/api/v1/accounts/issue-preview", json=choice).json()
    assert preview["confirmation_available"] is True
    response = clerk.post(
        "/api/v1/accounts/issue",
        json=choice
        | {"command_id": str(uuid4()), "expected_revision": preview["revision"]},
    )
    assert response.status_code == 200, response.text
    result = response.json()["people"][0]
    assert result["status"] == "already_issued"
    assert result["invitation_id"] is None
    assert result["created_account"] is False
    with Session(engine) as db:
        assert db.get(User, existing.actor_id).is_active is False
        assert db.scalar(select(func.count()).select_from(IdentityToken)) == 0


def test_record_csv_import_is_replayable_without_accounts_or_matrix(clerk, engine):
    payload = {
        "source": "staff-csv",
        "record_type": "person",
        "delimiter": "semicolon",
        "content": "Ext;Jméno;Příjmení\nstaff;Eva;Žáková\n",
        "columns": {
            "external_id": "Ext",
            "first_name": "Jméno",
            "last_name": "Příjmení",
        },
        "defaults": {"role": "employee"},
    }
    identities = []
    for _ in range(2):
        preview = post(clerk, "school/imports/csv-previews", payload)
        assert preview["mode"] == "records"
        assert preview["can_confirm"] is True, preview
        response = clerk.post(
            "/api/v1/school/imports/" + preview["id"] + "/confirm",
            json={"command_id": str(uuid4()), "expected_revision": preview["revision"]},
        )
        assert response.status_code == 200, response.text
        identities.append(response.json()["records"][0]["person_id"])
    assert identities[0] == identities[1]
    with Session(engine) as db:
        assert (
            db.scalar(
                select(func.count()).select_from(
                    SQLModel.metadata.tables["registry_students"]
                )
            )
            == 0
        )
        assert db.scalar(select(func.count()).select_from(User)) == 1


@pytest.mark.postgres
@pytest.mark.parametrize(
    "linked, historical", [(True, True), (False, True), (False, False)]
)
def test_person_migration_keeps_credentials_and_rebinds_enrollment(
    engine, linked, historical
):
    from bod_core.people.migrations import (
        person_identity,
        person_references,
        prepare_legacy_people,
    )
    from bod_school.migrations import school_person_identity
    from sqlalchemy import inspect, text
    from sqlalchemy.schema import CreateSchema, DropSchema

    schema = "person_migration_" + uuid4().hex
    account_id, registry_id, enrollment_id = uuid4(), uuid4(), uuid4()
    if not historical:
        registry_id = account_id
    with engine.connect().execution_options(schema_translate_map={}) as connection:
        connection.execute(CreateSchema(schema))
        connection.commit()
        try:
            with connection.begin():
                connection.execute(text('SET LOCAL search_path TO "' + schema + '"'))
                connection.execute(
                    text("""
                    CREATE TABLE users (
                        id uuid PRIMARY KEY, username varchar(64) UNIQUE NOT NULL,
                        hashed_password varchar NOT NULL, is_active boolean NOT NULL,
                        must_change_password boolean NOT NULL,
                        first_name varchar(100), last_name varchar(100),
                        display_name varchar(100), gender varchar(16),
                        email varchar(254), phone varchar(32),
                        created_at timestamptz NOT NULL DEFAULT now(),
                        updated_at timestamptz NOT NULL DEFAULT now()
                    )
                """)
                )
                connection.execute(
                    text("""
                    CREATE TABLE identity_tokens (
                        id uuid PRIMARY KEY, user_id uuid REFERENCES users(id)
                    )
                """)
                )
                connection.execute(
                    text("""
                    CREATE TABLE user_roles (
                        user_id uuid REFERENCES users(id), role_code varchar(64)
                    )
                """)
                )
                connection.execute(
                    text("""
                    CREATE TABLE role_school_scopes (
                        role_code varchar(64), school_role_code varchar(64)
                    )
                """)
                )
                connection.execute(
                    text("""
                    CREATE TABLE registry_students (
                        id uuid PRIMARY KEY, linked_user_id uuid REFERENCES users(id),
                        first_name varchar(150), last_name varchar(150),
                        created_by uuid REFERENCES users(id),
                        created_at timestamptz DEFAULT now()
                    )
                """)
                )
                for name in ("class_enrollments", "teaching_group_memberships"):
                    connection.execute(
                        text(
                            f"CREATE TABLE {name} (id uuid PRIMARY KEY, "
                            "student_id uuid REFERENCES users(id), "
                            "registry_student_id uuid REFERENCES registry_students(id))"
                        )
                    )
                connection.execute(
                    text("""
                    CREATE TABLE school_import_identities (
                        source varchar, external_id varchar,
                        user_id uuid NOT NULL REFERENCES users(id),
                        PRIMARY KEY(source, external_id)
                    )
                """)
                )
                connection.execute(
                    text("""
                    INSERT INTO users (id, username, hashed_password, is_active,
                        must_change_password, first_name, last_name)
                    VALUES (:id, 'existing', 'existing-hash', false, false,
                        'Původní', 'Žák')
                """),
                    {"id": account_id},
                )
                connection.execute(
                    text("INSERT INTO user_roles VALUES (:id, 'student')"),
                    {"id": account_id},
                )
                connection.execute(
                    text("""
                    INSERT INTO registry_students
                        (id, linked_user_id, first_name, last_name, created_by)
                    VALUES (:id, :linked, 'Původní', 'Žák', :account)
                """),
                    {
                        "id": registry_id,
                        "account": account_id,
                        "linked": account_id if linked else None,
                    },
                )
                connection.execute(
                    text("INSERT INTO class_enrollments VALUES (:id, :account, :reg)"),
                    {
                        "id": enrollment_id,
                        "account": account_id,
                        "reg": registry_id if historical else None,
                    },
                )
                connection.execute(
                    text("""
                    INSERT INTO school_import_identities
                    VALUES ('legacy', 'student', :account)
                """),
                    {"account": account_id},
                )
                prepare_legacy_people(connection)
                person_identity(connection)
                school_person_identity(connection)
                person_references(
                    connection, ["class_enrollments", "teaching_group_memberships"]
                )
                person_identity(connection)
                school_person_identity(connection)
                account = (
                    connection.execute(
                        text("SELECT * FROM users WHERE id=:id"), {"id": account_id}
                    )
                    .mappings()
                    .one()
                )
                assert account["hashed_password"] == "existing-hash"
                assert account["is_active"] is False
                assert account["person_id"] == account_id
                assert (
                    connection.execute(
                        text("SELECT is_active FROM persons WHERE id=:id"),
                        {"id": account_id},
                    ).scalar_one()
                    is True
                )
                enrollment = (
                    connection.execute(text("SELECT * FROM class_enrollments"))
                    .mappings()
                    .one()
                )
                assert enrollment["id"] == enrollment_id
                assert enrollment["student_id"] == account_id
                assert enrollment["registry_student_id"] == (
                    registry_id if historical else None
                )
                matrix_person = connection.execute(
                    text("SELECT person_id FROM registry_students")
                ).scalar_one()
                assert (matrix_person == account_id) is historical
                assert any(
                    fk["constrained_columns"] == ["student_id"]
                    and fk["referred_table"] == "persons"
                    for fk in inspect(connection).get_foreign_keys(
                        "class_enrollments", schema=schema
                    )
                )
                assert (
                    connection.execute(
                        text("SELECT person_id FROM school_import_identities")
                    ).scalar_one()
                    == account_id
                )
                other_person, other_account = uuid4(), uuid4()
                connection.execute(
                    text("""
                    INSERT INTO persons (id, record_code, is_active,
                        created_at, updated_at)
                    VALUES (:id, 'other-person', true, now(), now())
                """),
                    {"id": other_person},
                )
                connection.execute(
                    text("""
                    INSERT INTO users (id, person_id, username, hashed_password,
                        is_active, must_change_password)
                    VALUES (:id, :person, 'new-account', 'new-hash', true, false)
                """),
                    {"id": other_account, "person": other_person},
                )
                prepare_legacy_people(connection)
                person_identity(connection)
                assert (
                    connection.execute(
                        text("SELECT id FROM persons WHERE id=:id"),
                        {"id": other_account},
                    ).first()
                    is None
                )
        finally:
            connection.rollback()
            connection.execute(DropSchema(schema, cascade=True))
            connection.commit()


def issue_and_activate(clerk, client, identity, username, roles):
    choice = {
        "people": [{"person_id": identity, "username": username, "role_codes": roles}]
    }
    preview = clerk.post("/api/v1/accounts/issue-preview", json=choice).json()
    assert preview["confirmation_available"], preview
    issued = clerk.post(
        "/api/v1/accounts/issue",
        json=choice
        | {"command_id": str(uuid4()), "expected_revision": preview["revision"]},
    )
    assert issued.status_code == 200, issued.text
    result = issued.json()["people"][0]
    path = "/api/v1/accounts/invitations/" + result["invitation_id"]
    token = clerk.get(path + "/handoff").json()["token"]
    password = "NewAccountPassword2026!"
    activated = client.post(
        "/api/v1/auth/activation/complete",
        json={"token": token, "new_password": password},
    )
    assert activated.status_code == 204, activated.text
    signed = client.post(
        "/api/v1/auth/login", json={"username": username, "password": password}
    )
    assert signed.status_code == 200, signed.text
    return result


def test_issued_teacher_and_student_use_person_scope_for_activities(api, clerk, engine):
    from datetime import UTC, datetime, timedelta

    from bod_core.access.models import RolePermission
    from fastapi.testclient import TestClient
    from server.main import app

    imported, _ = preview_and_import(
        clerk,
        {
            "mode": "records",
            "source": "activities-offline",
            "records": [
                {
                    "external_id": role,
                    "role": role,
                    "first_name": role,
                    "last_name": "Novák",
                }
                for role in ["student", "teacher"]
            ],
        },
    )
    people = {row["role"]: row["person_id"] for row in imported["records"]}
    plan = setup_plan(
        api,
        SimpleNamespace(actor_id=people["teacher"]),
        SimpleNamespace(actor_id=people["student"]),
    )
    with Session(engine) as db:
        for role, codes in {
            "teacher": ["activities.write", "grading.write"],
            "student": ["activities.read", "activities.respond"],
        }.items():
            for code in codes:
                db.add(RolePermission(role_code=role, permission_code=code))
        db.commit()
    with (
        TestClient(app, headers={"X-Requested-With": "bod"}) as teacher_client,
        TestClient(app, headers={"X-Requested-With": "bod"}) as student_client,
    ):
        teacher_account = issue_and_activate(
            clerk, teacher_client, people["teacher"], "teacher-live", ["teacher"]
        )
        student_account = issue_and_activate(
            clerk, student_client, people["student"], "student-live", ["student"]
        )
        assert teacher_account["account_id"] != people["teacher"]
        assert student_account["account_id"] != people["student"]
        draft = post(
            teacher_client,
            "activities/versions",
            {
                "command_id": str(uuid4()),
                "group_id": plan["group"]["id"],
                "subject_id": plan["subject"]["id"],
                "title": "Test identity",
                "due_at": (datetime.now(UTC) + timedelta(days=1)).isoformat(),
                "questions": [
                    {
                        "id": "answer",
                        "prompt": "1 + 1",
                        "options": ["2", "3"],
                        "correct_option": "2",
                    }
                ],
            },
        )
        path = "/api/v1/activities/versions/" + draft["id"]
        published = teacher_client.post(
            path + "/publish",
            json={"command_id": str(uuid4()), "expected_revision": draft["revision"]},
        )
        assert published.status_code == 200, published.text
        attempt = post(
            student_client,
            "activities/versions/" + draft["id"] + "/attempts",
            {"command_id": str(uuid4())},
        )
        assert attempt["student_id"] == people["student"]
        grade = post(
            teacher_client,
            "grading/grades",
            {
                "command_id": str(uuid4()),
                "group_id": plan["group"]["id"],
                "subject_id": plan["subject"]["id"],
                "student_id": people["student"],
                "period_from": "2026-09-01",
                "period_to": "2027-02-01",
                "graded_on": "2026-12-01",
                "scale": ["1", "2"],
                "value": "1",
            },
        )
        assert grade["student_id"] == people["student"]
        assert grade["created_by"] == teacher_account["account_id"]


def test_account_roles_are_separate_from_record_classification(
    api, clerk, clients, engine
):
    imported, _ = preview_and_import(
        clerk,
        {
            "mode": "records",
            "source": "role-separation",
            "records": [
                {
                    "external_id": "pupil",
                    "role": "student",
                    "first_name": "Žák",
                    "last_name": "Novák",
                }
            ],
        },
    )
    identity = imported["records"][0]["person_id"]
    issuer = clients("issue_without_roles", {"accounts.issue"})
    choice = {"people": [{"person_id": identity, "username": "no-default-roles"}]}
    preview = issuer.post("/api/v1/accounts/issue-preview", json=choice).json()
    response = issuer.post(
        "/api/v1/accounts/issue",
        json=choice
        | {"command_id": str(uuid4()), "expected_revision": preview["revision"]},
    )
    assert response.status_code == 200, response.text
    account = response.json()["people"][0]["account_id"]
    path = "/api/v1/accounts/" + account + "/roles"
    assert issuer.get(path).status_code == 403
    roles = clerk.get(path).json()
    assert roles["role_codes"] == []
    body = {
        "command_id": str(uuid4()),
        "expected_revision": roles["revision"],
        "role_codes": ["student"],
    }
    assigned = clerk.put(path, json=body)
    assert assigned.status_code == 200, assigned.text
    assert assigned.json()["role_codes"] == ["student"]
    assert clerk.put(path, json=body).json() == assigned.json()
    assert (
        clerk.put(
            path, json=body | {"command_id": str(uuid4()), "role_codes": []}
        ).status_code
        == 409
    )
    assert clerk.get("/api/v1/school/people/" + identity + "/roles").json()[
        "roles"
    ] == ["student"]

    batch = "/api/v1/school/people/roles/"
    changes = [
        dict(person_id=identity, add=["employee"]),
        dict(account_id=account, add=["nonexistent"]),
    ]
    blocked = clerk.post(batch + "preview", json={"changes": changes}).json()
    assert blocked["blocked_row"] == 2
    assert clerk.get("/api/v1/school/people/" + identity + "/roles").json()[
        "roles"
    ] == ["student"]
    changes[1]["add"] = ["student"]
    plan = clerk.post(batch + "preview", json={"changes": changes}).json()
    assert plan["confirmation_available"]
    cmd = dict(
        changes=changes,
        command_id=str(uuid4()),
        expected_revision=plan["preview_revision"],
    )
    for _ in range(2):
        assert clerk.post(batch + "confirm", json=cmd).json() == plan
    assert clerk.get("/api/v1/school/people/" + identity + "/roles").json()[
        "roles"
    ] == ["employee", "student"]


def test_record_names_stay_consistent_and_invalid_grant_preview_rolls_back(
    api, clerk, engine
):
    imported, _ = preview_and_import(
        clerk,
        {
            "mode": "records",
            "source": "names",
            "records": [
                {
                    "external_id": external,
                    "role": role,
                    "first_name": "Jan",
                    "last_name": "Novák",
                }
                for external, role in [("child", "student"), ("parent", "parent")]
            ],
        },
    )
    child = imported["records"][0]
    path = "/api/v1/people/" + child["person_id"]
    person = clerk.get(path).json()
    changed = clerk.put(
        path,
        json={
            "command_id": str(uuid4()),
            "expected_revision": person["revision"],
            "first_name": "Jana",
            "last_name": "Nová",
        },
    )
    assert changed.status_code == 200, changed.text
    with Session(engine) as db:
        row = (
            db.execute(select(SQLModel.metadata.tables["registry_students"]))
            .mappings()
            .one()
        )
        assert (row["first_name"], row["last_name"]) == ("Jana", "Nová")
    # stejny validacni kod chrani potvrzeni i nahled importu
    year = post(
        api,
        "school/school-years",
        {"name": "2040/2041", "starts_on": "2040-09-01", "ends_on": "2041-09-01"},
    )
    preview = post(
        clerk,
        "school/imports/previews",
        {
            "mode": "records",
            "source": "names",
            "parent_links": [
                {
                    "parent_external_id": "parent",
                    "student_external_id": "child",
                    "school_year_id": year["id"],
                    "relationship": "parent",
                    "access_from": "2026-01-01",
                    "record_from": "2039-01-01",
                    "can_read": True,
                    "can_request_excuse": False,
                    "adult_consent": False,
                    "grant_source": "names",
                }
            ],
        },
    )
    assert preview["can_confirm"] is False
    assert preview["validation_issues"][0]["reason"] == "parent_grant_invalid"
    with Session(engine) as db:
        assert (
            db.scalar(
                select(func.count()).select_from(
                    SQLModel.metadata.tables["parent_students"]
                )
            )
            == 0
        )
    path = "/api/v1/school/family-links/"
    for operation in ("link", "unlink"):
        changes = [
            dict(
                parent_id=imported["records"][1]["person_id"],
                student_id=child["person_id"],
                operation=operation,
            )
        ]
        plan = clerk.post(path + "preview", json={"changes": changes}).json()
        assert plan["confirmation_available"]
        assert plan["revoked_grants"] == int(operation == "unlink")
        cmd = dict(
            changes=changes,
            command_id=str(uuid4()),
            expected_revision=plan["preview_revision"],
        )
        for _ in range(2):
            assert clerk.post(path + "confirm", json=cmd).json() == plan
        with Session(engine) as db:
            grant = (
                db.execute(select(SQLModel.metadata.tables["parent_access_grants"]))
                .mappings()
                .one()
            )
            assert not grant["can_request_excuse"]
            assert (grant["revoked_at"] is None) == (operation == "link")


def test_resume_large_import(clerk):
    result, preview = preview_and_import(
        clerk,
        dict(
            mode="records",
            source="batch",
            records=[
                dict(
                    external_id=f"student-{i}",
                    role="student",
                    first_name="Jan",
                    last_name=f"Žák {i}",
                )
                for i in range(600)
            ],
        ),
    )
    path = "/api/v1/school/imports/" + preview["id"] + "/records-result"
    assert len(result["records"]) == 600
    selection = dict(
        people=[
            dict(
                person_id=row["person_id"],
                username=f"student-batch-{i}",
                role_codes=["student"],
                delivery_method="handoff",
            )
            for i, row in enumerate(result["records"][:500])
        ]
    )
    plan = clerk.post("/api/v1/accounts/issue-preview", json=selection).json()
    assert plan["confirmation_available"]
    issued = clerk.post(
        "/api/v1/accounts/issue",
        json=selection
        | dict(command_id=str(uuid4()), expected_revision=plan["revision"]),
    )
    assert issued.status_code == 200, issued.text[:300]
    pending = clerk.get(path, params={"unissued_only": True, "limit": 100}).json()
    assert pending["total_rows"] == 100
    assert (
        clerk.get("/api/v1/accounts/issued-batches?status=invited").json()[0][
            "invited_count"
        ]
        == 500
    )
    assert (
        clerk.get("/api/v1/accounts/issued-batches?status=already_issued").json() == []
    )


def test_data_only_import_contract(clerk):
    base = "/api/v1/school/imports"
    descriptor = clerk.get(base + "/profiles").json()[0]
    profile = descriptor["profile"]
    data = {
        name: profile[name] for name in ("contract_version", "revision", "profile_id")
    }
    data.update(
        approved_digest=descriptor["approval_digest"],
        content="external_id;first_name;last_name;role\ns1;Jan;Novák;student\ns2;Jan;Novák;student\np1;Eva;Nová;parent\n",
    )
    path = base + "/profile-previews"
    for change in ({"contract_version": 2}, {"approved_digest": "unknown"}):
        assert clerk.post(path, json=data | change).status_code == 422
    for kind in ("added", "skipped"):
        response = clerk.post(path, json=data)
        assert response.status_code == 201, response.text
        plan = response.json()
        assert plan["changes"][kind] == 3, plan
        confirm = clerk.post(
            base + "/" + plan["id"] + "/confirm",
            json={"command_id": str(uuid4()), "expected_revision": plan["revision"]},
        )
        assert confirm.status_code == 200, confirm.text
        assert len({r["person_id"] for r in confirm.json()["records"]}) == 3


def test_siblings_transfer_and_repeat_without_accounts(clerk, api, teacher):
    year = post(
        api,
        "school/school-years",
        dict(name="2026/2027", starts_on="2026-09-01", ends_on="2027-07-01"),
    )
    classes = [
        post(api, "school/classes", dict(name=name, school_year_id=year["id"]))
        for name in ("1.A", "1.B")
    ]
    rows = [
        dict(
            external_id=key,
            first_name="Jan",
            last_name="Novák",
            role="student",
            class_id=classes[0]["id"],
            valid_from="2026-09-01",
            valid_to="2027-01-01",
        )
        for key in ("s1", "s2")
    ]
    links = [
        dict(
            student_external_id=key,
            parent_external_id="p",
            relationship="parent",
            access_from="2026-09-01",
            can_read=True,
            can_request_excuse=False,
            adult_consent=False,
            grant_source="school",
        )
        for key in ("s1", "s2")
    ]
    request = dict(
        mode="records",
        source="sample",
        records=rows
        + [dict(external_id="p", role="parent", first_name="Eva", last_name="Nová")],
        parent_links=links,
    )
    first, _ = preview_and_import(clerk, request)
    assert len({r["parent_id"] for r in first["parent_links"]}) == 1
    assert len({r["student_id"] for r in first["parent_links"]}) == 2
    move = request | dict(
        records=[
            rows[0]
            | dict(
                class_id=classes[1]["id"],
                valid_from="2027-01-01",
                valid_to="2027-07-01",
            )
        ],
        parent_links=[],
    )
    changed, plan = preview_and_import(clerk, move)
    assert plan["changes"]["changed"] == 1
    repeated, plan = preview_and_import(clerk, move)
    assert plan["changes"]["skipped"] == 1
    assert (
        changed["records"][0]["class_enrollment_id"]
        == repeated["records"][0]["class_enrollment_id"]
    )
