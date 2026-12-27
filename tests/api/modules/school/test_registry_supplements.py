import base64
import hashlib
from copy import deepcopy
from datetime import UTC, datetime
from uuid import uuid4

import pytest
from bod_core.audit.models import AuditEvent
from bod_core.operations.models import CommandRecord
from bod_school.registry import report_access
from bod_school.registry.supplements import PO, SSA
from defusedxml.ElementTree import fromstring
from sqlalchemy import select
from sqlmodel import Session

from tests.api.factories.reporting import (
    PROFILE,
    attributes,
    command,
    confirm,
    preview,
    record,
    snapshot,
)
from tests.api.support.http import post


def setup_supplements(registry, *, include_po=True):
    row = record(registry)
    confirm(registry)
    post(
        registry["clerk"],
        PROFILE + "/confirmations",
        command(
            institution_id=registry["institution"]["id"],
            expected_profile_revision=registry["profile"]["revision"],
            role="school",
            primary_file_only_applicable=False,
            supplementary_files={
                "ssa_026": {"required": True, "reason": "synthetic A"},
                "po_026": {"required": include_po, "reason": "synthetic B"},
            },
            evidence_reference="synthetic source",
        ),
    )
    base = "/api/v1/registry/collections/" + registry["collection"]["id"]
    data = {
        "ssa_026": [
            {
                "record_id": row["id"],
                "attributes": dict(
                    TYP_TR="100A1",
                    INDI="1",
                    NADANI="0",
                    SZ="0000000",
                    ZZ="0",
                    PSPO="3",
                    ID_ZNEV="01M0000",
                    PRODL_DV="0",
                    UPR_VYST="0",
                ),
            }
        ]
    }
    if include_po:
        data["po_026"] = [
            {
                "record_id": row["id"],
                "attributes": dict(
                    TT="B",
                    IZO_SPZ="000000321",
                    DAT_VYD="2026-08-12",
                    DAT_KPD="2027-08-31",
                    KOD_NFN="03B501A10",
                    FN="1",
                    DAT_ZAH="2026-09-01",
                    DAT_UKON="2027-06-30",
                    KOD_ZMEN="0",
                    PLAT_ZAC="2026-09-01",
                ),
            }
        ]
    return base, data


def plan(clerk, base, data):
    r = clerk.post(base + "/snapshot-preview", json={"supplements": data})
    assert r.status_code == 200, r.text
    return r.json()


@pytest.mark.postgres
@pytest.mark.parametrize("engine", ["fresh"], indirect=True)
def test_complete_supplement_bundle_postgres(registry, engine, clients, monkeypatch):
    check_bundle(registry, engine, clients, monkeypatch)


def test_complete_supplement_bundle(registry, engine, clients, monkeypatch):
    check_bundle(registry, engine, clients, monkeypatch)


