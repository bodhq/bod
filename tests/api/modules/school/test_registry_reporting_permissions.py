from uuid import uuid4

from bod_core.config import settings
from bod_school.registry.models import (
    RegistryReportingRecord,
)
from sqlalchemy import select
from sqlmodel import Session

from tests.api.factories.reporting import (
    PROFILE,
    command,
    confirm,
    preview,
    record,
    record_command,
)


def test_expert_permission_and_primary_only_scope_are_required(registry, clients):
    record(registry)
    expert = confirm(registry, applicable=False)
    assert expert["system_verified_expertise"] is False
    assert "registry_supplement_scope_mismatch" in {
        item["code"] for item in preview(registry)["issues"]
    }
    body = command(
        institution_id=registry["institution"]["id"],
        role="expert",
        expected_profile_revision=registry["profile"]["revision"],
        evidence_reference="claim",
    )
    assert (
        registry["clerk"]
        .post("/api/v1/" + PROFILE + "/confirmations", json=body)
        .status_code
        == 403
    )
    assert registry["expert"].get("/api/v1/registry/students").status_code == 403
    confirmations = (
        registry["expert"]
        .get(
            "/api/v1/" + PROFILE + "/confirmations",
            params={"institution_id": registry["institution"]["id"], "limit": 1},
        )
        .json()
    )
    assert len(confirmations) == 1
    for role in ("student", "teacher", "parent"):
        other = clients(role, {"timetable.read"})
        assert other.get("/api/v1/registry/report-profiles").status_code == 403
        assert (
            other.get("/api/v1/" + PROFILE + "/records/" + str(uuid4())).status_code
            == 403
        )


def test_revoked_access_and_missing_encryption_key_do_not_write(
    registry, engine, monkeypatch
):
    request = record_command(registry)
    monkeypatch.setattr(settings, "credential_encryption_key", None)
    denied = registry["clerk"].post("/api/v1/" + PROFILE + "/records", json=request)
    assert denied.status_code == 503
    with Session(engine) as db:
        assert db.scalars(select(RegistryReportingRecord)).all() == []
        from bod_core.access.models import RolePermission
        from sqlalchemy import delete

        db.execute(
            delete(RolePermission).where(RolePermission.role_code == "registry_clerk")
        )
        db.commit()
    assert registry["clerk"].get("/api/v1/registry/students").status_code == 403
    assert (
        registry["clerk"]
        .post("/api/v1/" + PROFILE + "/records", json=request)
        .status_code
        == 403
    )


def test_expert_assignment_scope(registry):
    expert = registry["expert"]
    school = registry["institution"]
    path = "/api/v1/registry/report-profiles/institutions"
    assert expert.get(path).json() == [{k: school[k] for k in ("id", "name", "izo")}]
    assert expert.get("/api/v1/registry/students").status_code == 403
    url = "/api/v1/" + PROFILE + "/confirmations"
    data = command(
        institution_id=school["id"],
        role="expert",
        expected_profile_revision="0" * 64,
        evidence_reference="ref",
    )
    assert expert.post(url, json=data).status_code == 409
    data.update(expected_profile_revision=registry["profile"]["revision"])
    assert expert.post(url, json=data).status_code == 201
    revoke = command(user_id=str(expert.actor_id), active=False, expected_version=1)
    target = path + "/" + school["id"] + "/experts"
    assert expert.post(target, json=revoke).status_code == 403
    assert registry["clerk"].post(target, json=revoke).status_code == 200
    assert expert.get(path).json() == []
    assert expert.get(url, params={"institution_id": school["id"]}).status_code == 403
    assert expert.post(url, json=data).status_code == 403


def test_school_records_each_supplement_and_preserves_its_evidence(registry, engine):
    from bod_core.audit.models import AuditEvent
    from bod_core.operations.models import CommandRecord

    from tests.api.factories.reporting import snapshot

    record(registry)
    path = "/api/v1/" + PROFILE + "/confirmations"
    clerk = registry["clerk"]
    common = dict(
        institution_id=registry["institution"]["id"],
        expected_profile_revision=registry["profile"]["revision"],
        evidence_reference="test-reference",
    )
    decision = {
        key: dict(required=False, reason="private-justification-" + key)
        for key in ["ssa_026", "po_026"]
    }
    legacy = command(**common, role="school", primary_file_only_applicable=True)
    for applicable in (True, False):
        missing = clerk.post(
            path, json=legacy | {"primary_file_only_applicable": applicable}
        )
        assert missing.status_code == 422
        assert (
            missing.json()["error"]["reason"] == "registry_supplementary_scope_required"
        )
    confirm(registry)
    incomplete = dict(ssa_026=decision["ssa_026"])
    for invalid in [
        incomplete,
        decision | {"po_026": dict(required=False, reason=" ")},
    ]:
        assert (
            clerk.post(
                path, json=legacy | dict(supplementary_files=invalid)
            ).status_code
            == 422
        )
    expert = registry["expert"].post(
        path, json=command(**common, role="expert", supplementary_files=decision)
    )
    assert expert.status_code == 422
    for key in decision:
        needed = decision | {
            key: dict(required=True, reason="private-justification-" + key)
        }
        assert (
            clerk.post(path, json=legacy | dict(supplementary_files=needed)).status_code
            == 422
        )
        result = clerk.post(
            path,
            json=command(
                **common,
                role="school",
                primary_file_only_applicable=False,
                supplementary_files=needed,
            ),
        )
        if key == "po_026":
            assert result.status_code == 422
            assert (
                result.json()["error"]["reason"] == "registry_supplement_link_missing"
            )
            continue
        assert result.status_code == 201, result.text
        assert result.json()["supplementary_files"] == needed
        blocked = preview(registry)
        assert not blocked["export_available"]
        assert "registry_supplement_scope_mismatch" in {
            i["code"] for i in blocked["issues"]
        }
        assert clerk.post(path, json=legacy).status_code == 422
    request = legacy | dict(supplementary_files=decision)
    recorded = clerk.post(path, json=request)
    assert recorded.status_code == 201, recorded.text
    assert clerk.post(path, json=request).json() == recorded.json()
    assert recorded.json()["confirmed_by"] == str(clerk.actor_id)
    assert recorded.json()["supplementary_files"] == decision
    assert preview(registry)["export_available"]
    saved = snapshot(registry)
    url = (
        "/api/v1/registry/collections/"
        + registry["collection"]["id"]
        + "/snapshots/"
        + saved["id"]
    )
    school = clerk.get(url, params={"include_evidence": True}).json()["evidence"][
        "confirmations"
    ]["school"]
    assert school["supplementary_files"] == decision
    assert school["confirmed_by"] == str(clerk.actor_id)
    with Session(engine) as db:
        for response in db.scalars(select(CommandRecord.response)):
            assert "private-justification-" not in str(response)
        for event in db.scalars(select(AuditEvent)):
            assert "private-justification-" not in str(
                (event.before_data, event.after_data)
            )
