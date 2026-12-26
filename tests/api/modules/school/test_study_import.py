from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest
from bod_core.access.repository import AccessError
from bod_school.registry import study_import

from tests.api.factories.registry import issue_and_activate, preview_and_import
from tests.api.factories.reporting import command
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
