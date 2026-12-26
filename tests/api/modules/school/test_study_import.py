from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest
from bod_core.access.repository import AccessError
from bod_school.registry import study_import

from tests.api.factories.reporting import command
from tests.api.support.http import post

BASE = "/api/v1/registry/study-events"


@pytest.mark.parametrize(
    "backend", ["sqlite", pytest.param("postgres", marks=pytest.mark.postgres)]
)
def test_retry_stable_sources_and_correction(registry, monkeypatch, backend):
    clerk = registry["clerk"]
    student = post(
        clerk, "registry/students", command(first_name="Test", last_name="Import")
    )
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
    for value, expected in [(None, "missing"), ("20", "unknown"), ("22", "valid")]:
        result = preview(payload | dict(events=[rows[0] | dict(form_code=value)]))
        assert result["rows"][0]["codes"]["form_code"] == expected
        assert result["confirmation_available"] == (expected == "valid")
    assert not preview(payload | dict(events=rows + rows[:1]))["confirmation_available"]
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
    original = first[-1]
    correction = command(
        **scope,
        event_type="form_changed",
        effective_on="2026-09-01",
        form_code="23",
        corrects_event_id=original["id"],
        expected_corrected_revision=original["revision"],
        correction_reason="Test",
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
    assert preview(payload)["rows"][0]["status"] == "conflict"
    assert clerk.get("/api/v1/registry/students/" + student["id"]).json() == student
