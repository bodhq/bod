from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest
from bod_core.access.repository import AccessError
from bod_school.registry import study_import

from tests.api.factories.registry import command, issue_and_activate, preview_and_import
from tests.api.support.http import post

BASE = "/api/v1/registry/study-events"


@pytest.mark.parametrize(
    "backend", ["sqlite", pytest.param("postgres", marks=pytest.mark.postgres)]
)
def test_retry_stable_sources_and_correction(
    registry, monkeypatch, backend, api, clerk, anonymous_client
):
    imported, _ = preview_and_import(
        clerk,
        dict(
            mode="records",
            source="study-import",
            records=[
                dict(
                    external_id="pupil",
                    role="student",
                    first_name="Test",
                    last_name="Import",
                )
            ],
        ),
    )
    person = imported["records"][0]
    account = issue_and_activate(
        clerk, anonymous_client, person["person_id"], "history-test", ["student"]
    )
    year = post(
        api,
        "school/school-years",
        dict(name="2026/2027", starts_on="2026-09-01", ends_on="2027-07-01"),
    )
    cls = post(api, "school/classes", dict(name="1.A", school_year_id=year["id"]))
    post(
        api,
        "school/class-enrollments",
        dict(
            student_id=person["person_id"], class_id=cls["id"], valid_from="2026-09-01"
        ),
    )
    enrollments = api.get("/api/v1/school/class-enrollments").json()
    clerk = registry["clerk"]
    path = "/api/v1/registry/students/" + person["registry_student_id"]
    assert clerk.get(path).json()["account_id"] is None
    student = api.get(path).json()
    assert student["account_id"] == account["account_id"]
    assert enrollments[0]["registry_student_id"] == student["id"]
    scope = dict(student_id=student["id"], institution_id=registry["institution"]["id"])
    payload = dict(
        version=1,
        source="fixture",
        **scope,
        events=[
            dict(
                source_id="5",
                event_type="form_changed",
                effective_on="2026-09-01",
                form_code="22",
            ),
            dict(
                source_id="4",
                event_type="field_changed",
                effective_on="2026-08-01",
                field_code="7941K81",
            ),
            dict(source_id="3", event_type="resumed", effective_on="2026-03-01"),
            dict(source_id="2", event_type="interrupted", effective_on="2026-01-01"),
            dict(
                source_id="1",
                event_type="started",
                effective_on="2025-09-01",
                form_code="10",
                field_code="7941K401",
                reason_code="A",
            ),
        ],
    )
    url = BASE + "/import"

    def preview(body):
        response = clerk.post(url + "-preview", json=body)
        assert response.status_code == 200, response.text
        return response.json()

    def history(all_rows=False):
        return clerk.get(BASE, params=scope | dict(include_superseded=all_rows)).json()

    assert registry["expert"].post(url + "-preview", json=payload).status_code == 403
    rows = payload["events"]
    for value, expected in [
        (None, "missing"),
        ("", "missing"),
        ("20", "unknown"),
        ("22", "valid"),
    ]:
        result = preview(payload | dict(events=[rows[0] | dict(form_code=value)]))
        assert result["rows"][0]["codes"]["form_code"] == expected
        assert result["confirmation_available"] == (expected == "valid")
    assert not preview(payload | dict(events=rows + rows[:1]))["confirmation_available"]
    duplicate = rows[0] | {"source_id": "another"}
    assert {
        r["status"]
        for r in preview(payload | dict(events=[rows[0], duplicate]))["rows"]
    } == {"duplicate"}
    assert not history()
    request = payload | command(expected_revision=preview(payload)["revision"])
    real = study_import.audit
    count = 0

    def fail(*args):
        nonlocal count
        count += 1
        if count == 3:
            raise AccessError("conflict", "Test rollback")
        return real(*args)

    with monkeypatch.context() as patch:
        patch.setattr(study_import, "audit", fail)
        assert clerk.post(url, json=request).status_code == 409
    assert count == 3 and not history()
    created = clerk.post(url, json=request)
    assert created.status_code == 200, created.text
    assert clerk.post(url, json=request).json() == created.json()
    assert clerk.post(url, json=request | command()).status_code == 409
    first = history()
    assert len(first) == 5
    assert [r["source_reference"] for r in first] == [
        "import-v1:fixture:" + str(i) for i in range(1, 6)
    ]
    again = preview(payload)
    assert {r["status"] for r in again["rows"]} == {"existing"}
    assert (
        clerk.post(
            url, json=payload | command(expected_revision=again["revision"])
        ).status_code
        == 200
    )
    assert first == history()
    assert api.get("/api/v1/school/class-enrollments").json() == enrollments
    assert anonymous_client.get("/api/v1/auth/me").json()["id"] == account["account_id"]
    assert (
        preview(payload | dict(events=[duplicate]))["rows"][0]["status"] == "conflict"
    )
    original = first[-1]
    correction = command(
        **scope,
        event_type="form_changed",
        effective_on="2026-09-01",
        form_code="23",
        source_reference=original["source_reference"],
        corrects_event_id=original["id"],
        expected_corrected_revision=original["revision"],
        correction_reason="Test",
    )
    assert (
        clerk.post(
            BASE, json=correction | command(source_reference="import-v1:fixture:4")
        ).status_code
        == 422
    )
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(
            pool.map(
                lambda req: clerk.post(BASE, json=req),
                [correction, correction | dict(command_id=str(uuid4()))],
            )
        )
    assert sorted(result.status_code for result in results) == [201, 409]
    assert (
        next(r for r in results if r.status_code == 409).json()["error"]["reason"]
        == "stale_revision"
    )
    assert len(history()) == 5 and len(history(True)) == 6
    assert history()[-1]["source_reference"] == original["source_reference"]
    assert preview(payload)["rows"][0]["status"] == "conflict"
    assert api.get(path).json() == student
    assert api.get("/api/v1/school/class-enrollments").json() == enrollments


