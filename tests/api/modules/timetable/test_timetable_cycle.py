from uuid import uuid4

import pytest

from tests.api.factories.timetable import setup_plan


@pytest.fixture
def cycle(api, teacher, student):
    plan = setup_plan(api, teacher, student)
    url = f"/api/v1/timetable/teaching-plans/{plan['plan']['id']}/cycle"
    current = api.get(url)
    assert current.status_code == 200, current.text
    return url, current.json()


def command(current):
    return {
        "command_id": str(uuid4()),
        "expected_revision": current["revision"],
        "cycle_anchor_monday": current["cycle_anchor_monday"],
        "weeks": [
            {"id": row["id"], "code": row["code"], "name": row["name"]}
            for row in reversed(current["weeks"])
        ],
        "steps": [
            {"week_code": "B", "duration_weeks": 1},
            {"week_code": "A", "duration_weeks": 2},
        ],
    }


def test_cycle_reorder_preserves_week_ids_and_rejects_stale_write(api, student, cycle):
    url, before = cycle
    payload = command(before)
    assert student.put(url, json=payload).status_code == 403
    changed = api.put(url, json=payload)
    assert changed.status_code == 200, changed.text
    after = changed.json()
    assert [row["id"] for row in after["weeks"]] == [
        row["id"] for row in reversed(before["weeks"])
    ]
    assert [row["duration_weeks"] for row in after["steps"]] == [1, 2]
    assert api.put(url, json=payload).json() == after
    assert api.put(url, json=payload | {"command_id": str(uuid4())}).status_code == 409
    assert api.get(url).json()["weeks"] == after["weeks"]


@pytest.mark.parametrize(
    "invalid", ["duplicate_codes", "unknown_step", "in_use", "non_monday"]
)
def test_cycle_invalid_changes_are_atomic(api, cycle, invalid):
    url, before = cycle
    payload = command(before)
    if invalid == "duplicate_codes":
        payload["weeks"][1]["code"] = payload["weeks"][0]["code"]
    elif invalid == "unknown_step":
        payload["steps"][0]["week_code"] = "missing"
    elif invalid == "in_use":
        payload["weeks"] = payload["weeks"][:1]
        payload["steps"] = payload["steps"][:1]
    else:
        payload["cycle_anchor_monday"] = "2026-09-01"
    response = api.put(url, json=payload)
    assert response.status_code in {409, 422}, response.text
    assert api.get(url).json() == before
