from datetime import UTC, datetime
from uuid import uuid4

import bod_timetable.calendar_event_impact as impact

from tests.api.factories.timetable import publish, setup_plan


def test_event_impact_cancel_and_revert_teaching(api, teacher, student, monkeypatch):
    monkeypatch.setattr(impact, "utcnow", lambda: datetime(2026, 8, 1, tzinfo=UTC))
    data = setup_plan(api, teacher, student)
    publish(api, data)
    event = api.post(
        "/api/v1/school-calendar/events",
        json={
            "command_id": str(uuid4()),
            "title": "Školní akce",
            "starts_at": "2026-09-01T08:00:00+02:00",
            "ends_at": "2026-09-01T09:00:00+02:00",
            "target_group_ids": [data["group"]["id"]],
        },
    )
    assert event.status_code == 201, event.text
    base = f"/api/v1/timetable/calendar-events/{event.json()['id']}/teaching-impact"
    assert student.get(base).status_code == 403
    preview = api.get(base)
    assert preview.status_code == 200, preview.text
    projected = preview.json()
    assert projected["total"] == 1
    assert projected["lessons"][0]["student_ids"] == [str(student.actor_id)]
    assert projected["confirmation_available"] is False
    command = {
        "command_id": str(uuid4()),
        "expected_impact_revision": projected["impact_revision"],
        "lessons": [
            {
                "timetable_entry_id": projected["lessons"][0]["timetable_entry_id"],
                "scheduled_date": projected["lessons"][0]["scheduled_date"],
            }
        ],
        "reason": "Účast na školní akci",
    }
    selection = api.post(
        base + "/preview",
        json={
            key: command[key]
            for key in ("expected_impact_revision", "lessons", "reason")
        },
    )
    assert selection.status_code == 200, selection.text
    assert selection.json()["confirmation_available"] is True
    command["expected_selection_revision"] = selection.json()["selection_revision"]
    schedule_url = "/api/v1/timetable/schedule"
    dates = {"date_from": "2026-09-01", "date_to": "2026-09-02"}
    assert len(student.get(schedule_url, params=dates).json()) == 1
    assert student.post(base + "/apply", json=command).status_code == 403
    stale = command | {"command_id": str(uuid4()), "expected_impact_revision": "0" * 64}
    assert api.post(base + "/apply", json=stale).status_code == 409
    invalid = command | {"command_id": str(uuid4()), "lessons": command["lessons"] * 2}
    stale_selection = api.post(base + "/apply", json=invalid)
    assert stale_selection.status_code == 409
    assert (
        stale_selection.json()["error"]["reason"]
        == "calendar_teaching_impact_selection_stale"
    )
    invalid.pop("expected_selection_revision")
    assert api.post(base + "/apply", json=invalid).status_code == 422
    applied = api.post(base + "/apply", json=command)
    assert applied.status_code == 201, applied.text
    result = applied.json()
    assert result["status"] == "applied"
    assert result["changes"][0]["kind"] == "lesson"
    assert student.get(schedule_url, params=dates).json() == []
    assert api.post(base + "/apply", json=command).json() == result
    event_url = f"/api/v1/school-calendar/events/{event.json()['id']}"
    change = {
        "command_id": str(uuid4()),
        "expected_revision": event.json()["revision"],
        "title": "Školní akce",
        "starts_at": "2026-09-01T10:00:00+02:00",
        "ends_at": "2026-09-01T11:00:00+02:00",
    }
    assert api.patch(event_url, json=change).status_code == 422
    assert [row["id"] for row in api.get(base + "/decisions").json()] == [result["id"]]
    reverted = api.post(
        f"{base}/{result['id']}/revert",
        json={"command_id": str(uuid4()), "reason": "Akce se nekoná"},
    )
    assert reverted.status_code == 200, reverted.text
    assert reverted.json()["status"] == "reverted"
    assert len(student.get(schedule_url, params=dates).json()) == 1
    assert api.get(base + "/decisions").json()[0]["status"] == "reverted"
    updated = api.patch(event_url, json=change)
    assert updated.status_code == 200, updated.text