def test_transfer_v1_checks_codes_slots_and_stable_sources(registry):
    clerk = registry["clerk"]
    scope = dict(
        student_id=registry["student"]["id"],
        institution_id=registry["institution"]["id"],
    )
    initial = clerk.get(BASE, params=scope).json()
    started = initial[0]
    event = dict(
        event_type="form_changed",
        effective_on="2026-09-10",
        source_reference="Test source 2",
        form_code="22",
        reason_code="1",
    )
    other = dict(
        event_type="field_changed",
        effective_on="2026-09-10",
        source_reference="Test source 3",
        field_code="7941K81",
        reason_code="1",
    )
    payload = dict(version=1, **scope, events=[event, other])

    def plan(events):
        response = clerk.post(
            BASE + "/import-preview", json=payload | dict(events=events)
        )
        assert response.status_code == 200, response.text
        return response.json()

    assert (
        plan([event | dict(source_reference="import-v1:manual:1")])["rows"][0]["status"]
        == "conflict"
    )
    assert (
        plan([event | dict(reason_code="99")])["rows"][0]["codes"]["reason_code"]
        == "unknown"
    )
    assert not plan([event, event | dict(source_reference="another")])[
        "confirmation_available"
    ]
    assert not plan([event, other | dict(source_reference="Test source 2")])[
        "confirmation_available"
    ]
    assert (
        plan(
            [event | dict(effective_on=started["effective_on"], event_type="started")]
        )["rows"][0]["status"]
        == "conflict"
    )
    review = plan([event, other])
    assert review["confirmation_available"]
    assert review["rows"][0]["codes"] == {"form_code": "valid", "reason_code": "valid"}
    assert clerk.get(BASE, params=scope).json() == initial
    result = clerk.post(
        BASE + "/import", json=payload | command(expected_revision=review["revision"])
    )
    assert result.status_code == 200, result.text
    assert "Test source" not in result.text
    again = plan([event, other])
    assert [r["status"] for r in again["rows"]] == ["existing", "existing"]
    assert [r["event_id"] for r in again["rows"]] == [
        r["event_id"] for r in result.json()["rows"]
    ]
    assert (
        clerk.post(
            BASE + "/import",
            json=payload | command(expected_revision=again["revision"]),
        ).status_code
        == 200
    )
    assert len(clerk.get(BASE, params=scope).json()) == 3
    assert (
        plan([event | dict(effective_on="2026-09-11")])["rows"][0]["status"]
        == "conflict"
    )
    assert (
        clerk.post(
            BASE + "/import-preview", json=payload | dict(events=[event] * 501)
        ).status_code
        == 422
    )
    assert (
        clerk.post(
            BASE + "/import-preview",
            content=b" " * 1_000_000 + b"{}",
            headers={"content-type": "application/json"},
        ).status_code
        == 422
    )


