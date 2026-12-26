from uuid import UUID, uuid4

import pytest
from bod_core.users.models import User
from sqlalchemy import func, select
from sqlmodel import Session, SQLModel

from tests.api.factories.registry import preview_and_import
from tests.api.support.http import post


def test_record_names_stay_consistent_and_invalid_grant_preview_rolls_back(
    api, clerk, engine, clients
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
    assert changed.status_code == 403
    registrar = clients("person_registrar", {"people.manage", "registry.manage"})
    data = dict(
        command_id=str(uuid4()),
        expected_revision=person["revision"],
        first_name="Jana",
        last_name="Nová",
    )
    assert "registry_name_reason_required" in registrar.put(path, json=data).text
    changed = registrar.put(path, json=data | {"reason": "Oprava zápisu"})
    assert changed.status_code == 200, changed.text
    phone = clerk.put(
        path,
        json=data
        | dict(
            command_id=str(uuid4()),
            expected_revision=changed.json()["revision"],
            phone="123456789",
        ),
    )
    assert phone.status_code == 200, phone.text
    imported_name = dict(
        external_id="child",
        role="student",
        update_identity=True,
        first_name="Eva",
        last_name="Nová",
    )
    preview = post(
        api,
        "school/imports/previews",
        dict(source="names", mode="records", records=[imported_name]),
    )
    assert not preview["can_confirm"]
    assert preview["validation_issues"][0]["reason"] == "registry_name_reason_required"
    denied = post(
        clerk,
        "school/imports/previews",
        dict(
            source="names",
            mode="records",
            records=[imported_name | dict(reason="Oprava")],
        ),
    )
    assert not denied["can_confirm"]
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
        assert plan["revoked_grants"] == 0
        assert plan["impacts"][0]["created_grants"] == 0
        cmd = dict(
            changes=changes,
            command_id=str(uuid4()),
            expected_revision=plan["preview_revision"],
        )
        for _ in range(2):
            assert clerk.post(path + "confirm", json=cmd).json() == plan
        with Session(engine) as db:
            assert not db.execute(
                select(SQLModel.metadata.tables["parent_access_grants"])
            ).first()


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


def test_person_directory_and_registration(api, clients):
    directory = "/api/v1/school/people"
    registry = "/api/v1/registry/students"
    name = dict(first_name="Dana", last_name="Veselá")
    school = clients("school_only", {"school.manage"})
    accounts = clients("account_only", {"accounts.issue"})
    body = dict(**name, school_roles=["teacher", "parent"], command_id=str(uuid4()))
    first = post(api, "school/people", body)
    assert post(api, "school/people", body) == first
    second = post(api, "school/people", body | {"command_id": str(uuid4())})
    assert len(school.get(directory + "/matches", params=name).json()) == 2
    choices = school.get(
        directory, params=dict(q="Veselá Dana", school_role="teacher")
    ).json()
    assert {row["person_id"] for row in choices} == {
        first["person_id"],
        second["person_id"],
    }
    assert not set(choices[0]) & {
        "email",
        "phone",
        "account_id",
        "account_status",
        "registry_student_id",
    }
    identity = first["person_id"]
    data = dict(
        command_id=str(uuid4()), person_id=identity, expected_revision=first["revision"]
    )
    assert school.post(registry, json=data).status_code == 403
    assert (
        api.post(registry, json=data | {"expected_revision": "0" * 64}).status_code
        == 409
    )
    student = post(api, "registry/students", data)
    assert student["link_state"] == "missing"
    assert post(api, "registry/students", data) == student
    assert (
        post(api, "registry/students", data | {"command_id": str(uuid4())})["id"]
        == student["id"]
    )
    path = registry + "/" + student["id"]
    assert api.get(path).json() == student
    assert accounts.get(path).status_code == 403
    card = directory + "/" + identity + "/context"
    assert accounts.get(card).status_code == 403
    view = accounts.get(card, params={"purpose": "accounts"}).json()
    assert "registry_student_id" not in view and view["account_status"] == "missing"
    assert api.get(card).json()["registry_student_id"] == student["id"]
    roles = directory + "/" + identity + "/roles"
    revision = school.get(roles).json()["revision"]
    remove = dict(
        command_id=str(uuid4()), expected_revision=revision, roles=["teacher"]
    )
    assert "person_role_in_use" in school.put(roles, json=remove).text
    changes = [dict(person_id=identity, remove=["student"])]
    preview = school.post(
        directory + "/roles/preview", json={"changes": changes}
    ).json()
    assert preview["reason"] == "person_role_in_use"
    assert "student" in preview["impacts"][0]["required_roles"]


def test_registry_repair_keeps_people_and_history(
    api, student, engine, clerk, anonymous_client, monkeypatch, registry, clients
):
    import pyotp
    from bod_core.auth.identity import issue
    from bod_core.auth.mfa import cipher
    from bod_core.auth.models import AuthSession, MfaCredential
    from bod_core.domain.repository import DomainRepository
    from bod_core.security import get_password_hash
    from bod_core.users.models import utcnow

    secret = pyotp.random_base32()
    other_login = "OldTestPassword2026!"
    assert student.get("/api/v1/auth/me").status_code == 200
    identity = str(student.actor_id)
    with Session(engine) as db:
        user = db.get(User, student.actor_id)
        user.first_name, user.last_name = "Petr", "Malý"
        username = user.username
        user.email = "old@example.org"
        user.hashed_password = get_password_hash(other_login)
        db.add(user)
        db.flush()
        user.email_verified_at = utcnow()
        db.add(
            MfaCredential(
                user_id=user.id,
                encrypted_secret=cipher().encrypt(secret.encode()).decode(),
                enabled=True,
                recovery_hashes=["unused"],
            )
        )
        tokens = {
            purpose: issue(
                DomainRepository(db), user, purpose, delivery_method="handoff"
            )
            for purpose in ("password_reset", "account_activation")
        }
        db.add(user)
        db.commit()
    original = dict(username=username, password=other_login)
    assert (
        "auth_second_factor_required"
        in anonymous_client.post("/api/v1/auth/login", json=original).text
    )
    original["otp"] = pyotp.TOTP(secret).now()
    assert anonymous_client.post("/api/v1/auth/login", json=original).status_code == 200
    assert anonymous_client.get("/api/v1/auth/me").status_code == 200
    person = api.get("/api/v1/people/" + identity).json()
    saved = api.put(
        "/api/v1/people/" + identity,
        json=dict(
            first_name="Petr",
            last_name="Malý",
            expected_revision=person["revision"],
            command_id=str(uuid4()),
        ),
    ).json()
    row = post(
        api,
        "registry/students",
        dict(
            person_id=identity,
            expected_revision=saved["revision"],
            command_id=str(uuid4()),
        ),
    )
    assert row["link_state"] == "confirmed"
    path = "/api/v1/registry/students/" + row["id"]
    for uid, state in [(None, "unconfirmed"), (identity, "confirmed")]:
        result = api.post(
            path + "/account",
            json=dict(
                linked_user_id=uid,
                reason="Kontrola",
                expected_revision=row["revision"],
                command_id=str(uuid4()),
            ),
        )
        assert result.status_code == 200, result.text
        row = result.json()
        assert row["account_id"] == identity and row["link_state"] == state
        assert api.get(path).json() == row
    other = post(
        api,
        "registry/students",
        dict(first_name="Petr", last_name="Malý", command_id=str(uuid4())),
    )
    from bod_core.operations.service import digest

    from tests.api.factories.reporting import command as make_command

    year = post(
        api,
        "school/school-years",
        dict(name="2031/2032", starts_on="2031-09-01", ends_on="2032-07-01"),
    )
    cls = post(api, "school/classes", dict(name="1.C", school_year_id=year["id"]))
    for index, card in enumerate((row, other)):
        post(
            api,
            "school/class-enrollments",
            dict(
                student_id=card["person_id"],
                class_id=cls["id"],
                valid_from="2031-09-01",
            ),
        )
        post(
            api,
            "registry/study-events",
            make_command(
                student_id=card["id"],
                institution_id=registry["institution"]["id"],
                effective_on="2031-09-01",
                event_type="started",
                source_reference=f"source-{index}",
            ),
        )
    clients("student", {"communication.use"})
    chat = post(
        api,
        "communication/conversations",
        make_command(kind="direct", member_ids=[identity]),
    )
    post(
        student,
        "communication/conversations/" + chat["id"] + "/messages",
        make_command(body="Test"),
    )

    def evidence():
        with Session(engine) as db:
            return {
                table: sorted(map(digest, DomainRepository(db).rows(table)))
                for table in (
                    "messages",
                    "registry_study_events",
                    "class_enrollments",
                    "conversation_members",
                )
            }

    before = evidence()
    request = dict(target_person_id=other["person_id"], reason="Záměna jmenovců")
    repair = path + "/account-repair/"
    blocked = api.post(repair + "preview", json=request).json()
    assert blocked["reason"] == "registry_different_person_requires_separate_account"
    assert blocked["issue_separate_account"] and not blocked["confirmation_available"]
    request.update(same_person_confirmed=True, reason="Ověřena shoda osoby")
    preview = api.post(repair + "preview", json=request).json()
    assert preview["confirmation_available"], preview
    assert preview["requires_personal_activation"]
    assert preview["account_history"]["authored_messages"] == 1
    for side in ("source", "target"):
        assert preview[side]["study_events"] == preview[side]["enrollments"] == 1
    command = request | dict(
        expected_revision=preview["preview_revision"], command_id=str(uuid4())
    )
    assert (
        api.post(
            repair + "confirm", json=command | {"expected_revision": "0" * 64}
        ).status_code
        == 409
    )
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier

    from bod_core.access.repository import AccessError, AccessRepository

    original_audit = AccessRepository.audit

    def fail_audit(self, actor, event, *args, **kwargs):
        if event == "registry.account_repaired":
            raise AccessError("conflict", "Test rollback", reason="test_audit_failure")
        return original_audit(self, actor, event, *args, **kwargs)

    with monkeypatch.context() as patch:
        patch.setattr(AccessRepository, "audit", fail_audit)
        failed = api.post(repair + "confirm", json=command)
        assert (
            failed.status_code == 409
            and failed.json()["error"]["reason"] == "test_audit_failure"
        )
    assert (
        student.get("/api/v1/auth/me").status_code
        == anonymous_client.get("/api/v1/auth/me").status_code
        == 200
    )
    assert api.get(path).json() == row
    assert api.get("/api/v1/registry/students/" + other["id"]).json() == other
    with Session(engine) as db:
        unchanged = db.get(User, student.actor_id)
        assert (
            unchanged.is_active
            and not unchanged.activation_pending
            and unchanged.email == "old@example.org"
            and unchanged.email_verified_at
        )
        assert db.get(MfaCredential, unchanged.id).enabled
    assert evidence() == before
    assert api.post(repair + "preview", json=request).json() == preview
    commands = [command, command | {"command_id": str(uuid4())}]
    barrier = Barrier(2)

    def submit(request):
        barrier.wait(timeout=10)
        return api.post(repair + "confirm", json=request)

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(submit, commands))
    assert sorted(r.status_code for r in results) == [200, 409]
    index = next(i for i, r in enumerate(results) if r.status_code == 200)
    result, command = results[index], commands[index]
    assert api.post(repair + "confirm", json=command).json() == result.json()
    assert student.get("/api/v1/auth/me").status_code == 401
    assert anonymous_client.get("/api/v1/auth/me").status_code == 401
    assert anonymous_client.post("/api/v1/auth/login", json=original).status_code == 401
    admin_path = "/api/v1/admin/users/" + identity
    for attempt in (
        api.patch(admin_path, json={"is_active": True}),
        api.patch(admin_path, json={"email": "old@example.org"}),
        api.post(admin_path + "/reset-password"),
    ):
        assert (
            attempt.status_code == 409 and "account_activation_required" in attempt.text
        ), attempt.text
    with Session(engine) as db:
        user = db.get(User, student.actor_id)
        assert not user.is_active and user.activation_pending
        assert user.email is None and user.email_verified_at is None
        assert db.get(MfaCredential, user.id) is None
        assert not db.execute(
            select(AuthSession).where(AuthSession.user_id == user.id)
        ).first()
        repo = DomainRepository(db)
        assert all(
            t["consumed_at"] for t in repo.rows("identity_tokens", user_id=user.id)
        )
        assert (
            len(repo.rows("audit_events", event_code="registry.account_repaired")) == 1
        )
    password = "NewStudentPassword2026!"
    for purpose, route in (
        ("password_reset", "password-reset"),
        ("account_activation", "activation"),
    ):
        denied = anonymous_client.post(
            "/api/v1/auth/" + route + "/complete",
            json=dict(token=tokens[purpose], new_password=password),
        )
        assert denied.status_code == 401, denied.text
    assert (
        anonymous_client.post(
            "/api/v1/auth/login", json=dict(username=username, password=other_login)
        ).status_code
        == 401
    )
    choice = {"people": [dict(person_id=other["person_id"], username=username)]}
    issue_path = "/api/v1/accounts/issue"
    plan = clerk.post(issue_path + "-preview", json=choice).json()
    assert plan["confirmation_available"], plan
    delivery = clerk.post(
        issue_path,
        json=choice | dict(command_id=str(uuid4()), expected_revision=plan["revision"]),
    ).json()["people"][0]
    invitation = delivery["invitation_id"]
    token = clerk.get(f"/api/v1/accounts/invitations/{invitation}/handoff").json()[
        "token"
    ]
    assert (
        anonymous_client.post(
            "/api/v1/auth/activation/complete",
            json=dict(token=token, new_password=password),
        ).status_code
        == 204
    )
    assert (
        anonymous_client.post(
            "/api/v1/auth/login", json=dict(username=username, password=other_login)
        ).status_code
        == 401
    )
    assert (
        anonymous_client.post(
            "/api/v1/auth/login", json=dict(username=username, password=password)
        ).status_code
        == 200
    )
    assert evidence() == before
    assert api.get(path).json()["link_state"] == "missing"
    target = api.get("/api/v1/registry/students/" + other["id"]).json()
    assert (
        target["account_id"] == identity and target["person_id"] == other["person_id"]
    )


