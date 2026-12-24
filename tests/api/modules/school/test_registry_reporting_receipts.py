from datetime import UTC, datetime, timedelta

from tests.api.factories.reporting import (
    PROFILE,
    command,
    confirm,
    preview,
    record,
    record_command,
    snapshot,
)
from tests.api.support.http import post


def test_manual_external_evidence_is_tied_to_exact_file_and_stays_manual(registry):
    record(registry)
    confirm(registry)
    intent = command(expected_source_revision=preview(registry)["source_revision"])
    saved = snapshot(registry, intent)
    path = "registry/collections/" + registry["collection"]["id"]
    body = command(
        file_sha256="0" * 64,
        collection_revision=registry["collection"]["revision"],
        reported_outcome="passed",
        evidence_reference="synthetic-manual-evidence",
        tested_at=(datetime.now(UTC) - timedelta(seconds=1)).isoformat(),
    )
    denied = registry["clerk"].post(
        "/api/v1/" + path + "/external-test-results", json=body
    )
    assert denied.status_code == 422, denied.text
    result = post(
        registry["clerk"],
        path + "/external-test-results",
        body | {"file_sha256": saved["export_sha256"]},
    )
    assert result["system_verified"] is False
    read = registry["clerk"].get("/api/v1/" + path + "/snapshots/" + saved["id"]).json()
    assert read["reported_external_outcome"] == "passed"
    assert read["reported_external_evidence_id"] == result["id"]
    assert read["external_validation_performed"] is False
    assert read["system_verified_external_outcome"] is False
    assert read["sent_to_portal"] is False

    assert snapshot(registry, intent) == saved


def test_guidance_and_reported_receipt(registry):
    confirm(registry)
    row = record(registry)
    clerk = registry["clerk"]
    result = clerk.get("/api/v1/" + PROFILE + "/records/" + row["id"] + "/guidance")
    assert result.status_code == 200, result.text
    fields = {entry["name"]: entry for entry in result.json()}
    assert fields["OBOR"]["suggested_value"] == "7941K401"
    assert fields["IZO"]["source"] == "registry_institutions"
    assert fields["RODC"]["suggested_value"] is None
    saved = snapshot(registry)
    path = (
        "/api/v1/registry/collections/"
        + registry["collection"]["id"]
        + "/snapshots/"
        + saved["id"]
    )
    payload = command(
        file_sha256=saved["export_sha256"],
        reported_outcome="accepted",
        evidence_reference="synthetic-receipt",
    )
    result = clerk.post(path + "/receipts", json=payload)
    assert result.status_code == 201, result.text
    assert clerk.post(path + "/receipts", json=payload).json() == result.json()
    assert clerk.get(path + "/receipts").json() == [result.json()]
    detail = clerk.get(path).json()
    assert detail["reported_ministry_outcome"] == "accepted"
    assert not detail["system_verified_external_outcome"]
    correction = payload | command(
        corrects_id=result.json()["id"],
        correction_reason="oprava",
        reported_outcome="rejected",
    )
    assert clerk.post(path + "/receipts", json=correction).status_code == 201
    assert (
        clerk.post(path + "/receipts", json=correction | command()).status_code == 409
    )
    assert len(clerk.get(path + "/receipts").json()) == 2


def test_new_record_guidance(registry):
    data = record_command(registry)
    del data["source_reference"], data["command_id"]
    path = "/api/v1/" + PROFILE + "/records/guidance-preview"
    assert registry["expert"].post(path, json=data).status_code == 403
    response = registry["clerk"].post(path, json=data)
    assert response.status_code == 200, response.text
    fields = {item["name"]: item for item in response.json()}
    assert fields["IZO"]["read_only"]
    assert fields["OBOR"]["label_key"] == "registry.fields.OBOR"
    assert record(registry)["id"]