@pytest.mark.parametrize(
    "backend", ["sqlite", pytest.param("postgres", marks=pytest.mark.postgres)]
)
def test_individual_event_is_unique_and_keeps_source_after_correction(
    registry, backend
):
    client = registry["clerk"]
    scope = dict(
        student_id=registry["student"]["id"],
        institution_id=registry["institution"]["id"],
    )
    event = dict(
        event_type="form_changed",
        effective_on="2026-09-10",
        source_reference="transfer-1",
        form_code="22",
        reason_code="1",
    )
    payload = command(**scope, **event)
    requests = [payload, payload | command()]
    if backend == "postgres":
        with ThreadPoolExecutor(max_workers=2) as pool:
            responses = list(pool.map(lambda p: client.post(BASE, json=p), requests))
    else:
        responses = [client.post(BASE, json=p) for p in requests]
    assert sorted(r.status_code for r in responses) == [201, 409]
    winner = next(i for i, r in enumerate(responses) if r.status_code == 201)
    original = responses[winner].json()
    assert client.post(BASE, json=requests[winner]).json() == original
    assert (
        responses[1 - winner].json()["error"]["reason"]
        == "registry_study_import_conflict"
    )
    for patch in (
        {"source_reference": "another"},
        {"effective_on": "2026-09-11", "source_reference": " transfer-1 "},
    ):
        assert client.post(BASE, json=payload | command() | patch).status_code == 409
    # Another event type on the same day is independently valid.
    other = command(
        **scope,
        event_type="field_changed",
        effective_on=event["effective_on"],
        field_code="7941K81",
        source_reference="transfer-2",
    )
    assert client.post(BASE, json=other).status_code == 201
    assert (
        client.post(BASE, json=other | command(source_reference=None)).status_code
        == 409
    )
    correction = command(
        **scope,
        event_type="form_changed",
        effective_on="2026-09-11",
        form_code="10",
        corrects_event_id=original["id"],
        expected_corrected_revision=original["revision"],
        correction_reason="Test",
    )
    assert (
        client.post(BASE, json=correction | dict(source_reference="other")).status_code
        == 422
    )
    changed = client.post(BASE, json=correction)
    assert changed.status_code == 201, changed.text
    assert changed.json()["source_reference"] == "transfer-1"
    assert (
        client.post(
            BASE, json=payload | command(source_reference="new-source")
        ).status_code
        == 409
    )
    restored = client.post(
        BASE,
        json=correction
        | command(
            effective_on=event["effective_on"],
            corrects_event_id=changed.json()["id"],
            expected_corrected_revision=changed.json()["revision"],
        ),
    )
    assert restored.status_code == 201, restored.text
    assert restored.json()["source_reference"] == "transfer-1"
    assert len(client.get(BASE, params=scope).json()) == 3


