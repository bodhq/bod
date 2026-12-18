from datetime import UTC, date, datetime, timedelta
from uuid import uuid4

import pytest
from bod_assignments.activities import router as activity_router

from tests.api.factories.timetable import setup_plan
from tests.api.support.http import post


@pytest.fixture
def completed_activity(api, clients, monkeypatch):
    monkeypatch.setattr(activity_router, "school_today", lambda repo: date(2026, 9, 1))
    author = clients("teacher", {"activities.write", "grading.write"})
    pupil = clients("student", {"activities.read", "activities.respond"})
    data = setup_plan(api, author, pupil)
    person = api.get("/api/v1/people/" + str(pupil.actor_id)).json()
    response = api.put(
        "/api/v1/people/" + str(pupil.actor_id),
        json={
            "command_id": str(uuid4()),
            "expected_revision": person["revision"],
            "first_name": "Jan",
            "last_name": "Novák",
        },
    )
    assert response.status_code == 200, response.text
    version = post(
        author,
        "activities/versions",
        {
            "command_id": str(uuid4()),
            "group_id": data["group"]["id"],
            "subject_id": data["subject"]["id"],
            "title": "Rovnice",
            "due_at": (datetime.now(UTC) + timedelta(days=30)).isoformat(),
            "questions": [
                {
                    "id": "first",
                    "prompt": "1 + 1?",
                    "options": ["2", "3"],
                    "correct_option": "2",
                }
            ],
        },
    )
    path = "/api/v1/activities/versions/" + version["id"]
    assert (
        author.post(
            path + "/publish",
            json={
                "command_id": str(uuid4()),
                "expected_revision": version["revision"],
            },
        ).status_code
        == 200
    )
    attempt = post(
        pupil,
        "activities/versions/" + version["id"] + "/attempts",
        {"command_id": str(uuid4())},
    )
    attempt_path = "/api/v1/activities/attempts/" + attempt["id"]
    response = pupil.post(
        attempt_path + "/save",
        json={
            "command_id": str(uuid4()),
            "expected_revision": attempt["revision"],
            "answers": {"first": "2"},
        },
    )
    assert response.status_code == 200, response.text
    saved = response.json()
    response = pupil.post(
        attempt_path + "/submit",
        json={
            "command_id": str(uuid4()),
            "expected_revision": saved["revision"],
        },
    )
    assert response.status_code == 200, response.text
    return author, pupil, data, version, response.json()
