from datetime import UTC, datetime, timedelta
from uuid import uuid4

from tests.api.factories.timetable import publish, setup_plan
from tests.api.support.http import post


def test_assignment_lesson_link_materializes_occurrence_and_validates_context(
    api, teacher, student
):
    data = setup_plan(api, teacher, student)
    publish(api, data)
    due_at = (datetime.now(UTC) + timedelta(days=30)).isoformat()
    url = "/api/v1/assignments"
    assignment_payload = {
        "command_id": str(uuid4()),
        "group_id": data["group"]["id"],
        "subject_id": data["subject"]["id"],
        "title": "Domácí úkol",
        "instructions": "Vypracuj příklad.",
        "due_at": due_at,
    }
    created = api.post(url, json=assignment_payload)
    assert created.status_code == 201, created.text
    assignment = created.json()
    endpoint = f"{url}/{assignment['id']}/lesson-link"
    payload = {
        "command_id": str(uuid4()),
        "expected_revision": assignment["revision"],
        "timetable_entry_id": data["entries"][0]["id"],
        "scheduled_date": "2026-09-01",
    }
    assert student.post(endpoint, json=payload).status_code == 403
    linked = api.post(endpoint, json=payload)
    assert linked.status_code == 201, linked.text
    assert linked.json()["timetable_installed"] is True
    assert api.post(endpoint, json=payload).json() == linked.json()
    assert (
        api.get(endpoint).json()["lesson_occurrence_id"]
        == linked.json()["lesson_occurrence_id"]
    )
    assert len(api.get("/api/v1/timetable/lesson-occurrences").json()) == 1

    subject = post(api, "school/subjects", {"code": "CZE", "name": "Čeština"})
    other = api.post(
        url,
        json=assignment_payload
        | {"command_id": str(uuid4()), "subject_id": subject["id"]},
    )
    assert other.status_code == 201, other.text
    other_link = f"{url}/{other.json()['id']}/lesson-link"
    invalid = api.post(
        other_link,
        json=payload
        | {
            "command_id": str(uuid4()),
            "expected_revision": other.json()["revision"],
            "lesson_occurrence_id": linked.json()["lesson_occurrence_id"],
            "timetable_entry_id": None,
            "scheduled_date": None,
        },
    )
    assert invalid.status_code == 422
    assert len(api.get("/api/v1/timetable/lesson-occurrences").json()) == 1
