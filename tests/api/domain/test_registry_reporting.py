import base64
import json
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import UUID, uuid4

import pytest
from bod_core.audit.models import AuditEvent
from bod_core.config import settings
from bod_core.operations.models import CommandRecord
from bod_school.registry.models import (
    RegistryCollectionSnapshot,
    RegistryReportingRecord,
)
from bod_school.registry.report_profile import (
    FIELDS,
    code_bundle,
    definition,
    serialize_xml,
    validate_record,
)
from bod_school.registry.xml_validation import validate_xml
from cryptography.fernet import Fernet
from pydantic import SecretStr
from sqlalchemy import select, text
from sqlmodel import Session

from .test_er_workflows import post

FIXTURE = Path(__file__).parents[1] / "fixtures" / "registry_ss026"
PROFILE = "registry/report-profiles/cz_ss_026"


def command(**values):
    return {"command_id": str(uuid4()), **values}


def attributes(**changes):
    return json.loads((FIXTURE / "input.json").read_text())["attributes"] | changes


@pytest.fixture
def registry(clients, monkeypatch):
    monkeypatch.setattr(
        settings, "credential_encryption_key", SecretStr(Fernet.generate_key().decode())
    )
    clerk = clients("registry_clerk", {"registry.manage"})
    expert = clients("registry_expert", {"registry.profile.approve"})
    organization = post(
        clerk,
        "registry/organizations",
        command(
            name="Testovací organizace",
            red_izo="987654321",
            founder="Testovací zřizovatel",
        ),
    )
    institution = post(
        clerk,
        "registry/institutions",
        command(
            organization_id=organization["id"],
            name="Testovací střední škola",
            izo="123456789",
            kind="ss",
            activity_codes=["M8"],
        ),
    )
    grant = clerk.post(
        "/api/v1/registry/report-profiles/institutions/"
        + institution["id"]
        + "/experts",
        json=command(user_id=str(expert.actor_id), active=True, expected_version=0),
    )
    assert grant.status_code == 200, grant.text
    student = post(
        clerk, "registry/students", command(first_name="Testovací", last_name="Žák")
    )
    post(
        clerk,
        "registry/study-events",
        command(
            student_id=student["id"],
            institution_id=institution["id"],
            event_type="started",
            effective_on="2026-09-01",
            field_code="7941K401",
            form_code="10",
            source_reference="synthetic-test",
        ),
    )
    profile = clerk.get("/api/v1/registry/report-profiles").json()[0]
    codes = post(
        clerk,
        PROFILE + "/code-lists/import",
        command(expected_bundle_revision=profile["code_bundle_revision"]),
    )
    collection = post(
        clerk,
        "registry/collections",
        command(
            institution_id=institution["id"],
            collection_code="M8",
            reference_date="2026-09-30",
            profile_id=profile["id"],
            school_part="01",
            contact_name="Testovací správce",
            contact_email="matrika@example.com",
            contact_phone="000000000",
            code_list_version_ids=[row["id"] for row in codes],
        ),
    )
    return {
        "clerk": clerk,
        "expert": expert,
        "student": student,
        "profile": profile,
        "institution": institution,
        "codes": codes,
        "collection": collection,
    }


def record(registry, **changes):
    return post(
        registry["clerk"], PROFILE + "/records", record_command(registry, **changes)
    )


def record_command(registry, **changes):
    return (
        command(
            student_id=registry["student"]["id"],
            institution_id=registry["institution"]["id"],
            school_part="01",
            effective_from="2026-09-01",
            attributes=attributes(),
            source_reference="synthetic-test",
        )
        | changes
    )


def confirm(registry, *, applicable=True):
    common = {
        "institution_id": registry["institution"]["id"],
        "expected_profile_revision": registry["profile"]["revision"],
        "evidence_reference": "synthetic-test-attestation",
    }
    post(
        registry["clerk"],
        PROFILE + "/confirmations",
        command(**common, role="school", primary_file_only_applicable=applicable),
    )
    return post(
        registry["expert"], PROFILE + "/confirmations", command(**common, role="expert")
    )


