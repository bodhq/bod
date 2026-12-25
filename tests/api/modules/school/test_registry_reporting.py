import base64
import json
from uuid import UUID, uuid4

import pytest
from bod_core.audit.models import AuditEvent
from bod_core.operations.models import CommandRecord
from bod_school.registry.models import (
    RegistryCollectionSnapshot,
    RegistryReportingRecord,
)
from sqlalchemy import select
from sqlmodel import Session

from tests.api.factories.reporting import (
    PROFILE,
    attributes,
    command,
    confirm,
    export,
    preview,
    record,
    record_command,
    snapshot,
)
from tests.api.support.http import post


def test_complete_local_workflow_is_recoverable_encrypted_and_immutable(
    registry, engine
):
    row = record(registry)
    assert row["attributes"] is None
    assert registry["student"]["linked_user_id"] is None
    confirm(registry)
    clerk = registry["clerk"]
    intent = command(expected_source_revision=preview(registry)["source_revision"])
    saved = snapshot(registry, intent)
    assert saved["export_available"] is True, saved
    assert snapshot(registry, intent) == saved
    assert saved["official_schema_checked"] is False
    assert saved["reported_external_outcome"] is None
    response = export(registry, saved)
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["x-content-sha256"] == saved["export_sha256"]
    assert b"0901010000" in response.content
    assert b"<PLAT_KON />" in response.content
    preflight = clerk.post(
        "/api/v1/registry/collections/"
        + registry["collection"]["id"]
        + "/test-preflight",
        json={"content_base64": base64.b64encode(response.content).decode()},
    )
    assert preflight.status_code == 200, preflight.text
    assert preflight.json()["sha256"] == saved["export_sha256"]
    assert preflight.json()["local_valid"] is True
    assert preflight.json()["official_schema_checked"] is False
    students = clerk.get("/api/v1/registry/students").json()
    assert students[0]["registration_complete"] is True
    assert students[0]["registration_scope"] == "ss_026_local_fields"
    assert students[0]["externally_validated"] is False
    codes = clerk.get(
        "/api/v1/registry/code-lists", params={"code_list": "RARO"}
    ).json()
    assert codes[0]["verified_official"] is True
    assert codes[0]["used_for_export"] is True
    collected = clerk.get(
        "/api/v1/registry/collections",
        params={"institution_id": registry["institution"]["id"]},
    ).json()[0]
    assert collected["snapshot_id"] == saved["id"]
    assert collected["status"] == "validated"
    assert collected["sent_to_portal"] is False
    evidence = clerk.get(
        "/api/v1/registry/collections/"
        + registry["collection"]["id"]
        + "/snapshots/"
        + saved["id"],
        params={"include_evidence": True},
    ).json()["evidence"]
    assert evidence["records"][0]["record_id"] == row["id"]
    assert len(evidence["code_lists"]) == 24
    with Session(engine) as db:
        stored = db.get(RegistryReportingRecord, UUID(row["id"]))
        frozen = db.get(RegistryCollectionSnapshot, UUID(saved["id"]))
        assert "0901010000" not in stored.encrypted_attributes
        assert "0901010000" not in frozen.encrypted_payload
        assert "0901010000" not in frozen.encrypted_export
        commands = [
            item.model_dump(mode="json")
            for item in db.scalars(select(CommandRecord)).all()
        ]
        audits = [
            item.model_dump(mode="json")
            for item in db.scalars(select(AuditEvent)).all()
        ]
        assert "0901010000" not in json.dumps(commands)
        assert "0901010000" not in json.dumps(audits)
        frozen.filename = "changed.xml"
        with pytest.raises(Exception, match="Podklady výkazu"):
            db.flush()
        db.rollback()