def test_conflicting_account_blocks_issue_and_dm(api, student, engine, clerk):
    entry = post(
        api,
        "registry/students",
        dict(first_name="Jan", last_name="Nový", command_id=str(uuid4())),
    )
    with Session(engine) as db:
        table = SQLModel.metadata.tables["registry_students"]
        db.execute(
            table.update()
            .where(table.c.id == UUID(entry["id"]))
            .values(linked_user_id=student.actor_id)
        )
        db.commit()
    path = "/api/v1/registry/students/" + entry["id"]
    row = api.get(path).json()
    assert row["link_state"] == "conflict" and row["dm_user_id"] is None
    issue = clerk.post(
        "/api/v1/accounts/issue-preview",
        json={"people": [dict(person_id=entry["person_id"], username="otherstudent")]},
    ).json()
    assert "registry_identity_history_conflict" in issue["rows"][0]["conflicts"]
    chat = api.post(
        "/api/v1/communication/conversations",
        json=dict(
            kind="direct", member_ids=[str(student.actor_id)], command_id=str(uuid4())
        ),
    )
    assert "direct_identity_conflict" in chat.text
    request = dict(target_person_id=entry["person_id"], reason="Kontrola")
    preview = api.post(path + "/account-repair/preview", json=request).json()
    response = api.post(
        path + "/account-repair/confirm",
        json=request
        | dict(command_id=str(uuid4()), expected_revision=preview["preview_revision"]),
    )
    assert response.status_code == 200, response.text
    assert api.get(path).json()["link_state"] == "missing"


@pytest.mark.postgres
def test_concurrent_person_registration(api):
    from concurrent.futures import ThreadPoolExecutor

    person = post(
        api,
        "school/people",
        dict(first_name="Jan", last_name="Nový", command_id=str(uuid4())),
    )

    def register(_):
        return post(
            api,
            "registry/students",
            dict(
                person_id=person["person_id"],
                command_id=str(uuid4()),
                expected_revision=person["revision"],
            ),
        )

    with ThreadPoolExecutor(max_workers=2) as workers:
        results = list(workers.map(register, range(2)))
    assert results[0] == results[1]