def test_transfer_correction_without_reference_retains_original_source(registry):
    client = registry["clerk"]
    scope = dict(
        student_id=registry["student"]["id"],
        institution_id=registry["institution"]["id"],
    )
    event = dict(
        event_type="form_changed",
        effective_on="2026-09-10",
        source_reference="source-42",
        form_code="22",
        reason_code="1",
    )
    transfer = dict(version=1, **scope, events=[event])
    preview = client.post(BASE + "/import-preview", json=transfer).json()
    saved = client.post(
        BASE + "/import", json=transfer | command(expected_revision=preview["revision"])
    )
    assert saved.status_code == 200
    orig = next(
        row
        for row in client.get(BASE, params=scope).json()
        if row["event_type"] == "form_changed"
    )
    updated = client.post(
        BASE,
        json=command(
            **scope,
            event_type="form_changed",
            effective_on="2026-09-10",
            form_code="10",
            reason_code="1",
            corrects_event_id=orig["id"],
            expected_corrected_revision=orig["revision"],
            correction_reason="Test",
        ),
    )
    assert updated.status_code == 201
    assert updated.json()["source_reference"] == event["source_reference"]
    assert (
        client.post(BASE + "/import-preview", json=transfer).json()["rows"][0]["status"]
        == "conflict"
    )
    transfer["events"][0]["form_code"] = "10"
    row = client.post(BASE + "/import-preview", json=transfer).json()["rows"][0]
    assert row["status"] == "existing" and row["event_id"] == updated.json()["id"]


def test_correction_inherits_source_across_legacy_gap():
    from bod_school.registry.study_events import StudyEventCreate, checked_source

    first, second = uuid4(), uuid4()
    history = [
        dict(id=first, source_reference="legacy", corrects_event_id=None),
        dict(id=second, source_reference=None, corrects_event_id=first),
    ]
    correction = StudyEventCreate.model_validate(
        command(
            student_id=uuid4(),
            institution_id=uuid4(),
            event_type="form_changed",
            effective_on="2026-09-10",
            corrects_event_id=second,
            expected_corrected_revision="a" * 64,
            correction_reason="Test",
        )
    )
    assert checked_source(correction, history) == "legacy"
    assert history[1]["source_reference"] is None


def study_scope(registry):
    return dict(
        student_id=registry["student"]["id"],
        institution_id=registry["institution"]["id"],
    )


@pytest.mark.parametrize(
    ("kind", "codes", "valid"),
    [
        ("field_changed", {}, False),
        ("field_changed", {"form_code": "22"}, False),
        ("field_changed", {"field_code": "22"}, False),
        ("field_changed", {"field_code": "7941K81"}, True),
        ("form_changed", {}, False),
        ("form_changed", {"field_code": "7941K81"}, False),
        ("form_changed", {"form_code": " "}, False),
        ("form_changed", {"form_code": "20"}, False),
        ("form_changed", {"form_code": "22"}, True),
    ],
)
def test_change_codes_match_for_preview_confirmation_and_manual_write(
    registry, kind, codes, valid
):
    client = registry["clerk"]
    scope = study_scope(registry)
    event = dict(event_type=kind, effective_on="2026-09-10", **codes)
    batch = dict(
        version=1, **scope, source="fixture", events=[dict(source_id="1", **event)]
    )
    before = client.get(BASE, params=scope).json()
    preview = client.post(BASE + "/import-preview", json=batch).json()
    assert preview["confirmation_available"] is valid
    if not valid:
        request = batch | command(expected_revision=preview["revision"])
        assert client.post(BASE + "/import", json=request).status_code == 409
    manual = command(**scope, **event, source_reference="manual")
    response = client.post(BASE, json=manual)
    assert response.status_code == (201 if valid else 422), response.text
    after = client.get(BASE, params=scope).json()
    if valid:
        assert after[:-1] == before
        assert after[-1]["id"] == response.json()["id"]
    else:
        assert after == before


