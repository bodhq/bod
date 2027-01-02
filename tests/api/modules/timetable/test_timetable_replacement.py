from uuid import uuid4

import pytest

from tests.api.factories.timetable import publish, setup_plan
from tests.api.support.http import post


@pytest.mark.parametrize(
    "engine",
    [
        "sqlite",
        pytest.param("fresh", marks=pytest.mark.postgres, id="postgres-fresh"),
        pytest.param("upgrade", marks=pytest.mark.postgres, id="postgres-upgrade"),
    ],
    indirect=True,
)
def test_published_timetable_replacement_transfers_existing_occurrence(
    api, teacher, student
):
    data = setup_plan(api, teacher, student)
    publish(api, data)
    occurrence = post(
        api,
        "timetable/lesson-occurrences",
        {
            "timetable_entry_id": data["entries"][0]["id"],
            "scheduled_date": "2026-09-01",
        },
    )
    original = data["version"]["id"]
    original_url = f"/api/v1/timetable/timetable-versions/{original}"
    cloned = api.post(
        original_url + "/clone-command",
        json={
            "command_id": str(uuid4()),
            "expected_revision": api.get(original_url + "/overview").json()["revision"],
            "name": "Nový rozvrh",
            "plan_name": "Nový plán",
        },
    )
    assert cloned.status_code == 201, cloned.text
    replacement = cloned.json()["id"]
    url = f"/api/v1/timetable/timetable-versions/{replacement}/replacement-preview"
    params = {"original_version_id": original}
    assert student.get(url, params=params).status_code == 403
    preview = api.get(url, params=params)
    assert preview.status_code == 200, preview.text
    body = preview.json()
    assert body["can_confirm"] is True, body
    assert len(body["occurrence_transfers"]) == 1
    assert body["occurrence_transfers"][0]["lesson_occurrence_id"] == occurrence["id"]
    payload = {
        "command_id": str(uuid4()),
        "expected_revision": body["revision"],
        "original_version_id": original,
        "expected_preview_revision": body["preview_revision"],
    }
    confirm_url = (
        f"/api/v1/timetable/timetable-versions/{replacement}/replace-published-command"
    )
    assert student.post(confirm_url, json=payload).status_code == 403
    stale = api.post(
        confirm_url,
        json=payload
        | {"command_id": str(uuid4()), "expected_preview_revision": "0" * 64},
    )
    assert stale.status_code == 409
    confirmed = api.post(confirm_url, json=payload)
    assert confirmed.status_code == 200, confirmed.text
    assert confirmed.json()["status"] == "published"
    assert api.post(confirm_url, json=payload).json() == confirmed.json()
    assert api.get(original_url).json()["status"] == "archived"
    schedule = student.get(
        "/api/v1/timetable/schedule",
        params={"date_from": "2026-09-01", "date_to": "2026-09-02"},
    )
    assert schedule.status_code == 200, schedule.text
    assert len(schedule.json()) == 1
    assert schedule.json()[0]["lesson_occurrence_id"] == occurrence["id"]
