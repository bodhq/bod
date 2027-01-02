"""Prepare a repair, then run the same checks on a live or restored database."""

from uuid import uuid4

from bod_core.users.models import User
from sqlalchemy import select
from sqlmodel import Session

from tests.api.support.http import post


def prepare_account_repair(
    api, student, engine, clerk, anonymous_client, monkeypatch, institution_id, clients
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

    from tests.api.factories.registry import command as make_command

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
                institution_id=institution_id,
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

    def evidence(engine):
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

    before = evidence(engine)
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
    initial = request | dict(
        expected_revision=preview["preview_revision"], command_id=str(uuid4())
    )
    assert (
        api.post(
            repair + "confirm", json=initial | {"expected_revision": "0" * 64}
        ).status_code
        == 409
    )

    def verify(engine):
        assert evidence(engine) == before
        refreshed = api.post(repair + "preview", json=request)
        assert refreshed.status_code == 200, refreshed.text
        assert refreshed.json() == preview, [
            key for key, value in preview.items() if refreshed.json().get(key) != value
        ]
        from concurrent.futures import ThreadPoolExecutor
        from threading import Barrier

        from bod_core.access.repository import AccessError, AccessRepository

        original_audit = AccessRepository.audit

        def fail_audit(self, actor, event, *args, **kwargs):
            if event == "registry.account_repaired":
                raise AccessError(
                    "conflict", "Test rollback", reason="test_audit_failure"
                )
            return original_audit(self, actor, event, *args, **kwargs)

        with monkeypatch.context() as patch:
            patch.setattr(AccessRepository, "audit", fail_audit)
            failed = api.post(repair + "confirm", json=initial)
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
            factor = db.get(MfaCredential, unchanged.id)
            assert factor.enabled
            assert cipher().decrypt(factor.encrypted_secret.encode()) == secret.encode()
        assert evidence(engine) == before
        assert api.post(repair + "preview", json=request).json() == preview
        commands = [initial, initial | {"command_id": str(uuid4())}]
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
        assert (
            anonymous_client.post("/api/v1/auth/login", json=original).status_code
            == 401
        )
        admin_path = "/api/v1/admin/users/" + identity
        for attempt in (
            api.patch(admin_path, json={"is_active": True}),
            api.patch(admin_path, json={"email": "old@example.org"}),
            api.post(admin_path + "/reset-password"),
        ):
            assert (
                attempt.status_code == 409
                and "account_activation_required" in attempt.text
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
                len(repo.rows("audit_events", event_code="registry.account_repaired"))
                == 1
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
            json=choice
            | dict(command_id=str(uuid4()), expected_revision=plan["revision"]),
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
        assert evidence(engine) == before
        assert api.get(path).json()["link_state"] == "missing"
        target = api.get("/api/v1/registry/students/" + other["id"]).json()
        assert (
            target["account_id"] == identity
            and target["person_id"] == other["person_id"]
        )

    return verify