def test_correction_requires_matching_code_and_preserves_history(registry):
    client = registry["clerk"]
    scope = study_scope(registry)
    event = dict(event_type="field_changed", effective_on="2026-09-10")
    original = client.post(
        BASE,
        json=command(**scope, **event, field_code="7941K401", source_reference="card"),
    ).json()
    correction = dict(
        **scope,
        **event,
        corrects_event_id=original["id"],
        expected_corrected_revision=original["revision"],
        correction_reason="Překlep",
    )
    for codes in ({}, {"form_code": "22"}, {"field_code": "7941K8X"}):
        assert client.post(BASE, json=command(**correction, **codes)).status_code == 422
    assert client.get(BASE, params=scope).json()[-1]["id"] == original["id"]
    result = client.post(BASE, json=command(**correction, field_code="7941K81"))
    assert result.status_code == 201
    assert result.json()["source_reference"] == "card"
    assert result.json()["corrects_event_id"] == original["id"]
    assert [row["id"] for row in client.get(BASE, params=scope).json()[1:]] == [
        result.json()["id"]
    ]


@pytest.mark.parametrize(
    ("prior", "kind"),
    [
        ("ended", "interrupted"),
        ("transfer_out", "interrupted"),
        (None, "resumed"),
        ("interrupted", "interrupted"),
        ("ended", "resumed"),
    ],
)
def test_invalid_transition_never_appends_history(registry, prior, kind):
    client = registry["clerk"]
    scope = study_scope(registry)
    if prior:
        response = client.post(
            BASE,
            json=command(
                **scope,
                event_type=prior,
                effective_on="2026-09-05",
                source_reference="earlier",
            ),
        )
        assert response.status_code == 201
    before = client.get(BASE, params=scope).json()
    event = dict(event_type=kind, effective_on="2026-09-10", source_reference="next")
    batch = dict(**scope, version=1, events=[event])
    preview = client.post(BASE + "/import-preview", json=batch).json()
    assert not preview["confirmation_available"]
    assert preview["rows"][0]["status"] == "conflict"
    request = batch | command(expected_revision=preview["revision"])
    assert client.post(BASE + "/import", json=request).status_code == 409
    manual = client.post(BASE, json=command(**scope, **event))
    assert manual.status_code == 409
    assert manual.json()["error"]["reason"] == "registry_study_timeline_conflict"
    assert client.get(BASE, params=scope).json() == before


