from uuid import uuid4

import pytest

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


def test_interruption_trace_and_distinct_months():
    from datetime import date

    from bod_school.registry.study_review import study_warnings

    def event(kind, day):
        return dict(
            id=uuid4(),
            event_type=kind,
            effective_on=date.fromisoformat(day),
            reason_code="1",
        )

    def trace(*events):
        evidence = {}
        issues = study_warnings(
            list(events),
            dict(effective_from=date(2023, 1, 1), effective_to=None),
            {"PRERUS": "24"},
            evidence=evidence,
        )
        return evidence, {i.code for i in issues}

    start = event("started", "2023-01-01")
    pause = event("interrupted", "2023-03-01")
    for month in (3, 4):
        resume = event("resumed", f"2025-0{month}-01")
        result, codes = trace(start, pause, resume)
        episode = result["episodes"][0]
        assert episode["start_event_id"] == str(pause["id"])
        assert episode["end_event_id"] == str(resume["id"])
        assert episode["touched_months"] == result["full_months"] == 21 + month
        assert ("registry_study_interruption_limit_review" in codes) == (month == 4)
    new_start = event("started", "2026-09-01")
    evidence = {}
    issues = study_warnings(
        [start, pause, resume, event("ended", "2025-06-30"), new_start],
        dict(effective_from=new_start["effective_on"], effective_to=None),
        {"PRERUS": "0"},
        evidence=evidence,
    )
    assert evidence["episodes"] == [] and evidence["touched_months"] == 0
    assert "registry_study_interruption_limit_review" not in {i.code for i in issues}
    for kind in ("ended", "transfer_out"):
        end = event(kind, "2023-03-25")
        result, codes = trace(
            start,
            pause,
            event("resumed", "2023-03-08"),
            event("interrupted", "2023-03-10"),
            end,
        )
        assert [e["touched_months"] for e in result["episodes"]] == [1, 1]
        assert result["touched_months"] == 1
        assert "registry_study_departure_during_interruption_review" in codes
        assert not trace(start, pause, end, event("transfer_in", "2024-01-01"))[0][
            "episodes"
        ]
    assert "registry_study_interruption_overlap" in trace(start, pause, pause)[1]

    for history, kind, status in [
        ([start, pause], "2", "6"),
        ([start, pause, resume], "1", "2"),
    ]:
        period = dict(effective_from=history[-1]["effective_on"], effective_to=None)
        for valid in (True, False):
            flags = {
                "KOD_VETY": kind if valid else "3",
                "PRIZN_ST": status if valid else "0",
            }
            codes = {i.code for i in study_warnings(history, period, flags)}
            assert ("registry_study_status_flag_review" in codes) != valid
            assert ("registry_study_period_state_review" in codes) != valid


@pytest.mark.parametrize("selected", [{"OBOR"}, {"FST"}, {"OBOR", "FST"}])
def test_study_changes_link_sources_and_preserve_xml(registry, selected):
    from hashlib import sha256

    clerk = registry["clerk"]
    scope = dict(
        student_id=registry["student"]["id"],
        institution_id=registry["institution"]["id"],
    )
    path = "/api/v1/registry/study-events"
    original = clerk.get(path, params=scope).json()[0]
    post(
        clerk,
        "registry/study-events",
        command(
            **scope,
            event_type="started",
            effective_on="2025-09-01",
            field_code="7941K401",
            form_code="10",
            corrects_event_id=original["id"],
            expected_corrected_revision=original["revision"],
            correction_reason="Test",
        ),
    )
    record(
        registry,
        effective_from="2025-09-01",
        effective_to="2026-08-31",
        attributes=attributes(ZAHDAT="2025-09-01"),
    )
    changes = {}
    for kind, key, code, field in [
        ("field_changed", "field_code", "7941K81", "OBOR"),
        ("form_changed", "form_code", "22", "FST"),
    ]:
        if field not in selected:
            continue
        changes[field] = post(
            clerk,
            "registry/study-events",
            command(**scope, event_type=kind, effective_on="2026-09-01", **{key: code}),
        )["id"]
    row = record(
        registry,
        attributes=attributes(
            OBOR="7941K81" if "OBOR" in selected else "7941K401",
            FST="22" if "FST" in selected else "10",
            KOD_ZMEN="1",
            ZMENDAT="2026-09-01",
            ROCNIK="2",
        ),
    )
    confirm(registry)
    plan = preview(registry)
    assert plan["export_available"] and plan["record_count"] == 2, plan["issues"]
    saved = snapshot(registry)
    assert plan["source_revision"] == saved["source_revision"]
    raw = export(registry, saved).content
    assert sha256(raw).hexdigest() == saved["export_sha256"]
    assert raw.count(b"<veta>") == 2
    for tag in [
        b"<KOD_ZMEN>1</KOD_ZMEN>",
        b"<ZMENDAT>01.09.2026</ZMENDAT>",
    ]:
        assert raw.count(tag) == 1
    assert raw.count(b"<FST>22</FST>") == int("FST" in selected)
    assert raw.count(b"<OBOR>7941K81</OBOR>") == int("OBOR" in selected)
    url = "/api/v1/registry/collections/" + registry["collection"]["id"] + "/snapshots"
    payload = clerk.get(
        url + "/" + saved["id"], params={"include_evidence": True}
    ).json()["evidence"]
    assert (
        next(item for item in payload["records"] if item["record_id"] == row["id"])[
            "study_evidence"
        ]["changes"]
        == changes
    )
    assert original["id"] not in {e["id"] for e in payload["study_events"]}
    stale = command(expected_source_revision=preview(registry)["source_revision"])
    record(
        registry,
        previous_id=row["id"],
        expected_previous_revision=row["revision"],
        correction_reason="Test",
        attributes=attributes(ROCNIK="2"),
    )
    assert clerk.post(url, json=stale).status_code == 409
    assert export(registry, saved).content == raw