def preview(registry):
    response = registry["clerk"].post(
        "/api/v1/registry/collections/"
        + registry["collection"]["id"]
        + "/snapshot-preview"
    )
    assert response.status_code == 200, response.text
    return response.json()


def snapshot(registry, request=None):
    if request is None:
        request = command(expected_source_revision=preview(registry)["source_revision"])
    return post(
        registry["clerk"],
        "registry/collections/" + registry["collection"]["id"] + "/snapshots",
        request,
    )


def export(registry, saved):
    return registry["clerk"].get(
        "/api/v1/registry/collections/"
        + registry["collection"]["id"]
        + "/snapshots/"
        + saved["id"]
        + "/export"
    )


def test_official_format_fixture_and_numeric_excel_codes():
    fixture = json.loads((FIXTURE / "input.json").read_text())
    values = attributes(
        RDAT="2026-09-30",
        IZO="123456789",
        CAST="01",
        PLAT_ZAC="2026-09-01",
        PLAT_KON=None,
    )
    content = serialize_xml(
        fixture["header"],
        [{"attributes": values}],
        datetime(2026, 9, 30, 10, tzinfo=UTC),
    )
    assert content == (FIXTURE / "expected.xml").read_bytes()
    assert b"windows-1250" in content
    assert validate_record(values) == []
    result = validate_xml(content)
    assert result["local_valid"] is True, result
    assert result["official_schema_checked"] is False
    assert result["external_validation_performed"] is False
    assert len(FIELDS) == 50
    lists = code_bundle()["lists"]
    assert len(lists) == 24
    assert {row["code"] for row in lists["RARO"]["entries"]} == set("12345678")
    assert all(
        ".0" not in row["code"] for value in lists.values() for row in value["entries"]
    )
    assert (
        definition()["structure_sha256"]
        == "2c6a4bbd4d9c1311ac236138eabafaefdf4b34266fbc4ed34e6c282386f57660"
    )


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


def test_xml_rejects_dtd_bad_codes_and_foreign_district_is_supported():
    assert validate_xml(b'<!DOCTYPE x [<!ENTITY x "a">]><x/>')["well_formed"] is False
    assert validate_xml(b"<broken>")["well_formed"] is False
    assert (
        validate_xml(b'<?xml version="1.0" encoding="missing"?><x/>')["well_formed"]
        is False
    )
    values = attributes(
        RDAT="2026-09-30",
        IZO="123456789",
        CAST="01",
        PLAT_ZAC="2026-09-01",
        PLAT_KON=None,
        OBECB="999999",
        OKRESB="999703",
    )
    assert validate_record(values) == []
    values["ROCNIK"] = "2"
    assert validate_record(values) == []
    values["POHLAVI"] = "9"
    assert any(
        issue.code == "registry_code_invalid" for issue in validate_record(values)
    )


@pytest.mark.postgres
def test_owned_upgrade_is_reentrant_and_sql_evidence_is_immutable(registry, engine):
    from bod_core.migrations import migrate
    from server.compat.migrations import upgrade_legacy

    row = record(registry)
    confirm(registry)
    frozen = snapshot(registry)
    migrate(engine, legacy_upgrade=upgrade_legacy)
    migrate(engine, legacy_upgrade=upgrade_legacy)
    with engine.connect() as connection:
        for table, identity in (
            ("registry_reporting_records", row["id"]),
            ("registry_collection_snapshots", frozen["id"]),
        ):
            with pytest.raises(Exception, match="immutable"):
                connection.execute(
                    text(f"DELETE FROM {table} WHERE id=:id"), {"id": identity}
                )
            connection.rollback()
    assert export(registry, frozen).status_code == 200


@pytest.mark.postgres
def test_concurrent_snapshots_reject_stale_source(registry):
    record(registry)
    confirm(registry)
    intent = command(expected_source_revision=preview(registry)["source_revision"])
    path = "/api/v1/registry/collections/" + registry["collection"]["id"] + "/snapshots"
    requests = [intent, intent | {"command_id": str(uuid4())}]
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(
            pool.map(lambda body: registry["clerk"].post(path, json=body), requests)
        )
    assert sorted(response.status_code for response in responses) == [201, 409]
    success = next(
        response.json() for response in responses if response.status_code == 201
    )
    retry_body = requests[
        next(
            index
            for index, response in enumerate(responses)
            if response.status_code == 201
        )
    ]
    assert registry["clerk"].post(path, json=retry_body).json() == success


