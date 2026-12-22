import pytest
from bod_core.audit.models import AuditEvent
from bod_school.registry import report_access
from sqlmodel import Session, select

from tests.api.factories.reporting import confirm, record, snapshot

ACCESS = "/api/v1/registry/report-profiles/access"
SCHOOLS = "/api/v1/registry/report-profiles/institutions"


@pytest.mark.parametrize("mode", list(report_access.ReportAccess))
def test_report_access_matches_collection_routes(clients, mode, monkeypatch):
    monkeypatch.setattr(report_access, "MODE", mode)
    manager = clients("report_manager", {"registry.manage"})
    reader = clients("report_reader", {"registry.report.read"})
    legacy = mode == report_access.ReportAccess.LEGACY
    keys = {"read", "write", "approve", "export", "history"}
    assert manager.get(ACCESS).json() == dict.fromkeys(keys, legacy)
    assert manager.get(SCHOOLS).status_code == (200 if legacy else 403)
    assert reader.get(ACCESS).json() == {key: key == "read" for key in keys}
    assert reader.get(SCHOOLS).status_code == 200
    assert reader.get(SCHOOLS, params={"assigned_only": True}).status_code == 403
    assert reader.get("/api/v1/registry/students").status_code == 403


def test_expert_uses_only_assigned_schools(registry, clients):
    user = clients(
        "report_reader_expert", {"registry.report.read", "registry.profile.approve"}
    )
    assert user.get(SCHOOLS).json()
    assert user.get(SCHOOLS, params={"assigned_only": True}).json() == []
    expert = registry["expert"]
    assert (
        expert.get(SCHOOLS, params={"assigned_only": True}).json()
        == expert.get(SCHOOLS).json()
    )


@pytest.mark.parametrize("permission", list(report_access.ReportPermission))
def test_split_permissions_are_independent(clients, monkeypatch, permission):
    monkeypatch.setattr(report_access, "MODE", report_access.ReportAccess.SPLIT)
    client = clients("limited_report_manager", {"registry.manage", permission.value})
    assert client.get(ACCESS).json() == {
        right.name.lower(): right == permission
        for right in report_access.ReportPermission
    }


def test_split_report_download_requires_export_and_audits_actor(
    registry, clients, monkeypatch, engine
):
    record(registry)
    confirm(registry)
    saved = snapshot(registry)
    monkeypatch.setattr(report_access, "MODE", report_access.ReportAccess.SPLIT)
    reader = clients("report_reader", {"registry.report.read"})
    auditor = clients(
        "report_auditor", {"registry.report.read", "registry.report.history"}
    )
    exporter = clients(
        "report_exporter",
        {"registry.report.read", "registry.report.history", "registry.report.export"},
    )
    base = "/api/v1/registry/collections"
    params = {"institution_id": registry["institution"]["id"]}
    collection = f"{base}/{registry['collection']['id']}"
    history = f"{collection}/snapshots"
    url = f"{history}/{saved['id']}/export"
    assert registry["clerk"].get(base, params=params).status_code == 403
    assert reader.get(base, params=params).status_code == 200
    assert reader.get(history).status_code == 403
    assert reader.post(f"{collection}/snapshot-preview").status_code == 403
    assert auditor.get(history).json()[0]["export_available"] is False
    for client in (registry["clerk"], reader, auditor):
        assert client.get(url).status_code == 403
    result = exporter.get(url)
    assert result.status_code == 200
    assert result.headers["x-content-sha256"] == saved["export_sha256"]
    with Session(engine) as session:
        event = session.exec(
            select(AuditEvent).where(
                AuditEvent.event_code == "registry.collection_export_downloaded",
                AuditEvent.entity_id == saved["id"],
            )
        ).one()
        assert str(event.actor_user_id) == str(exporter.actor_id)
        assert event.after_data == {
            "sha256": saved["export_sha256"],
            "filename": saved["filename"],
        }