def check_bundle(registry, engine, clients, monkeypatch):
    base, data = setup_supplements(registry)
    clerk = registry["clerk"]
    assert not preview(registry)["export_available"]
    result = plan(clerk, base, data)
    assert result["export_available"], result["issues"]
    intent = command(
        expected_source_revision=result["source_revision"], supplements=data
    )
    revised = deepcopy(intent)
    revised["supplements"]["po_026"][0]["attributes"]["FN"] = "0"
    assert clerk.post(base + "/snapshots", json=revised).status_code == 409
    saved = snapshot(registry, intent)
    assert snapshot(registry, intent) == saved
    assert len(saved["supplementary_exports"]) == 2
    url = base + "/snapshots/" + saved["id"]
    main = clerk.get(url + "/export").content
    created = fromstring(main).findtext("vytvoreno")
    assert b"ID_ZNEV" not in main
    identifiers = []
    contents = {}

    def check(version, xml):
        r = clerk.post(
            base + "/test-preflight",
            json={
                "content_base64": base64.b64encode(xml).decode(),
                "file_type": version,
            },
        )
        assert r.status_code == 200, r.text
        return r.json()

    for file in saved["supplementary_exports"]:
        version = file["version"]
        name = "S123456789_01" + ("a" if version == "SSa.026" else "b") + ".xml"
        response = clerk.get(url + "/export", params={"file_type": version})
        assert response.status_code == 200, response.text
        assert response.headers["cache-control"] == "no-store"
        assert (
            name == file["filename"] and name in response.headers["content-disposition"]
        )
        xml = contents[version] = response.content
        assert hashlib.sha256(xml).hexdigest() == file["sha256"]
        assert file["sha256"] == response.headers["x-content-sha256"]
        assert b"windows-1250" in xml and attributes()["RODC"].encode() not in xml
        assert all(
            field not in xml for field in (b"RODC", b"OBECB", b"STITEK", b"CTISK_V")
        )
        root = fromstring(xml)
        assert root.attrib == {"verze": version}
        assert root.findtext("vytvoreno") == created
        assert len(root.find("veta")) == (54 if version == "SSa.026" else 24)
        identifiers.append(root.findtext("veta/KOD_ZAKA"))
        assert root.findtext("veta/ID_ZNEV") == "01M0000"
        assert check(version, xml)["local_valid"]
        assert not check("SS.026", xml)["local_valid"]
        assert not check(version, main)["local_valid"]
        assert not check(version, xml.replace(b"01M0000", b"0990000"))["local_valid"]
        bad = xml.replace(b"100A1", b"999A1").replace(b"03B501A10", b"03B501B10")
        assert not check(version, bad)["local_valid"]
        assert not check(version, xml.replace(b"123456789", b"123456788"))[
            "local_valid"
        ]
    assert identifiers[0] and identifiers[0] == identifiers[1]
    assert not check("SSa.026", contents["PO.026"])["local_valid"]
    assert not check("PO.026", contents["PO.026"].replace(b"987654321", b"987654322"))[
        "local_valid"
    ]
    report = command(
        collection_revision=registry["collection"]["revision"],
        snapshot_revision=saved["revision"],
        file_type="PO.026",
        file_sha256=hashlib.sha256(contents["PO.026"]).hexdigest(),
        reported_outcome="passed",
        tested_at=datetime.now(UTC).isoformat(),
        evidence_reference="test external B",
    )
    assert (
        clerk.post(
            base + "/external-test-results", json=report | {"file_type": "SSa.026"}
        ).status_code
        == 422
    )
    assert clerk.post(base + "/external-test-results", json=report).status_code == 201
    read = clerk.get(url).json()
    assert read["reported_external_outcome"] is None
    assert {
        f["version"]: f["reported_external_outcome"]
        for f in read["supplementary_exports"]
    } == {"SSa.026": None, "PO.026": "passed"}
    monkeypatch.setattr(report_access, "MODE", report_access.ReportAccess.SPLIT)
    history = clients(
        "history_supp", {"registry.report.history", "registry.report.read"}
    )
    assert history.get(url + "/export?file_type=SSa.026").status_code == 403
    evidence = history.get(url + "?include_evidence=true").json()
    assert "supplementary_exports" not in evidence["evidence"]
    approver = clients("approve_supp", {"registry.report.approve"})
    assert (
        approver.post(
            base + "/snapshot-preview", json={"supplements": data}
        ).status_code
        == 403
    )
    assert approver.post(base + "/snapshots", json=intent).status_code == 403
    with Session(engine) as db:
        copies = [str(c) for c in db.scalars(select(CommandRecord.response))]
        copies.extend(
            str((e.before_data, e.after_data)) for e in db.scalars(select(AuditEvent))
        )
    for copy in copies + [str(evidence)]:
        assert "01M0000" not in copy and "03B501A10" not in copy
        assert all(
            base64.b64encode(xml).decode() not in copy for xml in contents.values()
        )


def test_supplements_reject_unlinked_extra_missing_and_duplicate_rows(registry):
    base, data = setup_supplements(registry)
    clerk = registry["clerk"]
    for key, field, value in (
        ("ssa_026", "RODC", "123456789"),
        ("ssa_026", "INDI", "8"),
        ("ssa_026", "KOD_ZAKA", "other"),
        ("po_026", "KOD_NFN", "03B501B10"),
        ("po_026", "DAT_KPD", "2026-07-12"),
        ("po_026", "DAT_ZAH", "2028-07-12"),
        ("po_026", "IZO_SPZ", "1"),
        ("po_026", "FN", "7"),
    ):
        invalid = deepcopy(data)
        invalid[key][0]["attributes"][field] = value
        assert not plan(clerk, base, invalid)["export_available"]
    for key in data:
        assert not plan(clerk, base, data | {key: []})["export_available"]
        assert not plan(clerk, base, data | {key: data[key] * 2})["export_available"]
    data["po_026"][0]["record_id"] = str(uuid4())
    invalid_plan = plan(clerk, base, data)
    assert not invalid_plan["export_available"]
    blocked = snapshot(
        registry,
        command(
            expected_source_revision=invalid_plan["source_revision"], supplements=data
        ),
    )
    assert blocked["supplementary_exports"] == []
    url = base + "/snapshots/" + blocked["id"] + "/export"
    for version in ("SS.026", "SSa.026", "PO.026"):
        assert clerk.get(url, params={"file_type": version}).status_code == 422