def test_typo_without_study_event_clears_after_correction(registry):
    record(registry, effective_to="2026-09-10")
    mistake = record(
        registry,
        effective_from="2026-09-11",
        attributes=attributes(FST="22", KOD_ZMEN="1", ZMENDAT="2026-09-11"),
    )
    confirm(registry)
    plan = preview(registry)
    missing = "registry_study_change_event_missing"
    assert missing in {i["code"] for i in plan["issues"]}, plan["issues"]
    fixed = record(
        registry,
        effective_from="2026-09-11",
        previous_id=mistake["id"],
        expected_previous_revision=mistake["revision"],
        correction_reason="Test",
    )
    corrected = preview(registry)
    assert fixed["revision"] != mistake["revision"]
    assert plan["source_revision"] != corrected["source_revision"]
    assert missing not in {i["code"] for i in corrected["issues"]}
    assert corrected["export_available"], corrected["issues"]
    raw = export(registry, snapshot(registry)).content
    assert raw.count(b"<FST>10</FST>") == 2
    assert b"<KOD_ZMEN>1</KOD_ZMEN>" not in raw
    assert b"<ZMENDAT>11.09.2026</ZMENDAT>" not in raw


def test_interruption_evidence_matches_guidance_snapshot_and_xml(registry):
    from tests.api.factories.reporting import PROFILE

    clerk = registry["clerk"]
    institution = registry["institution"]
    other = post(
        clerk,
        "registry/institutions",
        command(
            organization_id=institution["organization_id"],
            name="Test",
            izo="123456788",
            kind="ss",
            activity_codes=["M8"],
        ),
    )

    def event(kind, day, school=institution):
        return post(
            clerk,
            "registry/study-events",
            command(
                student_id=registry["student"]["id"],
                institution_id=school["id"],
                event_type=kind,
                effective_on=f"2026-09-{day:02d}",
            ),
        )

    foreign = event("interrupted", 2, other)
    superseded = event("interrupted", 3)
    pause = post(
        clerk,
        "registry/study-events",
        command(
            student_id=registry["student"]["id"],
            institution_id=institution["id"],
            event_type="interrupted",
            effective_on="2026-09-05",
            corrects_event_id=superseded["id"],
            expected_corrected_revision=superseded["revision"],
            correction_reason="Test",
        ),
    )
    resume = event("resumed", 15)
    record(registry, effective_to="2026-09-04")
    paused_record = record(
        registry,
        effective_from="2026-09-05",
        effective_to="2026-09-14",
        attributes=attributes(KOD_VETY="2", PRIZN_ST="6", PRERUS="1"),
    )
    row = record(
        registry,
        effective_from="2026-09-15",
        attributes=attributes(PRIZN_ST="2", PRERUS="1"),
    )
    confirm(registry)
    fields = clerk.get(
        "/api/v1/" + PROFILE + "/records/" + row["id"] + "/guidance"
    ).json()
    trace = next(f["study_evidence"] for f in fields if f["name"] == "PRERUS")
    assert trace["full_months"] == 0 and trace["touched_months"] == 1
    (episode,) = trace["episodes"]
    assert (
        episode["start_event_id"] == pause["id"]
        and episode["end_event_id"] == resume["id"]
    )
    assert episode["stop_exclusive"] == "2026-09-15"
    plan = preview(registry)
    assert plan["export_available"], plan["issues"]
    saved = snapshot(registry)
    assert saved["source_revision"] == plan["source_revision"]
    url = (
        "/api/v1/registry/collections/"
        + registry["collection"]["id"]
        + "/snapshots/"
        + saved["id"]
    )
    evidence = clerk.get(url, params={"include_evidence": True}).json()["evidence"]
    assert {foreign["id"], superseded["id"]}.isdisjoint(
        {e["id"] for e in evidence["study_events"]}
    )
    during = next(
        item["study_evidence"]
        for item in evidence["records"]
        if item["record_id"] == paused_record["id"]
    )
    assert during["episodes"] == [episode]
    assert during["completed_touched_months"] == 0
    assert trace["completed_touched_months"] == 1
    assert [
        issue["record_id"]
        for issue in plan["issues"]
        if issue["code"] == "registry_study_interruption_months_review"
    ] == [paused_record["id"]]
    assert (
        next(
            item["study_evidence"]
            for item in evidence["records"]
            if item["record_id"] == row["id"]
        )
        == trace
    )
    raw = export(registry, saved).content
    assert raw.count(b"<PRERUS>1</PRERUS>") == 2
    assert (
        raw.count(b"<PRIZN_ST>6</PRIZN_ST>")
        == raw.count(b"<PRIZN_ST>2</PRIZN_ST>")
        == 1
    )