def test_transfer_and_readmission_validate_the_final_order(registry):
    client = registry["clerk"]
    scope = study_scope(registry)
    events = [
        dict(source_id="return", event_type="resumed", effective_on="2026-10-10"),
        dict(source_id="break", event_type="interrupted", effective_on="2026-10-05"),
        dict(
            source_id="in",
            event_type="transfer_in",
            effective_on="2026-10-01",
            field_code="7941K81",
            form_code="22",
            reason_code="A",
        ),
        dict(
            source_id="out",
            event_type="transfer_out",
            effective_on="2026-09-20",
            reason_code="1",
        ),
    ]
    batch = dict(**scope, source="fixture", version=1, events=events)
    for invalid in (
        events[:-1],
        [events[0] | dict(effective_on="2026-10-05"), *events[1:]],
        [*events[:2], events[2] | dict(effective_on="2026-09-20"), events[3]],
    ):
        result = client.post(
            BASE + "/import-preview", json=batch | dict(events=invalid)
        )
        assert not result.json()["confirmation_available"]
    preview = client.post(BASE + "/import-preview", json=batch).json()
    assert preview["confirmation_available"]
    request = batch | command(expected_revision=preview["revision"])
    result = client.post(BASE + "/import", json=request)
    assert result.status_code == 200
    assert client.post(BASE + "/import", json=request).json() == result.json()
    before = client.get(BASE, params=scope).json()
    assert len(before) == 5
    future = batch | dict(
        events=[
            dict(
                source_id="end",
                event_type="ended",
                effective_on="2027-01-03",
                reason_code="1",
            ),
            dict(
                source_id="new",
                event_type="started",
                effective_on="2027-02-01",
                field_code="7941K81",
                form_code="22",
                reason_code="A",
            ),
        ]
    )
    plan = client.post(BASE + "/import-preview", json=future).json()
    assert plan["confirmation_available"]
    correction = dict(
        **scope,
        event_type="interrupted",
        corrects_event_id=before[-2]["id"],
        expected_corrected_revision=before[-2]["revision"],
        correction_reason="Datum",
    )
    for date in ("2026-10-11", "2026-10-10", "2026-09-29"):
        failed = client.post(BASE, json=command(**correction, effective_on=date))
        assert failed.status_code == 409
    assert client.get(BASE, params=scope).json() == before
    revised = client.post(BASE, json=command(**correction, effective_on="2026-10-04"))
    assert revised.status_code == 201
    assert revised.json()["source_reference"] == before[-2]["source_reference"]
    stale = client.post(
        BASE + "/import", json=future | command(expected_revision=plan["revision"])
    )
    assert stale.status_code == 409
    assert stale.json()["error"]["reason"] == "stale_revision"
    after = client.get(BASE, params=scope).json()
    assert len(after) == 5 and after[-2]["id"] == revised.json()["id"]
    fresh = client.post(BASE + "/import-preview", json=future).json()
    assert (
        client.post(
            BASE + "/import", json=future | command(expected_revision=fresh["revision"])
        ).status_code
        == 200
    )
    assert len(client.get(BASE, params=scope).json()) == 7


@pytest.mark.parametrize(
    "engine",
    ["sqlite", pytest.param("fresh", marks=pytest.mark.postgres)],
    indirect=True,
)
def test_partial_history_can_close_before_a_new_admission(registry):
    client = registry["clerk"]
    student = post(
        client, "registry/students", command(first_name="Test", last_name="Přestup")
    )
    scope = study_scope(registry) | {"student_id": student["id"]}
    post(
        client,
        "registry/study-events",
        command(
            **scope,
            event_type="form_changed",
            effective_on="2025-03-10",
            form_code="22",
        ),
    )
    post(
        client,
        "registry/study-events",
        command(
            **scope,
            event_type="transfer_out",
            effective_on="2025-06-30",
            reason_code="1",
        ),
    )
    event = dict(
        event_type="transfer_in",
        effective_on="2026-09-01",
        form_code="22",
        field_code="7941K81",
        reason_code="A",
    )
    payload = dict(
        version=1, **scope, source="partial", events=[dict(source_id="back", **event)]
    )
    preview = client.post(BASE + "/import-preview", json=payload).json()
    assert preview["confirmation_available"], preview
    result = client.post(
        BASE + "/import", json=payload | command(expected_revision=preview["revision"])
    )
    assert result.status_code == 200, result.text
    end = post(
        client,
        "registry/study-events",
        command(
            **scope, event_type="ended", effective_on="2027-06-30", reason_code="1"
        ),
    )
    assert end["event_type"] == "ended"
    post(
        client,
        "registry/study-events",
        command(
            **scope, **(event | dict(event_type="started", effective_on="2027-09-01"))
        ),
    )
    assert len(client.get(BASE, params=scope).json()) == 5


def test_reordering_first_admission_cannot_hide_a_departure(registry):
    client = registry["clerk"]
    scope = study_scope(registry)
    post(
        client,
        "registry/study-events",
        command(
            **scope, event_type="ended", effective_on="2026-10-01", reason_code="1"
        ),
    )
    before = client.get(BASE, params=scope).json()
    original = before[0]
    response = client.post(
        BASE,
        json=command(
            **scope,
            event_type="started",
            effective_on="2026-11-01",
            corrects_event_id=original["id"],
            expected_corrected_revision=original["revision"],
            correction_reason="Posun nástupu",
        ),
    )
    assert response.status_code == 409
    assert client.get(BASE, params=scope).json() == before