def test_a_without_b_and_frozen_exports(registry):
    base, data = setup_supplements(registry, include_po=False)
    clerk = registry["clerk"]
    assert len(SSA.fields) == 54 and len(PO.fields) == 24
    assert not plan(clerk, base, data | {"po_026": data["ssa_026"]})["export_available"]

    def create():
        result = plan(clerk, base, data)
        assert result["export_available"], result["issues"]
        saved = snapshot(
            registry,
            command(
                expected_source_revision=result["source_revision"], supplements=data
            ),
        )
        assert [f["version"] for f in saved["supplementary_exports"]] == ["SSa.026"]
        return base + "/snapshots/" + saved["id"] + "/export"

    first = create()
    assert clerk.get(first + "?file_type=PO.026").status_code == 422
    xml = clerk.get(first + "?file_type=SSa.026").content
    data["ssa_026"][0]["attributes"]["TYP_TR"] = "100A2"
    second = create()
    changed = clerk.get(second + "?file_type=SSa.026").content
    assert changed != xml
    assert clerk.get(first + "?file_type=SSa.026").content == xml
    assert fromstring(xml).findtext("veta/KOD_ZAKA") == fromstring(changed).findtext(
        "veta/KOD_ZAKA"
    )


@pytest.mark.parametrize(
    "backend", ["sqlite", pytest.param("postgres", marks=pytest.mark.postgres)]
)
def test_m8_check_binds_decisions_and_original_files(registry, clients, backend):
    base, data = setup_supplements(registry)
    clerk = registry["clerk"]
    revision = plan(clerk, base, data)["source_revision"]
    saved = snapshot(
        registry, command(expected_source_revision=revision, supplements=data)
    )
    path = base + "/snapshots/" + saved["id"]
    url = path + "/test-check"
    files = {}
    for kind in ("SS.026", "SSa.026", "PO.026"):
        response = clerk.get(path + "/export", params={"file_type": kind})
        assert response.status_code == 200
        files[kind] = hashlib.sha256(response.content).hexdigest()
    body = dict(
        collection_revision=registry["collection"]["revision"],
        snapshot_revision=saved["revision"],
        files=files,
    )
    for right in ("read", "history"):
        limited = clients("only_" + right, {"registry.report." + right})
        assert limited.post(url, json=body).status_code == 403
    result = clerk.post(url, json=body)
    assert result.status_code == 200, result.text
    assert all(f["evidence_id"] is None for f in result.json()["files"])
    assert "synthetic" not in result.text
    for field in ("collection_revision", "snapshot_revision"):
        assert clerk.post(url, json=body | {field: "0" * 64}).status_code == 409
    for wrong in (
        {"SS.026": files["SS.026"]},
        files | {"SS.026": "0" * 64},
        files | {"PO.026": files["SSa.026"], "SSa.026": files["PO.026"]},
    ):
        assert clerk.post(url, json=body | {"files": wrong}).status_code == 422
    receipt = clerk.post(
        base + "/external-test-results",
        json=command(
            collection_revision=body["collection_revision"],
            snapshot_revision=saved["revision"],
            file_type="PO.026",
            file_sha256=files["PO.026"],
            reported_outcome="failed",
            tested_at=datetime.now(UTC).isoformat(),
            evidence_reference="private-test-reference",
        ),
    )
    assert receipt.status_code == 201
    checked = clerk.post(url, json=body)
    assert "private-test-reference" not in checked.text
    report = checked.json()
    assert (
        not report["sent_to_portal"] and not report["system_verified_external_outcome"]
    )
    by_type = {f["file_type"]: f for f in report["files"]}
    assert by_type["PO.026"]["evidence_id"] == receipt.json()["id"]
    assert by_type["PO.026"]["reported_outcome"] == "failed"
    assert by_type["PO.026"]["tested_at"]
    assert by_type["SSa.026"]["reported_outcome"] is None
    # A corrected report can have the same test time. Its recording time
    # determines the current entry in both the check and snapshot history.
    correction = clerk.post(
        base + "/external-test-results",
        json=command(
            collection_revision=body["collection_revision"],
            snapshot_revision=saved["revision"],
            file_type="PO.026",
            file_sha256=files["PO.026"],
            reported_outcome="passed",
            tested_at=by_type["PO.026"]["tested_at"],
            evidence_reference="private-test-correction",
        ),
    )
    assert correction.status_code == 201
    manual = clerk.post(url, json=body).json()
    updated = next(f for f in manual["files"] if f["file_type"] == "PO.026")
    assert updated["evidence_id"] == correction.json()["id"]
    assert updated["reported_outcome"] == "passed"
    assert not manual["system_verified_external_outcome"]
    exports = clerk.get(path).json()["supplementary_exports"]
    po = next(f for f in exports if f["version"] == "PO.026")
    assert po["reported_external_evidence_id"] == updated["evidence_id"]
    confirm(registry)
    assert clerk.post(url, json=body).status_code == 409
    assert (
        hashlib.sha256(clerk.get(path + "/export").content).hexdigest()
        == files["SS.026"]
    )
