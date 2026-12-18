from datetime import date, timedelta
from uuid import uuid4

import pytest
from bod_core.config import settings
from cryptography.fernet import Fernet
from pydantic import SecretStr
from sqlalchemy import text

from tests.api.factories.registry import register
from tests.api.factories.reporting import (
    PROFILE,
    attributes,
    confirm,
    export,
    record,
    snapshot,
)

pytestmark = pytest.mark.postgres
BASE = "/api/v1/school/"
SELF = {"profile.self.read", "profile.self.update"}
VALUE = "0101011234"
VERIFIED = dict(data=dict(kind="assigned", value=VALUE), source="official_document")


def send(client, path, method="post", **body):
    result = getattr(client, method)(
        BASE + path, json={"command_id": str(uuid4()), **body}
    )
    assert result.is_success, result.text
    return result.json()


def age(api, child, days):
    route = f"student-access-contexts/{child.actor_id}"
    state = api.get(BASE + route).json()
    send(
        api,
        route,
        "put",
        expected_revision=state["revision"],
        adulthood_on=str(date.today() + timedelta(days=days))
        if days is not None
        else None,
        source="school",
    )


@pytest.fixture
def family(api, clients, monkeypatch):
    monkeypatch.setattr(
        settings, "credential_encryption_key", SecretStr(Fernet.generate_key().decode())
    )
    child = clients("student", SELF)
    sid = register(api, child)["id"]
    age(api, child, 10)
    return child, sid


def guardian(api, parent, child):
    ids = dict(parent_id=str(parent.actor_id), student_id=str(child.actor_id))
    assert api.post(BASE + "parent-students", json=ids).is_success
    path = "parent-access-grants"
    rev = api.get(BASE + path + f"/context/{parent.actor_id}/{child.actor_id}").json()[
        "revision"
    ]
    grant = send(
        api,
        path,
        **ids,
        expected_revision=rev,
        relationship="legal_guardian",
        access_from="2025-01-01",
        source="school",
    )
    assert parent.get(BASE + "my-records").json() == []
    send(
        api,
        "identity-authorities/" + grant["id"],
        field="national_id",
        valid_until="2099-01-01",
        can_propose=True,
        evidence="legal_guardianship",
    )
    return grant


def request(client, sid, **data):
    route = "my-records/" + sid
    state = client.get(BASE + route).json()[0]
    return send(
        client,
        route + "/correction-requests",
        field=state["field"],
        expected_revision=state["revision"],
        **data,
    )


def decision(item):
    return dict(
        command_id=str(uuid4()),
        action="approve",
        reason="verified",
        verified=VERIFIED,
        expected_revision=item["revision"],
    )


def test_family(api, clients, family, engine):
    child, sid = family
    parent = clients("parent", SELF)
    other = clients("parent", SELF)
    sibling = clients("student", SELF)
    sibling_id = register(api, sibling)["id"]
    age(api, sibling, 10)
    route = "my-records/" + sid
    assert other.get(BASE + route).status_code == 403
    guardian(api, parent, child)
    grant = guardian(api, other, child)
    assert parent.get(BASE + "my-records/" + sibling_id).status_code == 403
    assert len(parent.get(BASE + route).json()) == 1
    assert not child.get(BASE + route).json()[0]["can_propose"]
    request(child, sid)
    pending = request(parent, sid, proposal=VERIFIED["data"])
    assert other.get(BASE + route + "/correction-requests").json() == []
    second = request(other, sid)
    send(
        api,
        "parent-access-grants/" + grant["id"] + "/revoke",
        expected_revision=grant["revision"],
        reason="school",
    )
    assert other.get(BASE + route).status_code == 403
    assert (
        "identity_authority_changed"
        in api.post(
            BASE + "correction-requests/" + second["id"] + "/decision",
            json=decision(second),
        ).text
    )
    age(api, child, 0)
    assert parent.get(BASE + route).status_code == 403
    assert (
        "identity_authority_changed"
        in api.post(
            BASE + "correction-requests/" + pending["id"] + "/decision",
            json=decision(pending),
        ).text
    )
    age(api, child, None)
    assert child.get(BASE + route).status_code == 403


