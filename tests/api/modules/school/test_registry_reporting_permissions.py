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
    assert "registry_supplementary_files_unsupported" in {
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