def test_history_window_continuity_and_frozen_source_names(registry):
    clerk = registry["clerk"]
    events = clerk.get(
        "/api/v1/registry/study-events",
        params={"student_id": registry["student"]["id"]},
    ).json()
    event = events[0]
    post(
        clerk,
        "registry/study-events",
        command(
            student_id=event["student_id"],
            institution_id=event["institution_id"],
            event_type="started",
            effective_on="2025-09-01",
            field_code="7941K401",
            form_code="10",
            corrects_event_id=event["id"],
            expected_corrected_revision=event["revision"],
            correction_reason="Oprava data ve zkušebním podkladu",
        ),
    )
    current = record(registry, attributes=attributes(ZAHDAT="2025-09-01", ROCNIK="2"))
    confirm(registry)
    assert "registry_record_history_incomplete" in {
        item["code"] for item in preview(registry)["issues"]
    }
    first = record(
        registry,
        effective_from="2025-09-01",
        effective_to="2026-08-31",
        attributes=attributes(ZAHDAT="2025-09-01"),
    )
    plan = preview(registry)
    assert plan["record_count"] == 2
    assert plan["export_available"] is True, plan
    saved = snapshot(registry)
    raw = export(registry, saved).content
    assert raw.count(b"<veta>") == 2
    assert b"<PLAT_ZAC>01.09.2025</PLAT_ZAC>" in raw
    assert b"<PLAT_KON>31.08.2026</PLAT_KON>" in raw
    corrected = record(
        registry,
        previous_id=first["id"],
        expected_previous_revision=first["revision"],
        correction_reason="Zkušební mezera v historii",
        effective_from="2025-09-01",
        effective_to="2026-08-30",
        attributes=attributes(ZAHDAT="2025-09-01"),
    )
    issue = next(
        item
        for item in preview(registry)["issues"]
        if item["code"] == "registry_record_sequence_gap_or_overlap"
    )
    assert issue["record_id"] == current["id"]
    assert issue["person_id"] == registry["student"]["person_id"]
    assert corrected["version"] == 2
    clerk.patch(
        "/api/v1/registry/students/" + registry["student"]["id"],
        json={
            "command_id": str(uuid4()),
            "expected_revision": registry["student"]["revision"],
            "first_name": "Opravené",
            "last_name": "Jméno",
            "reason": "Oprava jména",
        },
    )
    evidence = clerk.get(
        "/api/v1/registry/collections/"
        + registry["collection"]["id"]
        + "/snapshots/"
        + saved["id"],
        params={"include_evidence": True},
    ).json()["evidence"]
    assert all(row["student_name"] == "Testovací Žák" for row in evidence["records"])
    assert export(registry, saved).content == raw


def test_reference_date_coverage_excludes_future_and_other_school_parts(registry):
    record(registry)
    record(registry, school_part="02")
    record(registry, effective_from="2026-10-01")
    confirm(registry)
    plan = preview(registry)
    assert plan["record_count"] == 1
    assert plan["export_available"] is True
    ended = post(
        registry["clerk"],
        "registry/study-events",
        command(
            student_id=registry["student"]["id"],
            institution_id=registry["institution"]["id"],
            event_type="ended",
            effective_on="2026-09-20",
        ),
    )
    assert ended["event_type"] == "ended"
    assert "registry_study_state_mismatch" in {
        item["code"] for item in preview(registry)["issues"]
    }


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


