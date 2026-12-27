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
    other = post(
        registry["clerk"],
        "registry/collections",
        command(
            institution_id=registry["institution"]["id"],
            collection_code="M8",
            reference_date="2026-09-30",
            profile_id=registry["profile"]["id"],
            school_part="02",
            code_list_version_ids=[row["id"] for row in registry["codes"]],
        ),
    )
    swapped = registry["clerk"].post(
        "/api/v1/registry/collections/" + other["id"] + "/external-test-results",
        json=body
        | command(
            file_sha256=saved["export_sha256"], collection_revision=other["revision"]
        ),
    )
    assert swapped.status_code == 422
    assert swapped.json()["error"]["reason"] == "registry_external_test_export_mismatch"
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


def test_study_changes_only_supply_the_declared_code(registry):
    data = record_command(registry, effective_from="2026-09-10")
    del data["source_reference"], data["command_id"]
    path = "/api/v1/" + PROFILE + "/records/guidance-preview"
    clerk = registry["clerk"]

    def change(kind, previous=None, **codes):
        if previous:
            codes.update(
                corrects_event_id=previous["id"],
                expected_corrected_revision=previous["revision"],
                correction_reason="Test",
            )
        return post(
            clerk,
            "registry/study-events",
            command(
                student_id=data["student_id"],
                institution_id=data["institution_id"],
                effective_on=data["effective_from"],
                event_type=kind,
                **codes,
            ),
        )

    def verify(field, form):
        response = clerk.post(path, json=data)
        assert response.status_code == 200
        fields = {row["name"]: row for row in response.json()}
        for name, expected in [("OBOR", field), ("FST", form)]:
            assert fields[name]["suggested_value"] == expected
            assert ("registry_study_attribute_mismatch" in fields[name]["issues"]) == (
                expected != data["attributes"][name]
            )
        return fields

    field = change("field_changed", form_code="20")
    verify("7941K401", "10")
    form = change("form_changed", field_code="12345678")
    verify("7941K401", "10")
    first = change("field_changed", field, field_code="7941K81", form_code="30")
    verify("7941K81", "10")
    second = change("form_changed", form, form_code="20", field_code="12345678")
    fields = verify("7941K81", "20")
    assert fields["OBOR"]["source_id"] == first["id"]
    assert fields["FST"]["source_id"] == second["id"]


def test_identical_xml_requires_exact_snapshot_revision(registry, monkeypatch, engine):
    from bod_core.audit.models import AuditEvent
    from bod_core.operations.models import CommandRecord
    from bod_school.registry.routes import collection_snapshots
    from sqlalchemy import select
    from sqlmodel import Session

    clerk = registry["clerk"]
    record(registry)
    confirm(registry)
    moment = datetime.now(UTC)
    monkeypatch.setattr(collection_snapshots, "utcnow", lambda: moment)
    first, second = snapshot(registry), snapshot(registry)
    assert first["export_sha256"] == second["export_sha256"]
    assert first["revision"] != second["revision"]
    url = "/api/v1/registry/collections/" + registry["collection"]["id"]
    endpoint = url + "/external-test-results"
    body = command(
        file_sha256=first["export_sha256"],
        collection_revision=registry["collection"]["revision"],
        reported_outcome="passed",
        evidence_reference="test-evidence",
        tested_at=moment.isoformat(),
    )
    missing = clerk.post(endpoint, json=body)
    assert missing.status_code == 422
    assert (
        missing.json()["error"]["reason"] == "registry_external_test_snapshot_required"
    )
    wrong = clerk.post(endpoint, json=body | dict(snapshot_revision="0" * 64))
    assert (
        wrong.status_code == 409 and wrong.json()["error"]["reason"] == "stale_revision"
    )
    assert clerk.get(endpoint).json() == []
    payload = body | dict(snapshot_revision=first["revision"])
    saved = clerk.post(endpoint, json=payload)
    assert saved.status_code == 201, saved.text
    result = saved.json()
    assert result["snapshot_revision"] == first["revision"]
    assert result["collection_revision"] == body["collection_revision"]
    assert clerk.post(endpoint, json=payload).json() == result
    assert len(clerk.get(endpoint).json()) == 1
    for snapshot_data, expected in [(first, result["id"]), (second, None)]:
        read = clerk.get(url + "/snapshots/" + snapshot_data["id"]).json()
        assert read["reported_external_evidence_id"] == expected
        assert not read["system_verified_external_outcome"]
    with Session(engine) as db:
        for response in db.scalars(select(CommandRecord.response)):
            assert body["evidence_reference"] not in str(response)
        for event in db.scalars(select(AuditEvent)):
            assert body["evidence_reference"] not in str(
                (event.before_data, event.after_data)
            )


def test_m8_check_is_scoped_to_single_snapshot_and_collection(registry):
    record(registry)
    confirm(registry)
    saved = snapshot(registry)
    clerk = registry["clerk"]
    base = "/api/v1/registry/collections/"
    collection = registry["collection"]
    body = dict(
        collection_revision=collection["revision"],
        snapshot_revision=saved["revision"],
        files={"SS.026": saved["export_sha256"]},
    )
    suffix = "/snapshots/" + saved["id"] + "/test-check"
    url = base + collection["id"] + suffix
    assert clerk.post(url, json=body).status_code == 200
    assert clerk.post(url, json=body | {"files": {}}).status_code == 422
    wrong = body["files"] | {"SSa.026": saved["export_sha256"]}
    assert clerk.post(url, json=body | {"files": wrong}).status_code == 422
    other = post(
        clerk,
        "registry/collections",
        command(
            institution_id=registry["institution"]["id"],
            collection_code="M8",
            reference_date="2026-09-30",
            profile_id=registry["profile"]["id"],
            school_part="02",
            code_list_version_ids=[row["id"] for row in registry["codes"]],
        ),
    )
    assert (
        clerk.post(
            base + other["id"] + suffix,
            json=body | {"collection_revision": other["revision"]},
        ).status_code
        == 404
    )