def test_legacy_replay_cannot_confirm_an_invalid_code_or_transition(registry, engine):
    from datetime import date
    from uuid import UUID

    from bod_school.registry.models import RegistryStudyEvent
    from sqlmodel import Session

    client = registry["clerk"]
    scope = study_scope(registry)
    events = [
        dict(
            event_type="field_changed",
            effective_on="2026-09-02",
            source_reference="legacy-1",
        ),
        dict(
            event_type="resumed", effective_on="2026-09-03", source_reference="legacy-2"
        ),
    ]
    with Session(engine) as db:
        for event in events:
            db.add(
                RegistryStudyEvent(
                    student_id=UUID(scope["student_id"]),
                    institution_id=UUID(scope["institution_id"]),
                    recorded_by=client.actor_id,
                    **(
                        event
                        | {"effective_on": date.fromisoformat(event["effective_on"])}
                    ),
                )
            )
        db.commit()
    before = client.get(BASE, params=scope).json()
    for event, status in zip(events, ("invalid", "conflict"), strict=True):
        payload = dict(version=1, **scope, events=[event])
        preview = client.post(BASE + "/import-preview", json=payload).json()
        assert not preview["confirmation_available"]
        assert preview["rows"][0]["status"] == status
        assert (
            client.post(
                BASE + "/import",
                json=payload | command(expected_revision=preview["revision"]),
            ).status_code
            == 409
        )
    assert client.get(BASE, params=scope).json() == before


@pytest.mark.parametrize(
    "engine",
    ["sqlite", pytest.param("fresh", marks=pytest.mark.postgres)],
    indirect=True,
)
def test_complete_records_apply_to_departure_admission_and_corrections(
    registry, monkeypatch
):
    from bod_core.config import settings

    client = registry["clerk"]
    scope = study_scope(registry)
    before = client.get(BASE, params=scope).json()
    monkeypatch.setattr(settings, "require_complete_study_events", True)

    def rejected(event, expected):
        batch = dict(**scope, version=1, events=[event])
        preview = client.post(BASE + "/import-preview", json=batch).json()
        assert not preview["confirmation_available"]
        assert (
            client.post(
                BASE + "/import",
                json=batch | command(expected_revision=preview["revision"]),
            ).status_code
            == 409
        )
        response = client.post(BASE, json=command(**scope, **event))
        assert response.status_code == 422
        codes = response.json()["error"]["context"]["codes"]
        assert codes == preview["rows"][0]["codes"]
        assert {k for k, v in codes.items() if v != "valid"} == expected

    for kind in ("ended", "transfer_out"):
        departure = dict(
            event_type=kind, effective_on="2026-09-10", source_reference="out"
        )
        rejected(departure, {"reason_code"})
    assert client.get(BASE, params=scope).json() == before
    saved = post(
        client, "registry/study-events", command(**scope, **departure, reason_code="1")
    )
    correction = command(
        **scope,
        **departure,
        corrects_event_id=saved["id"],
        expected_corrected_revision=saved["revision"],
        correction_reason="Oprava",
    )
    current = client.get(BASE, params=scope).json()
    assert current[:-1] == before and current[-1]["id"] == saved["id"]
    assert client.post(BASE, json=correction).status_code == 422
    assert client.get(BASE, params=scope).json() == current
    for kind in ("started", "transfer_in"):
        admission = dict(
            event_type=kind, effective_on="2026-09-11", source_reference="in"
        )
        rejected(admission, {"reason_code", "form_code", "field_code"})
    accepted = command(
        **scope, **admission, reason_code="A", field_code="7941K81", form_code="22"
    )
    assert client.post(BASE, json=accepted).status_code == 201
    assert len(client.get(BASE, params=scope).json()) == 3
