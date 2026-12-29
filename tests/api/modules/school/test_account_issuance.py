import json
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from bod_core.auth.models import IdentityToken
from bod_core.operations.models import CommandRecord
from bod_core.users.models import User
from sqlalchemy import func, select
from sqlmodel import Session, SQLModel

from tests.api.factories.registry import issue_and_activate, preview_and_import
from tests.api.factories.timetable import publish, setup_plan
from tests.api.support.http import post


def test_school_without_accounts_then_activation_keeps_roster_and_history(
    api, clerk, engine, anonymous_client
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
    denied = anonymous_client.post(
        "/api/v1/auth/login", json={"username": "issued-student", "password": password}
    )
    assert denied.status_code == 401
    activated = anonymous_client.post(
        "/api/v1/auth/activation/complete",
        json={"token": token, "new_password": password},
    )
    assert activated.status_code == 204, activated.text
    assert (
        anonymous_client.post(
            "/api/v1/auth/activation/complete",
            json={"token": token, "new_password": password},
        ).status_code
        == 401
    )
    signed = anonymous_client.post(
        "/api/v1/auth/login", json={"username": "issued-student", "password": password}
    )
    assert signed.status_code == 200, signed.text
    schedule = anonymous_client.get(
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
        clerk,
        anonymous_client,
        people["parent"]["person_id"],
        "issued-parent",
        ["parent"],
    )
    assert parent_account["account_id"] != people["parent"]["person_id"]
    children = anonymous_client.get("/api/v1/classbook/my-children")
    assert children.status_code == 200, children.text
    assert children.json()[0]["student_id"] == people["student"]["person_id"]
    schedule = anonymous_client.get(
        "/api/v1/timetable/schedule",
        params={"date_from": "2026-09-01", "date_to": "2026-09-02"},
    )
    assert schedule.status_code == 200, schedule.text
    assert schedule.json()[0]["group_id"] == plan["group"]["id"]


def test_issue_requires_separate_role_permission_and_invitation_is_revocable(
    api, clients, clerk, engine, anonymous_client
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
    manager = clients("manager_without_roles", {"users.manage", "accounts.issue"})
    assert manager.get(path).status_code == 200
    assert manager.get(path + "/handoff").status_code == 403
    secret = clerk.get(path + "/handoff").json()["token"]
    status = clerk.get(path).json()
    revoked = clerk.post(
        path + "/revoke",
        json={"command_id": str(uuid4()), "expected_revision": status["revision"]},
    )
    assert revoked.status_code == 200, revoked.text
    assert revoked.json()["status"] == "revoked"
    assert (
        anonymous_client.post(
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
    api, clerk, clients, engine, anonymous_client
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
    invitation = (
        "/api/v1/accounts/invitations/" + response.json()["people"][0]["invitation_id"]
    )
    token = issuer.get(invitation + "/handoff").json()["token"]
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
    assert issuer.get(invitation).json()["status"] == "revoked"
    assert issuer.get(invitation + "/handoff").status_code == 422
    assert (
        anonymous_client.post(
            "/api/v1/auth/activation/complete",
            json={"token": token, "new_password": "SupersededPassword2026!"},
        ).status_code
        == 401
    )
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


def test_issue_rechecks_grants_and_rolls_back_whole_batch(clerk, engine, monkeypatch):
    from bod_core.access.models import RolePermission
    from bod_core.access.repository import AccessError
    from bod_core.audit.models import AuditEvent
    from bod_core.people.routes import accounts

    imported, _ = preview_and_import(
        clerk,
        dict(
            mode="records",
            source="rollback",
            records=[
                dict(
                    external_id=str(i),
                    role="student",
                    first_name="Demo",
                    last_name=f"Test {i}",
                )
                for i in range(2)
            ],
        ),
    )
    choice = dict(
        people=[
            dict(
                person_id=row["person_id"],
                username=f"rollback-{i}",
                role_codes=["student"],
            )
            for i, row in enumerate(imported["records"])
        ]
    )
    url = "/api/v1/accounts/issue"
    preview = clerk.post(url + "-preview", json=choice).json()
    assert preview["confirmation_available"]
    command = choice | dict(
        expected_revision=preview["revision"], command_id=str(uuid4())
    )
    with Session(engine) as db:
        grant = db.get(RolePermission, ("record_clerk", "accounts.roles.assign"))
        db.delete(grant)
        db.commit()
    assert clerk.post(url, json=command).status_code == 409
    with Session(engine) as db:
        db.add(
            RolePermission(
                role_code="record_clerk", permission_code="accounts.roles.assign"
            )
        )
        db.commit()
    original = accounts.issue_activation
    calls = 0

    def fail_second(*args, **kwargs):
        nonlocal calls
        calls += 1
        if calls == 2:
            raise AccessError("conflict", "Test rollback")
        return original(*args, **kwargs)

    with monkeypatch.context() as patch:
        patch.setattr(accounts, "issue_activation", fail_second)
        assert clerk.post(url, json=command).status_code == 409
        assert calls == 2
    with Session(engine) as db:
        assert not db.scalars(
            select(User).where(User.username.like("rollback-%"))
        ).all()
        assert not db.scalars(select(IdentityToken)).all()
        assert not db.scalars(
            select(AuditEvent).where(AuditEvent.event_code == "people.account_issued")
        ).all()
    result = clerk.post(url, json=command)
    assert result.status_code == 200
    assert clerk.post(url, json=command).json() == result.json()
    with Session(engine) as db:
        assert len(db.scalars(select(IdentityToken)).all()) == 2
        assert (
            len(
                db.scalars(
                    select(AuditEvent).where(
                        AuditEvent.event_code == "people.account_issued"
                    )
                ).all()
            )
            == 2
        )


@pytest.mark.parametrize(
    "engine",
    ["sqlite", pytest.param("fresh", marks=pytest.mark.postgres)],
    indirect=True,
)
def test_issue_preview_keeps_school_roles_separate_in_batch(clerk):
    imported, _ = preview_and_import(
        clerk,
        dict(
            mode="records",
            source="role-selection",
            records=[
                dict(external_id=role, role=role, first_name="Demo", last_name=role)
                for role in ["student", "teacher"]
            ],
        ),
    )
    people = [
        dict(
            person_id=row["person_id"],
            username="demo-" + row["external_id"],
            role_codes=["teacher"],
        )
        for row in imported["records"]
    ]
    preview = clerk.post("/api/v1/accounts/issue-preview", json={"people": people})
    assert preview.status_code == 200
    assert not preview.json()["confirmation_available"]
    assert {row["username"]: row["conflicts"] for row in preview.json()["rows"]} == {
        "demo-student": ["role_not_delegable"],
        "demo-teacher": [],
    }


@pytest.mark.parametrize("changed", ["persons", "roles"])
def test_stale_person_or_role_never_partially_issues(clerk, engine, changed):
    from sqlalchemy import update

    imported, _ = preview_and_import(
        clerk,
        dict(
            mode="records",
            source="changed",
            records=[
                dict(
                    external_id=str(i),
                    role="student",
                    first_name="Demo",
                    last_name=f"Test {i}",
                )
                for i in range(2)
            ],
        ),
    )
    people = [
        dict(
            person_id=row["person_id"], username=f"changed-{i}", role_codes=["student"]
        )
        for i, row in enumerate(imported["records"])
    ]
    url = "/api/v1/accounts/issue"
    plan = clerk.post(url + "-preview", json={"people": people}).json()
    assert plan["confirmation_available"]
    table = SQLModel.metadata.tables[changed]
    with engine.begin() as conn:
        stmt = update(table)
        if changed == "persons":
            stmt = stmt.where(table.c.id == UUID(people[-1]["person_id"])).values(
                first_name="Change"
            )
        else:
            stmt = stmt.where(table.c.code == "student").values(name="Change")
        assert conn.execute(stmt).rowcount == 1
    response = clerk.post(
        url,
        json=dict(
            people=people, expected_revision=plan["revision"], command_id=str(uuid4())
        ),
    )
    assert response.status_code == 409
    assert response.json()["error"]["reason"] == "stale_account_preview"
    with Session(engine) as db:
        assert not db.scalars(select(User).where(User.username.like("changed-%"))).all()
        assert not db.scalars(select(IdentityToken)).all()


def test_delayed_handoff_cannot_activate_at_expiry(
    clerk, anonymous_client, monkeypatch
):
    from datetime import UTC, datetime

    from bod_core.auth import identity
    from bod_core.people import accounts

    imported, _ = preview_and_import(
        clerk,
        dict(
            mode="records",
            source="expired",
            records=[
                dict(
                    external_id="a",
                    role="student",
                    first_name="Demo",
                    last_name="Expiry",
                )
            ],
        ),
    )
    choice = dict(
        people=[
            dict(
                person_id=imported["records"][0]["person_id"],
                username="late-user",
                role_codes=["student"],
            )
        ]
    )
    url = "/api/v1/accounts/issue"
    plan = clerk.post(url + "-preview", json=choice).json()
    req = choice | dict(expected_revision=plan["revision"], command_id=str(uuid4()))
    result = clerk.post(url, json=req).json()
    path = "/api/v1/accounts/invitations/" + result["people"][0]["invitation_id"]
    delayed = clerk.get(path + "/handoff").json()
    boundary = datetime.fromisoformat(delayed["expires_at"]).replace(tzinfo=UTC)
    for module in (identity, accounts):
        monkeypatch.setattr(module, "utcnow", lambda: boundary)
    assert clerk.post(url, json=req).json() == result
    assert clerk.get(path).json()["status"] == "expired"
    assert clerk.get(path + "/handoff").status_code == 422
    assert (
        anonymous_client.post(
            "/api/v1/auth/activation/complete",
            json=dict(token=delayed["token"], new_password="TimeLimitTest2026!"),
        ).status_code
        == 401
    )


def test_issue_rechecks_role_context_and_pending_account_grants(api, clerk, engine):
    from bod_core.access.models import UserRole

    role = dict(code="custom_pupil", name="Test", school_role_code="student")
    created = post(api, "admin/roles", role)
    imported, _ = preview_and_import(
        clerk,
        dict(
            mode="records",
            source="scope",
            records=[
                dict(
                    external_id=str(i),
                    role="student",
                    first_name="Demo",
                    last_name=f"Test {i}",
                )
                for i in range(2)
            ],
        ),
    )
    people = [
        dict(
            person_id=row["person_id"], username=f"scope-{i}", role_codes=[role["code"]]
        )
        for i, row in enumerate(imported["records"])
    ]
    url = "/api/v1/accounts/issue"

    def preview(selected):
        plan = api.post(url + "-preview", json={"people": selected}).json()
        assert plan["confirmation_available"]
        return dict(
            people=selected, expected_revision=plan["revision"], command_id=str(uuid4())
        )

    def stale(command):
        denied = api.post(url, json=command)
        assert denied.status_code == 409, denied.text
        assert denied.json()["error"]["reason"] == "stale_account_preview"
        with Session(engine) as db:
            assert not db.scalars(select(User).where(User.username == "scope-1")).all()

    initial = preview(people)
    updated = api.put(
        "/api/v1/admin/roles/" + role["code"],
        json=dict(
            name="Test",
            school_role_code="teacher",
            expected_revision=created["revision"],
        ),
    )
    assert updated.status_code == 200, updated.text
    stale(initial)
    updated = api.put(
        "/api/v1/admin/roles/" + role["code"],
        json=dict(
            name="Test",
            school_role_code="student",
            expected_revision=updated.json()["revision"],
        ),
    )
    assert updated.status_code == 200
    issued = api.post(url, json=preview(people[:1])).json()["people"][0]
    again = preview(people)
    with Session(engine) as db:
        db.add(UserRole(user_id=UUID(issued["account_id"]), role_code="student"))
        db.commit()
    stale(again)
    with Session(engine) as db:
        (token,) = db.scalars(select(IdentityToken)).all()
        assert str(token.id) == issued["invitation_id"] and token.revoked_at is None


def test_settings_and_registry_share_pending_invitations(
    api, clerk, clients, engine, monkeypatch, anonymous_client
):
    from bod_core.auth.identity import CODE_VALIDITY_MINUTES
    from bod_core.config import settings

    monkeypatch.setattr(settings, "smtp_host", "mail.invalid")
    monkeypatch.setattr(settings, "smtp_sender", "school@example.org")
    monkeypatch.setattr(settings, "require_account_invitations", True)
    settings_path = "/api/v1/admin/users/issue"
    registry_path = "/api/v1/accounts/issue"
    people = [
        post(
            api,
            "people",
            dict(
                command_id=str(uuid4()),
                first_name="Jan",
                last_name="Nový",
                email=f"demo-{i}@example.org",
            ),
        )
        for i in range(4)
    ]
    choice = dict(
        people=[
            dict(
                person_id=row["id"],
                username=f"invite-{i}",
                role_codes=[role],
                delivery_method="email" if i == 1 else "handoff",
            )
            for i, (row, role) in enumerate(
                zip(people, ["admin", "teacher", "student", "parent"], strict=True)
            )
        ]
    )
    manager = clients("manager_only", {"users.manage"})
    for client in (clerk, manager):
        assert client.post(settings_path + "-preview", json=choice).status_code == 403
    plan = api.post(settings_path + "-preview", json=choice).json()
    assert plan["confirmation_available"]
    assert all(
        r["status"] == "invite" and r["validity_minutes"] == CODE_VALIDITY_MINUTES
        for r in plan["rows"]
    )
    assert plan == api.post(registry_path + "-preview", json=choice).json()
    command = choice | dict(command_id=str(uuid4()), expected_revision=plan["revision"])
    saved = api.post(settings_path, json=command)
    assert saved.status_code == 200, saved.text
    assert saved.json() == api.post(registry_path, json=command).json()
    rows = saved.json()["people"]
    assert [r["person_id"] for r in rows] == [p["id"] for p in people]
    assert [r["delivery_method"] for r in rows] == [
        item["delivery_method"] for item in choice["people"]
    ]
    assert all(r["expires_at"] and r["status"] == "invited" for r in rows)
    with Session(engine) as db:
        assert len(db.scalars(select(IdentityToken)).all()) == 4
        for row in rows:
            user = db.get(User, UUID(row["account_id"]))
            assert user.activation_pending and not user.is_active
    path = "/api/v1/accounts/invitations/"
    assert api.get(path + rows[1]["invitation_id"] + "/handoff").status_code == 422
    original = path + rows[0]["invitation_id"]
    old_token = api.get(original + "/handoff").json()["token"]
    again = dict(people=[choice["people"][0] | dict(role_codes=[])])
    denied = clerk.post(registry_path + "-preview", json=again).json()
    assert "role_not_delegable" in denied["rows"][0]["conflicts"]
    assert not denied["confirmation_available"]
    preview = api.post(settings_path + "-preview", json=again).json()
    assert preview["rows"][0]["status"] == "reissue"
    response = api.post(
        settings_path,
        json=again
        | dict(expected_revision=preview["revision"], command_id=str(uuid4())),
    )
    assert response.status_code == 200
    assert not response.json()["people"][0]["created_account"]
    assert api.get(original).json()["status"] == "revoked"
    assert (
        anonymous_client.post(
            "/api/v1/auth/activation/complete",
            json=dict(token=old_token, new_password="ExamplePassword2026!"),
        ).status_code
        == 401
    )


@pytest.mark.postgres
def test_activation_audit_failure_and_simultaneous_retry(
    api, clerk, anonymous_client, engine, monkeypatch
):
    from concurrent.futures import ThreadPoolExecutor

    from bod_core.access.repository import AccessError, AccessRepository

    person = post(
        api,
        "people",
        dict(command_id=str(uuid4()), first_name="Demo", last_name="Test"),
    )
    body = dict(people=[dict(person_id=person["id"], username="activation-race")])
    url = "/api/v1/accounts/issue"
    preview = api.post(url + "-preview", json=body).json()
    result = api.post(
        url,
        json=body
        | dict(command_id=str(uuid4()), expected_revision=preview["revision"]),
    ).json()["people"][0]
    handoff = "/api/v1/accounts/invitations/" + result["invitation_id"] + "/handoff"
    token = api.get(handoff).json()["token"]
    request = dict(token=token, new_password="SingleActivation2026!")
    activate = "/api/v1/auth/activation/complete"
    original = AccessRepository.audit

    def fail(self, actor, event, *args, **kwargs):
        if event == "identity.account_activated":
            raise AccessError("conflict", "Test rollback")
        return original(self, actor, event, *args, **kwargs)

    with monkeypatch.context() as patch:
        patch.setattr(AccessRepository, "audit", fail)
        assert anonymous_client.post(activate, json=request).status_code == 409
    with Session(engine) as db:
        assert db.get(IdentityToken, UUID(result["invitation_id"])).consumed_at is None
        assert db.get(User, UUID(result["account_id"])).activation_pending
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(
            pool.map(lambda _: anonymous_client.post(activate, json=request), range(2))
        )
    assert sorted(response.status_code for response in results) == [204, 401]
    assert anonymous_client.get("/api/v1/auth/me").status_code == 401


def test_unrelated_issuance_preserves_preview_but_username_collision_invalidates_it(
    clerk,
):
    imported, _ = preview_and_import(
        clerk,
        dict(
            mode="records",
            source="independent",
            records=[
                dict(
                    external_id=str(i),
                    role="student",
                    first_name="Jan",
                    last_name="Novák",
                )
                for i in range(3)
            ],
        ),
    )
    url = "/api/v1/accounts/issue"

    def prepare(index, username):
        choice = dict(
            people=[
                dict(
                    person_id=imported["records"][index]["person_id"],
                    username=username,
                    role_codes=["student"],
                )
            ]
        )
        preview = clerk.post(url + "-preview", json=choice).json()
        assert preview["confirmation_available"]
        return choice | dict(
            command_id=str(uuid4()), expected_revision=preview["revision"]
        )

    first = prepare(0, "first-student")
    independent = prepare(1, "other-student")
    collision = prepare(2, "first-student")
    assert clerk.post(url, json=first).status_code == 200
    assert clerk.post(url, json=independent).status_code == 200
    blocked = clerk.post(url, json=collision)
    assert blocked.status_code == 409
    assert blocked.json()["error"]["reason"] == "stale_account_preview"
    repeat = prepare(0, "first-student")
    newer = prepare(0, "first-student")
    assert clerk.post(url, json=newer).status_code == 200
    assert clerk.post(url, json=repeat).status_code == 409


def issue_invitation_paths(api, people):
    url = "/api/v1/accounts/issue"
    preview = api.post(url + "-preview", json=dict(people=people)).json()
    assert preview["confirmation_available"]
    response = api.post(
        url,
        json=dict(
            people=people,
            command_id=str(uuid4()),
            expected_revision=preview["revision"],
        ),
    )
    assert response.status_code == 200, response.text
    return [
        "/api/v1/accounts/invitations/" + item["invitation_id"]
        for item in response.json()["people"]
    ]


@pytest.mark.parametrize(
    "engine",
    ["sqlite", pytest.param("fresh", marks=pytest.mark.postgres)],
    indirect=True,
)
def test_role_edit_revokes_only_affected_invitations(
    api, clerk, anonymous_client, monkeypatch
):
    from bod_core.access.repository import AccessError, AccessRepository

    role = post(
        api,
        "admin/roles",
        dict(code="pupil_group", name="Žáci", school_role_code="student"),
    )
    imported, _ = preview_and_import(
        clerk,
        dict(
            mode="records",
            source="role-edits",
            records=[
                dict(
                    external_id=str(i),
                    role="student",
                    first_name="Jan",
                    last_name="Nový",
                )
                for i in range(3)
            ],
        ),
    )
    choices = [
        dict(
            person_id=row["person_id"],
            username=f"role-edit-{i}",
            role_codes=["pupil_group" if i < 2 else "student"],
        )
        for i, row in enumerate(imported["records"])
    ]

    first, second, unrelated = issue_invitation_paths(api, choices)
    token = api.get(first + "/handoff").json()["token"]
    url = "/api/v1/admin/roles/pupil_group"
    body = dict(
        name="Přejmenováno",
        school_role_code="student",
        expected_revision=role["revision"],
    )
    renamed = api.put(url, json=body)
    assert renamed.status_code == 200
    assert api.get(first).json()["status"] == "pending"
    body.update(
        permission_codes=["profile.self.read"],
        expected_revision=renamed.json()["revision"],
    )

    def fail_audit(*args, **kwargs):
        raise AccessError("conflict", "Test rollback")

    with monkeypatch.context() as patch:
        patch.setattr(AccessRepository, "audit", fail_audit)
        assert api.put(url, json=body).status_code == 409
    assert api.get(first).json()["status"] == "pending"
    changed = api.put(url, json=body)
    assert changed.status_code == 200, changed.text
    for invitation in (first, second):
        assert api.get(invitation).json()["status"] == "revoked"
        assert api.get(invitation + "/handoff").status_code == 422
    assert (
        anonymous_client.post(
            "/api/v1/auth/activation/complete",
            json=dict(token=token, new_password="AlteredRoles2026!"),
        ).status_code
        == 401
    )
    (replacement,) = issue_invitation_paths(api, choices[:1])
    body.update(
        school_role_code="teacher", expected_revision=changed.json()["revision"]
    )
    assert api.put(url, json=body).status_code == 200
    assert api.get(replacement).json()["status"] == "revoked"
    assert api.get(unrelated).json()["status"] == "pending"
    assert api.get(unrelated + "/handoff").status_code == 200


def invitation_choices(api, count, delivery_method="handoff"):
    choices = []
    for index in range(count):
        person = post(
            api,
            "people",
            dict(
                command_id=str(uuid4()),
                first_name="Jan",
                last_name="Nový",
                email=f"demo-{index}@example.org",
            ),
        )
        choices.append(
            dict(
                person_id=person["id"],
                username=f"invite-check-{index}",
                delivery_method=delivery_method,
            )
        )
    return choices


@pytest.mark.parametrize(
    "engine",
    ["sqlite", pytest.param("fresh", marks=pytest.mark.postgres)],
    indirect=True,
)
def test_activation_rechecks_identity_revocation_and_attempt_limit(
    api, clerk, anonymous_client, engine
):
    from bod_core.auth.identity import MAX_TOKEN_FAILURES
    from bod_core.people.models import Person
    from bod_core.users.models import utcnow

    people = invitation_choices(api, 4)
    paths = issue_invitation_paths(api, people)
    secrets = [api.get(path + "/handoff").json()["token"] for path in paths]
    ids = [UUID(path.rsplit("/", 1)[1]) for path in paths]
    with Session(engine) as db:
        db.get(Person, UUID(people[0]["person_id"])).is_active = False
        db.get(IdentityToken, ids[1]).revoked_at = utcnow()
        db.get(IdentityToken, ids[2]).failed_attempts = MAX_TOKEN_FAILURES
        db.get(IdentityToken, ids[3]).failed_attempts = MAX_TOKEN_FAILURES - 1
        db.commit()

    def activate(token):
        response = anonymous_client.post(
            "/api/v1/auth/activation/complete",
            json=dict(token=token, new_password="ValidationDemo2026!"),
        )
        assert response.status_code == 401

    assert api.get(paths[0] + "/handoff").status_code == 403
    activate(secrets[3] + "x")
    for path, token in zip(paths, secrets, strict=True):
        activate(token)
        assert api.get(path).json()["status"] == "revoked"
        assert api.get(path + "/handoff").status_code == 422
    url = "/api/v1/accounts/invitations"
    assert api.get(url).json() == []
    assert {
        UUID(item["id"]) for item in api.get(url + "?status=revoked").json()
    } == set(ids)
    with Session(engine) as db:
        assert all(
            not db.get(User, db.get(IdentityToken, uid).user_id).is_active
            for uid in ids
        )


def test_email_delivery_rechecks_pending_invitation_before_sending(
    api, clerk, engine, monkeypatch, anonymous_client
):
    from bod_core.auth import delivery, identity
    from bod_core.auth.models import IdentityDelivery
    from bod_core.config import settings
    from bod_core.people.models import Person

    claim = delivery._next
    monkeypatch.setattr(delivery, "_next", lambda engine: None)
    sent = []
    monkeypatch.setattr(identity, "deliver", lambda *args: sent.append(args))
    monkeypatch.setattr(settings, "smtp_host", "mail.invalid")
    monkeypatch.setattr(settings, "smtp_sender", "school@example.org")
    people = invitation_choices(api, 3, "email")
    paths = issue_invitation_paths(api, people)
    with Session(engine) as db:
        db.get(Person, UUID(people[0]["person_id"])).is_active = False
        old_id = UUID(paths[1].rsplit("/", 1)[1])
        db.get(IdentityToken, old_id).failed_attempts = identity.MAX_TOKEN_FAILURES
        db.commit()
    for _ in paths:
        key = claim(engine)
        assert key is not None
        delivery._send(engine, key)
        delivery._send(engine, key)
    assert len(sent) == 1
    address, purpose, token = sent[0]
    assert (address, purpose) == ("demo-2@example.org", "account_activation")
    with Session(engine) as db:
        assert sorted(db.scalars(select(IdentityDelivery.status))) == [
            "cancelled",
            "cancelled",
            "sent",
        ]
    result = anonymous_client.post(
        "/api/v1/auth/activation/complete",
        json=dict(token=token, new_password="ValidationDemo2026!"),
    )
    assert result.status_code == 204
    assert api.get(paths[2]).json()["status"] == "used"


@pytest.mark.parametrize(
    "engine",
    ["sqlite", pytest.param("fresh", marks=pytest.mark.postgres)],
    indirect=True,
)
def test_account_import_honors_invitation_cutover(
    api, clerk, engine, monkeypatch, anonymous_client
):
    from bod_core.config import settings

    payload = dict(
        source="migration",
        rows=[dict(external_id="s", username="new.student")],
        parents=[dict(external_id="p", username="new.parent")],
        parent_links=[
            dict(
                parent_external_id="p",
                student_external_id="s",
                relationship="parent",
                access_from="2026-09-01",
                can_read=True,
                can_request_excuse=False,
                adult_consent=False,
                grant_source="fixture",
            )
        ],
    )
    monkeypatch.setattr(settings, "require_account_invitations", False)
    preview = post(api, "school/imports/previews", payload)
    assert preview["can_confirm"]
    monkeypatch.setattr(settings, "require_account_invitations", True)
    stale = api.post(
        f"/api/v1/school/imports/{preview['id']}/confirm",
        json=dict(command_id=str(uuid4()), expected_revision=preview["revision"]),
    )
    assert (
        stale.status_code == 409
        and stale.json()["error"]["reason"] == "stale_import_preview"
    )
    result, _ = preview_and_import(api, payload)
    for key, role in (("rows", "student"), ("parents", "parent")):
        row = result[key][0]
        with Session(engine) as db:
            user = db.get(User, UUID(row["user_id"]))
            assert not user.is_active and user.activation_pending
        issued = issue_and_activate(
            clerk, anonymous_client, row["person_id"], f"new.{role}", [role]
        )
        assert issued["account_id"] == row["user_id"] and not issued["created_account"]
        anonymous_client.cookies.clear()
    replay, _ = preview_and_import(api, payload)
    assert all(not replay[key][0]["created_account"] for key in ("rows", "parents"))
    with Session(engine) as db:
        for key in ("rows", "parents"):
            user = db.get(User, UUID(result[key][0]["user_id"]))
            assert user.is_active and not user.activation_pending