@pytest.mark.postgres
def test_upgrade_preserves_legacy_collections_without_new_columns(registry, engine):
    from bod_school.migrations import ministry_receipts
    from bod_school.registry.migrations import registry_report_snapshots

    legacy = post(
        registry["clerk"],
        "registry/collections",
        command(
            institution_id=registry["institution"]["id"],
            collection_code="legacy",
            reference_date="2026-09-30",
        ),
    )
    with engine.begin() as connection:
        for name in (
            "registry_ministry_receipts",
            "registry_collection_snapshots",
            "registry_profile_confirmations",
            "registry_official_code_lists",
            "registry_reporting_records",
        ):
            connection.execute(text(f"DROP TABLE {name}"))
        for name in (
            "profile_id",
            "school_part",
            "contact_name",
            "contact_email",
            "contact_phone",
        ):
            connection.execute(
                text(f"ALTER TABLE registry_collection_preparations DROP COLUMN {name}")
            )
        registry_report_snapshots(connection)
        registry_report_snapshots(connection)
        ministry_receipts(connection)
        ministry_receipts(connection)
    rows = (
        registry["clerk"]
        .get(
            "/api/v1/registry/collections",
            params={"institution_id": registry["institution"]["id"]},
        )
        .json()
    )
    restored = next(row for row in rows if row["id"] == legacy["id"])
    assert restored["collection_code"] == "legacy"
    assert restored["revision"] == legacy["revision"]
    assert restored["export_available"] is False


def test_official_sequence_examples_allow_failed_exam_and_later_graduation():
    source = json.loads((FIXTURE / "official_sequences.json").read_text())
    assert (
        source["source_sha256"]
        == "a30461ef18ffff852e5b33521ced499f4e2a5ce66582fb3def1d36d184036e3a"
    )
    for example in source["examples"]:
        for row in example["records"]:
            incoming = row["attributes"]
            values = (
                attributes(
                    RDAT="2026-09-30",
                    IZO="123456789",
                    CAST="01",
                    DAT_NAROZ="2009aa"
                    if incoming["RODC"].startswith("09")
                    else "2008aa",
                    POHLAVI="2" if incoming["RODC"][2:4] == "52" else "1",
                    ZAHDAT="2024-09-01"
                    if example["name"] == "advancement_variant_2"
                    else "2022-09-01",
                    PLAT_KON=None,
                    TRIDA="4.A",
                )
                | incoming
            )
            findings = validate_record(values)
            assert findings == [], (example["name"], row["source_row"], findings)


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


@pytest.mark.postgres
def test_existing_institution_upgrade(registry, engine):
    from bod_school.migrations import registry_expert_assignments

    with engine.begin() as conn:
        conn.execute(text("DROP TABLE registry_expert_assignments"))
        registry_expert_assignments(conn)
        registry_expert_assignments(conn)
        assert (
            conn.scalar(text("select count(*) from registry_expert_assignments")) == 0
        )
        assert conn.scalar(text("select count(*) from registry_institutions")) > 0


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


@pytest.mark.postgres
def test_receipt_upgrade_and_two_files(registry, engine):
    from bod_school.migrations import receipt_corrections

    confirm(registry)
    original = record(registry)
    first = snapshot(registry)
    path = (
        "/api/v1/registry/collections/" + registry["collection"]["id"] + "/snapshots/"
    )
    payload = command(
        file_sha256=first["export_sha256"],
        reported_outcome="accepted",
        evidence_reference="ref",
    )
    clerk = registry["clerk"]
    receipt = clerk.post(path + first["id"] + "/receipts", json=payload)
    assert receipt.status_code == 201
    with engine.begin() as conn:
        conn.execute(
            text(
                "ALTER TABLE registry_ministry_receipts "
                "DROP COLUMN corrects_id,DROP COLUMN correction_reason"
            )
        )
        receipt_corrections(conn)
        receipt_corrections(conn)
    assert clerk.get(path + first["id"] + "/receipts").json() == [receipt.json()]
    record(
        registry,
        previous_id=original["id"],
        expected_previous_revision=original["revision"],
        correction_reason="Oprava třídy",
        attributes=attributes(TRIDA="4.B"),
    )
    second = snapshot(registry)
    assert second["export_sha256"] and second["export_sha256"] != first["export_sha256"]
    assert (
        clerk.post(
            path + second["id"] + "/receipts", json=payload | command()
        ).status_code
        == 422
    )
