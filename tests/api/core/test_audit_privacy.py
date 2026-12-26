from datetime import timedelta
from uuid import UUID, uuid4

import pytest
from bod_core.audit.models import AuditEvent
from bod_core.privacy.models import DataPolicy
from bod_core.users.models import utcnow
from server.audit_receipts import check_receipts, verify_register
from server.scripts.audit_maintenance import Approval, batch, inventory
from server.scripts.maintain_records import audit_retention_preview
from sqlmodel import Session, select

from tests.api.factories.accounts import issue


def test_private_profile_never_copied_to_audit(admin, db_engine):
    profile = dict(
        first_name="SyntheticUnique", email="private@example.org", gender="other"
    )
    url = "/api/v1/admin/users"
    created = admin.post(
        url, json=dict(username="audit.probe", role_codes=["student"], **profile)
    )
    assert created.status_code == 201
    url += "/" + created.json()["user"]["id"]
    assert (
        admin.patch(
            "/api/v1/users/me", json={"first_name": profile["first_name"]}
        ).status_code
        == 200
    )
    assert (
        admin.patch(url, json={"first_name": None, "gender": None}).status_code == 200
    )
    assert (
        admin.patch(url, json={"emergency_block": True, "is_active": False}).status_code
        == 200
    )
    assert admin.delete(url).status_code == 204
    assert admin.get(url).status_code == 404
    events = admin.get("/api/v1/admin/audit").json()
    assert all(row["before_data"] is row["after_data"] is None for row in events)
    with Session(db_engine) as db:
        records = {e.event_code: e for e in db.exec(select(AuditEvent))}
        for code in (
            "admin.bootstrapped",
            "profile.updated",
            "user.created",
            "user.updated",
            "user.emergency_blocked",
            "user.deleted",
        ):
            record = records[code]
            assert record.entity_id
            for snapshot in (record.before_data, record.after_data):
                assert set(snapshot or {}) <= {
                    "roles",
                    "is_active",
                    "must_change_password",
                }
        assert records["user.emergency_blocked"].after_data["is_active"] is False


@pytest.mark.parametrize(
    "backend", ["sqlite", pytest.param("postgres", marks=pytest.mark.postgres)]
)
def test_approved_retention_and_minimization(admin, db_engine, backend, tmp_path):
    uid = UUID(admin.get("/api/v1/auth/me").json()["id"])
    second = UUID(issue(admin, username="reviewer", roles=["admin"])["user"]["id"])
    now = utcnow()
    with Session(db_engine, expire_on_commit=False) as db:
        assert audit_retention_preview(db)["status"] == "policy_missing"
        policy = DataPolicy(
            dataset="core.audit",
            purpose="test",
            lawful_basis="test",
            source="test",
            recipients=["admin"],
            retention_rule="test",
            reviewed_by=uid,
        )
        db.add(policy)
        db.flush()
        assert audit_retention_preview(db)["status"] == "duration_unspecified"
        policy.retention_days = 90
        db.add(policy)

        def historic(days, code="user.updated", kind="users"):
            e = AuditEvent(
                operation="updated",
                event_code=code,
                entity_type=kind,
                created_at=now - timedelta(days=days),
                before_data={"email": "marker", "is_active": True},
            )
            db.add(e)
            return e.id

        boundary = historic(90)
        for i in range(6):
            historic(
                120 if i < 3 else 210,
                "registry.account_repaired" if i == 0 else "sample",
                "lesson_changes",
            )
        old = historic(201)
        db.commit()
        assert inventory(db)["needs_minimization"]["user.updated"] == 2
        plan = audit_retention_preview(db, now)
        assert [
            plan[k]
            for k in (
                "older_than_policy",
                "protected_history",
                "within_notification_window",
            )
        ] == [7, 6, 3]
        review = Approval(
            batch_id=uuid4(),
            database=db_engine.url.database,
            operator_id=uid,
            approver_id=second,
            action="minimize",
            as_of=now,
            policy_revision=plan["policy_revision"],
            event_codes=["user.updated"],
            held_event_ids=[boundary],
            suspended=False,
        )
        preview = batch(db, review)
        assert preview["selected"] == 1 and "marker" not in str(preview)
        rev = preview["preview_revision"]
        assert db.get(AuditEvent, old).before_data["email"] == "marker"
        with pytest.raises(ValueError):
            batch(db, review.model_copy(update={"suspended": True}), rev)
        result = batch(db, review, rev)
        db.rollback()
        assert db.get(AuditEvent, old).before_data["email"] == "marker"
        assert not check_receipts(db, [result["receipt_digest"]])
        import json

        register = tmp_path / "receipts.json"
        for value in ("invalid", "[]", json.dumps([result["receipt_digest"]])):
            register.write_text(value)
            with pytest.raises(ValueError):
                verify_register(db, register)
        batch(db, review, rev)
        db.commit()
        db.expire_all()
        assert db.get(AuditEvent, old).before_data == {"is_active": True}
        assert inventory(db)["needs_minimization"]["user.updated"] == 1
        assert check_receipts(db, [result["receipt_digest"]])
        verify_register(db, register)
        assert batch(db, review, rev)["status"] == "already_applied"
        removal = review.model_copy(
            update=dict(
                action="expire",
                batch_id=uuid4(),
                held_event_ids=[],
                event_codes=["user.updated", "sample", "registry.account_repaired"],
            )
        )
        revision = batch(db, removal)["preview_revision"]
        if backend == "postgres":
            from sqlalchemy import text
            from sqlalchemy.exc import OperationalError

            with Session(db_engine) as concurrent:
                concurrent.execute(text("SET LOCAL lock_timeout='250ms'"))
                with pytest.raises(OperationalError) as caught:
                    concurrent.execute(
                        text(
                            "UPDATE data_policies SET retention_days=91 "
                            "WHERE dataset='core.audit'"
                        )
                    )
                assert caught.value.orig.sqlstate == "55P03"
                concurrent.rollback()
        policy.retention_days = 91
        db.add(policy)
        db.flush()
        with pytest.raises(ValueError, match="stale_revision"):
            batch(db, removal, revision)
        db.rollback()
        assert batch(db, removal, revision)["deleted"] == 1
        db.commit()
        assert db.get(AuditEvent, old) is None
        assert db.get(AuditEvent, boundary).before_data["email"] == "marker"
        assert (
            len(
                db.exec(
                    select(AuditEvent).where(AuditEvent.entity_type == "lesson_changes")
                ).all()
            )
            == 6
        )
