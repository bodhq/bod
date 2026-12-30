from datetime import UTC, datetime
from uuid import uuid4

import pytest
from bod_calendar import registration
from bod_calendar.routes import registration as routes

from tests.api.factories.timetable import setup_plan
from tests.api.support.http import post


def command(**values):
    return {"command_id": str(uuid4()), **values}


@pytest.mark.postgres
def test_published_event_registration_and_cancellation(
    api, clients, teacher, monkeypatch
):
    for module in (routes, registration):
        monkeypatch.setattr(module, "utcnow", lambda: datetime(2026, 9, 1, tzinfo=UTC))
    student = clients("student", {"calendar.read"})
    plan = setup_plan(api, teacher, student)
    groups = [plan["group"]["id"]]
    event = post(
        api,
        "school-calendar/events",
        command(
            title="Výlet",
            starts_at="2026-10-01T10:00:00+02:00",
            ends_at="2026-10-01T12:00:00+02:00",
            target_group_ids=groups,
            publish=False,
        ),
    )
    path = "/api/v1/school-calendar/events/" + event["id"]
    settings = path + "/registration-settings"
    created = api.post(
        settings, json=command(capacity=1, expected_revision=event["revision"])
    )
    assert created.status_code == 201, created.text
    updated = api.patch(
        settings, json=command(capacity=2, expected_revision=created.json()["revision"])
    )
    assert updated.is_success, updated.text
    assert api.get(settings).json()["capacity"] == 2
    preview = api.post(path + "/audience-preview", json={"target_group_ids": groups})
    assert preview.is_success, preview.text
    audience = preview.json()
    assert str(student.actor_id) in audience["recipient_ids"]
    published = api.post(
        path + "/publish",
        json=command(
            expected_revision=audience["event_revision"],
            audience_revision=audience["audience_revision"],
        ),
    )
    assert published.is_success, published.text
    assert student.get(
        "/api/v1/school-calendar/events",
        params={"date_from": "2026-10-01T00:00:00Z", "date_to": "2026-10-02T00:00:00Z"},
    ).is_success
    join = path + "/registration"
    roster = path + "/registration-participants"
    for cancel_by_teacher in (False, True):
        response = student.post(join, json=command())
        assert response.is_success, response.text
        assert student.get(join).is_success
        assert api.get(roster).is_success
        assert student.get(roster).status_code == 403
        cancelled = (
            api.post(f"{roster}/{student.actor_id}/cancel", json=command())
            if cancel_by_teacher
            else student.post(join + "/cancel", json=command())
        )
        assert cancelled.is_success, cancelled.text