def test_private_decision(api, clients, family, engine):
    child, sid = family
    age(api, child, 0)
    item = request(child, sid, proposal=VERIFIED["data"])
    path = "correction-requests/" + item["id"] + "/decision"
    command = decision(item)
    assert child.post(BASE + path, json=command).status_code == 403
    assert send(api, path, **command) == send(api, path, **command)
    assert api.get(BASE + "correction-requests?status=submitted").json() == []
    state = child.get(BASE + "my-records/" + sid).json()[0]
    assert state["masked_value"] == "********34"
    assert child.patch(
        "/api/v1/users/me", json={"display_name": "Jiné jméno"}
    ).is_success
    assert child.get(BASE + "my-records/" + sid).json()[0] == state
    verify = "identity-records/" + sid + "/national_id"
    limited = clients(
        "verifier", {"school.identity.verify"}, password="Private-test-2099"
    )
    viewer = clients(
        "reviewer",
        {"school.identity.verify", "school.identity.reveal"},
        password="Private-test-2099",
    )
    url = BASE + verify + "/reveal"
    assert limited.post(url, json=dict(password="Private-test-2099")).status_code == 403
    assert viewer.post(url, json=dict(password="invalid")).status_code == 403
    assert (
        viewer.post(url, json=dict(password="Private-test-2099")).json()
        == VERIFIED["data"]
    )
    with engine.connect() as conn:
        for table in [
            "school_identity_fields",
            "school_identity_requests",
            "core_commands",
            "audit_events",
            "notification_events",
        ]:
            assert VALUE not in str(conn.execute(text("select * from " + table)).all())
        assert (
            conn.execute(
                text(
                    "select count(*) from audit_events "
                    "where event_code='school.identity_request_decided'"
                )
            ).scalar()
            == 1
        )
        assert (
            conn.execute(
                text(
                    "select count(*) from notification_events "
                    "where event_type='school.correction_updated'"
                )
            ).scalar()
            == 1
        )


def test_stale_and_supplement(api, family):
    child, sid = family
    age(api, child, -5)
    item = request(child, sid)
    path = "correction-requests/" + item["id"] + "/decision"
    ask = send(
        api,
        path,
        action="needs_information",
        reason="visit_school",
        expected_revision=item["revision"],
    )
    respond = "my-correction-requests/" + item["id"] + "/respond"
    updated = send(
        child,
        respond,
        action="supplement",
        proposal=VERIFIED["data"],
        expected_revision=ask["revision"],
    )
    send(
        api,
        "identity-records/" + sid + "/national_id",
        "put",
        expected_revision=item["record_revision"],
        verified=dict(data=dict(kind="unassigned"), source="school_verification"),
    )
    assert "stale_revision" in api.post(BASE + path, json=decision(updated)).text
    assert (
        send(child, respond, action="withdraw", expected_revision=updated["revision"])[
            "status"
        ]
        == "withdrawn"
    )


def test_report_conflict(api, registry, engine):
    path = "identity-records/" + registry["student"]["id"] + "/national_id"
    record(registry, attributes=attributes(RODC="010101X123"))
    record(registry, attributes=attributes(RODC="010101Y123"))
    state = api.get(BASE + path).json()
    assert state["reason"] == "report_conflict"
    body = dict(
        command_id=str(uuid4()), verified=VERIFIED, expected_revision=state["revision"]
    )
    assert "identity_report_conflict" in api.put(BASE + path, json=body).text
    body["verified"] = dict(
        VERIFIED, differences_checked=True, update_draft_ids=state["draft_ids"]
    )
    assert send(api, path, "put", **body)["masked_value"] == "********34"
    with engine.connect() as conn:
        assert (
            conn.execute(
                text("select count(*) from registry_reporting_records")
            ).scalar()
            == 4
        )


def test_snapshot_and_report_redaction(api, registry, engine):
    from bod_school.registry.report_profile import decrypt

    row = record(registry)
    confirm(registry)
    saved = snapshot(registry)
    original = export(registry, saved).content
    path = "identity-records/" + registry["student"]["id"] + "/national_id"
    state = api.get(BASE + path).json()
    assert state["draft_ids"] == []
    clerk = registry["clerk"]
    url = "/api/v1/" + PROFILE + "/records"
    listing = clerk.get(
        url, params=dict(institution_id=registry["institution"]["id"])
    ).json()
    assert listing[0]["attributes"]["RODC"] is None
    assert "0901010000" not in clerk.get(url + "/" + row["id"]).text
    record(
        registry,
        previous_id=row["id"],
        expected_previous_revision=row["revision"],
        correction_reason="school",
        attributes=listing[0]["attributes"] | {"TRIDA": "2.A"},
    )
    with engine.connect() as conn:
        encrypted = conn.execute(
            text(
                "select encrypted_attributes from registry_reporting_records "
                "where version=2"
            )
        ).scalar()
        assert decrypt(encrypted)["RODC"] == "0901010000"
    assert export(registry, saved).content == original


