from datetime import UTC, datetime
from uuid import uuid4

import bod_calendar.routes.series as series

from tests.api.factories.timetable import setup_plan


def test_calendar_event_and_series_enforce_scope_and_idempotency(
    api, teacher, student, monkeypatch
):
    monkeypatch.setattr(series, "utcnow", lambda: datetime(2026, 1, 1, tzinfo=UTC))
    plan = setup_plan(api, teacher, student)
    url = "/api/v1/school-calendar/events"
    event_payload = {
        "command_id": str(uuid4()),
        "title": "Školní akce",
        "starts_at": "2026-10-01T08:00:00+02:00",
        "ends_at": "2026-10-01T09:00:00+02:00",
        "target_group_ids": [plan["group"]["id"]],
        "publish": False,
    }
    assert student.post(url, json=event_payload).status_code == 403
    created = api.post(url, json=event_payload)
    assert created.status_code == 201, created.text
    event = created.json()
    assert event["status"] == "draft"
    assert api.post(url, json=event_payload).json() == event
    assert api.post(url, json=event_payload | {"title": "Jiná akce"}).status_code == 409

    series_url = f"{url}/{event['id']}/series"
    payload = {
        "command_id": str(uuid4()),
        "starts_at": "2026-10-08T08:00:00+02:00",
        "ends_at": "2026-10-08T09:00:00+02:00",
        "repeat_count": 3,
        "excluded_dates": ["2026-10-15"],
    }
    assert student.post(series_url, json=payload).status_code == 403
    created_series = api.post(series_url, json=payload)
    assert created_series.status_code == 201, created_series.text
    assert created_series.json()["excluded_dates"] == ["2026-10-15"]
    assert api.post(series_url, json=payload).json() == created_series.json()
    listing = api.get(series_url)
    assert listing.status_code == 200
    assert [item["id"] for item in listing.json()] == [created_series.json()["id"]]
    invalid = payload | {
        "command_id": str(uuid4()),
        "excluded_dates": ["2026-10-16"],
    }
    assert api.post(series_url, json=invalid).status_code in {400, 409, 422}
    assert len(api.get(series_url).json()) == 1
