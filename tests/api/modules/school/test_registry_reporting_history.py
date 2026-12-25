from uuid import uuid4

from tests.api.factories.reporting import (
    attributes,
    command,
    confirm,
    export,
    preview,
    record,
    snapshot,
)
from tests.api.support.http import post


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