def test_expiry_and_rejection(api, family, engine):
    from bod_core.modules import run_hooks
    from sqlmodel import Session

    child, sid = family
    age(api, child, -2)
    item = request(child, sid, proposal=VERIFIED["data"])
    with engine.begin() as conn:
        conn.execute(
            text(
                "update school_identity_requests set expires_at=now()-interval '1 day'"
            )
        )
    with Session(engine) as db:
        run_hooks("maintenance.cleanup", db)
        db.commit()
    with engine.connect() as conn:
        assert (
            conn.execute(text("select status from school_identity_requests")).scalar()
            == "expired"
        )
    assert not api.get(BASE + "correction-requests?status=expired").json()[0][
        "has_proposal"
    ]
    with engine.connect() as conn:
        assert (
            conn.execute(
                text("select encrypted_proposal from school_identity_requests")
            ).scalar()
            is None
        )
    item = request(child, sid)
    assert (
        send(
            api,
            "correction-requests/" + item["id"] + "/decision",
            action="reject",
            reason="already_correct",
            expected_revision=item["revision"],
        )["status"]
        == "rejected"
    )


def test_competing_school_write(api, family, clients):
    from concurrent.futures import ThreadPoolExecutor

    child, sid = family
    age(api, child, -2)
    item = request(child, sid)
    other = clients("another_clerk", {"school.identity.verify"})
    with ThreadPoolExecutor(max_workers=2) as pool:
        approval = pool.submit(
            api.post,
            BASE + "correction-requests/" + item["id"] + "/decision",
            json=decision(item),
        )
        correction = pool.submit(
            other.put,
            BASE + "identity-records/" + sid + "/national_id",
            json=dict(
                command_id=str(uuid4()),
                expected_revision=item["record_revision"],
                verified=dict(
                    data=dict(kind="substitute", value="010101Y123"),
                    source="school_verification",
                ),
            ),
        )
    assert sorted([approval.result().status_code, correction.result().status_code]) == [
        200,
        409,
    ]


def test_mandate_is_field_and_action_specific(api, clients, family):
    child, sid = family
    parent = clients("parent", SELF)
    ids = dict(parent_id=str(parent.actor_id), student_id=str(child.actor_id))
    assert api.post(BASE + "parent-students", json=ids).is_success
    path = "parent-access-grants"
    rev = api.get(BASE + path + f"/context/{parent.actor_id}/{child.actor_id}").json()[
        "revision"
    ]
    grant = send(
        api,
        path,
        **ids,
        expected_revision=rev,
        relationship="authorized_contact",
        access_from="2025-01-01",
        source="school",
        adult_consent=True,
        can_request_excuse=True,
    )
    route = "my-records/" + sid
    assert parent.get(BASE + route).status_code == 403
    attestation = "identity-authorities/" + grant["id"]
    body = dict(command_id=str(uuid4()), field="legal_name", valid_until="2099-01-01")
    assert (
        "identity_authority_invalid"
        in api.post(
            BASE + attestation, json=dict(body, evidence="legal_guardianship")
        ).text
    )
    send(api, attestation, **body, evidence="special_mandate")
    fields = parent.get(BASE + route).json()
    assert [f["field"] for f in fields] == ["legal_name"]
    assert fields[0]["can_check"] and not fields[0]["can_propose"]
    assert "verified_by" not in fields[0]
    intent = dict(
        command_id=str(uuid4()),
        field="legal_name",
        expected_revision=fields[0]["revision"],
    )
    assert (
        parent.post(
            BASE + route + "/correction-requests",
            json=dict(intent, proposal=dict(kind="legal_name", value="Test")),
        ).status_code
        == 403
    )
    item = send(parent, route + "/correction-requests", **intent)
    assert send(parent, route + "/correction-requests", **intent) == item
    assert len(parent.get(BASE + route + "/correction-requests").json()) == 1
    age(api, child, -2)
    assert parent.get(BASE + route).status_code == 403


def test_secure_transport_and_canonical_name(api, family, monkeypatch):
    child, sid = family
    age(api, child, -5)
    path = "identity-records/" + sid + "/legal_name"
    state = api.get(BASE + path).json()
    send(
        api,
        path,
        "put",
        expected_revision=state["revision"],
        verified=dict(
            data=dict(kind="legal_name", value="Dana Nová"), source="official_register"
        ),
    )
    assert child.patch(
        "/api/v1/users/me", json=dict(display_name="Nové jméno")
    ).is_success
    assert (
        child.get(BASE + "my-records/" + sid).json()[1]["masked_value"] == "D*** N***"
    )
    monkeypatch.setattr(settings, "cookie_secure", True)
    assert child.get(BASE + "my-records").status_code == 403


def test_school_upgrade(engine):
    from bod_core.migrations import migrate
    from server.compat.migrations import upgrade_legacy

    migrate(engine, legacy_upgrade=upgrade_legacy)
    migrate(engine)
    with engine.connect() as conn:
        assert (
            conn.execute(
                text("select revision from bod_modules where module='school'")
            ).scalar()
            >= 33
        )
