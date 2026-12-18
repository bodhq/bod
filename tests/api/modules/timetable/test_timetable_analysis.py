from uuid import uuid4

import pytest

from tests.api.factories.timetable import setup_plan
from tests.api.support.http import post


@pytest.fixture
def plan(api, teacher, student):
    return setup_plan(api, teacher, student)


def test_timetable_analysis_scopes_filter_metrics_and_validate_permissions(
    api, teacher, student, plan
):
    url = f"/api/v1/timetable/timetable-versions/{plan['version']['id']}/analysis"
    dates = {"date_from": "2026-09-01", "date_to": "2026-09-23"}
    assert student.get(url, params=dates).status_code == 403
    all_metrics = api.get(url, params=dates)
    assert all_metrics.status_code == 200, all_metrics.text
    result = all_metrics.json()
    assert result["scope"]["entity_type"] == "school"
    assert result["total_metrics"] > 0
    assert result["scope"]["date_from"] == dates["date_from"]
    assert result["scope"]["date_to"] == dates["date_to"]
    first = api.get(url, params=dates | {"limit": 1})
    assert first.status_code == 200
    assert len(first.json()["metrics"]) == 1
    assert first.json()["total_metrics"] == result["total_metrics"]
    code = first.json()["metrics"][0]["code"]
    filtered = api.get(url, params=dates | {"metric_code": code}).json()
    assert filtered["total_metrics"] >= 1
    assert all(metric["code"] == code for metric in filtered["metrics"])
    group = api.get(
        url,
        params=dates | {"entity_type": "group", "entity_id": plan["group"]["id"]},
    )
    assert group.status_code == 200, group.text
    assert group.json()["scope"]["entity_id"] == plan["group"]["id"]
    assert api.get(url, params=dates | {"entity_type": "group"}).status_code == 422
    assert (
        api.get(
            url, params={"date_from": "2025-01-01", "date_to": "2025-02-01"}
        ).status_code
        == 422
    )


def test_timetable_readiness_reports_filterable_findings(api, student, plan):
    url = f"/api/v1/timetable/timetable-versions/{plan['version']['id']}/readiness"
    assert student.get(url).status_code == 403
    response = api.get(url)
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["total_findings"] > 0
    assert sum(result["status_counts"].values()) == result["total_findings"]
    assert result["feasibility_proven"] is False
    status = result["findings"][0]["status"]
    filtered = api.get(url, params={"status": status, "limit": 1})
    assert filtered.status_code == 200
    assert len(filtered.json()["findings"]) <= 1
    assert all(item["status"] == status for item in filtered.json()["findings"])


def test_timetable_snapshots_compare_changed_lesson_and_are_idempotent(
    api, student, plan
):
    version_id = plan["version"]["id"]
    url = f"/api/v1/timetable/timetable-versions/{version_id}/snapshots"
    cycle = f"/api/v1/timetable/teaching-plans/{plan['plan']['id']}/cycle"
    command = {
        "command_id": str(uuid4()),
        "expected_revision": api.get(cycle).json()["revision"],
    }
    assert student.post(url, json=command).status_code == 403
    before = api.post(url, json=command)
    assert before.status_code == 201, before.text
    assert api.post(url, json=command).json() == before.json()
    entry = plan["entries"][0]
    changed = api.patch(
        f"/api/v1/timetable/timetable-entries/{entry['id']}",
        json={"day_of_week": 3, "expected_state": entry},
    )
    assert changed.status_code == 200, changed.text
    after = api.post(
        url,
        json={
            "command_id": str(uuid4()),
            "expected_revision": api.get(cycle).json()["revision"],
        },
    )
    assert after.status_code == 201, after.text
    compare_url = "/api/v1/timetable/snapshot-comparison"
    params = {
        "before_snapshot_id": before.json()["id"],
        "after_snapshot_id": after.json()["id"],
    }
    assert student.get(compare_url, params=params).status_code == 403
    compared = api.get(compare_url, params=params)
    assert compared.status_code == 200, compared.text
    body = compared.json()
    assert body["total"] >= 1
    assert any(
        item["entity_type"] == "timetable_entries" for item in body["differences"]
    )
    assert len(api.get(url).json()) == 2


def test_placement_recommendations_are_read_only_and_respect_room_constraints(
    api, teacher, student, plan
):
    version_id = plan["version"]["id"]
    url = f"/api/v1/timetable/timetable-versions/{version_id}/placement-recommendations"
    payload = {
        "teaching_assignment_id": plan["assignment"]["id"],
        "cycle_week_id": plan["weeks"][0]["id"],
    }
    assert student.post(url, json=payload).status_code == 403
    occupied = api.post(url, json=payload)
    assert occupied.status_code == 200, occupied.text
    assert occupied.json()["termination_reason"] == "no_remaining_load"
    moving = payload | {"moving_entry_ids": [plan["entries"][0]["id"]]}
    no_room = api.post(url, json=moving)
    assert no_room.status_code == 200, no_room.text
    assert no_room.json()["rejected_reasons"][0]["code"] == "suitable_room_missing"
    post(api, "rooms/room-types", {"code": "STD", "name": "Běžná"})
    room = post(api, "rooms", {"code": "A101", "room_type_code": "STD", "capacity": 10})
    cycle = f"/api/v1/timetable/teaching-plans/{plan['plan']['id']}/cycle"
    revision = api.get(cycle).json()["revision"]
    result = api.post(url, json=moving | {"max_evaluations": 2})
    assert result.status_code == 200, result.text
    assert result.json()["evaluated_candidates"] <= 2
    assert result.json()["candidates"]
    assert all(
        term["room_id"] == room["id"]
        for candidate in result.json()["candidates"]
        for replacement in candidate["replacements"]
        for term in replacement["terms"]
    )
    assert api.get(cycle).json()["revision"] == revision
    assert (
        api.post(url, json=moving | {"moving_entry_ids": [str(uuid4())]}).status_code
        == 422
    )