def test_missing_fields_have_person_paths_and_invalid_snapshot_has_no_export(registry):
    intent = record_command(registry)
    intent["attributes"] = attributes(OBOR="invalid", STPR=None)
    saved_record = post(registry["clerk"], PROFILE + "/records", intent)
    plan = preview(registry)
    assert plan["export_available"] is False
    assert {item["field"] for item in plan["issues"]} >= {
        "OBOR",
        "STPR",
        "school",
        "expert",
    }
    issue = next(
        item for item in plan["issues"] if item["code"] == "registry_code_invalid"
    )
    assert issue["person_id"] == registry["student"]["person_id"]
    assert issue["record_id"] == saved_record["id"]
    assert issue["path"] == ["records", saved_record["id"], "attributes", "OBOR"]
    saved = snapshot(registry)
    assert saved["export_available"] is False
    denied = export(registry, saved)
    assert denied.status_code == 422, denied.text
    assert denied.json()["error"]["reason"] == "registry_export_unavailable"
    assert (
        registry["clerk"]
        .get("/api/v1/registry/students")
        .json()[0]["registration_complete"]
        is False
    )


def test_correction_stale_preview_and_retry_do_not_rewrite_old_export(registry):
    original_request = record_command(registry)
    original = post(registry["clerk"], PROFILE + "/records", original_request)
    assert post(registry["clerk"], PROFILE + "/records", original_request) == original
    conflict = registry["clerk"].post(
        "/api/v1/" + PROFILE + "/records",
        json=original_request | {"attributes": attributes(TRIDA="2.A")},
    )
    assert conflict.status_code == 409
    confirm(registry)
    old = snapshot(registry)
    old_bytes = export(registry, old).content
    plan = preview(registry)
    correction = record_command(registry)
    correction.update(
        previous_id=original["id"],
        expected_previous_revision=original["revision"],
        correction_reason="Oprava třídy",
        attributes=attributes(TRIDA="1.B"),
    )
    changed = post(registry["clerk"], PROFILE + "/records", correction)
    assert changed["version"] == 2
    stale = registry["clerk"].post(
        "/api/v1/registry/collections/" + registry["collection"]["id"] + "/snapshots",
        json=command(expected_source_revision=plan["source_revision"]),
    )
    assert stale.status_code == 409
    assert stale.json()["error"]["reason"] == "registry_snapshot_stale"
    current = snapshot(registry)
    assert current["number"] == 2
    assert current["export_sha256"] != old["export_sha256"]
    assert export(registry, old).content == old_bytes
    rows = (
        registry["clerk"]
        .get(
            "/api/v1/" + PROFILE + "/records",
            params={"institution_id": registry["institution"]["id"], "limit": 1},
        )
        .json()
    )
    assert rows[0]["id"] == changed["id"]
    history = (
        registry["clerk"]
        .get(
            "/api/v1/" + PROFILE + "/records",
            params={
                "institution_id": registry["institution"]["id"],
                "latest_only": False,
                "offset": 1,
                "limit": 1,
            },
        )
        .json()
    )
    assert len(history) == 1
    repeat_correction = registry["clerk"].post(
        "/api/v1/" + PROFILE + "/records",
        json=correction | {"command_id": str(uuid4())},
    )
    assert repeat_correction.status_code == 422


def test_legacy_preparation_and_plain_xml_preflight_remain_supported(registry):
    legacy = post(
        registry["clerk"],
        "registry/collections",
        command(
            institution_id=registry["institution"]["id"],
            collection_code="legacy",
            reference_date="2026-09-30",
        ),
    )
    path = "/api/v1/registry/collections/" + legacy["id"] + "/test-preflight"
    result = registry["clerk"].post(path, json={"xml": "<legacy/>"})
    assert result.status_code == 200
    assert result.json()["well_formed"] is True
    assert result.json()["profile_fields_checked"] is False
    assert result.json()["official_schema_checked"] is False
    assert (
        registry["clerk"].post(path, json={"content_base64": "!!!"}).status_code == 422
    )
    assert (
        registry["clerk"]
        .post(path, json={"xml": "<x/>", "content_base64": "eA=="})
        .status_code
        == 422
    )
