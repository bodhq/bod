import json
from datetime import UTC, date, datetime, timedelta
from uuid import uuid4

from bod_assignments.activities import router as activity_router

from tests.api.factories.authorization import scoped_client
from tests.api.factories.timetable import publish, setup_plan
from tests.api.support.http import post


def command(row):
    return {"command_id": str(uuid4()), "expected_revision": row["revision"]}


def activity(author, data):
    return post(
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


def test_lesson_contexts_are_readable_without_planning_catalogs(
    api, clients, student, monkeypatch, engine
):
    monkeypatch.setattr(activity_router, "school_today", lambda repo: date(2026, 9, 1))
    author = scoped_client(
        clients,
        engine,
        "context_author",
        "teacher",
        {"activities.write", "forms.write", "assignments.write"},
    )
    data = setup_plan(api, author, student)
    publish(api, data)
    version = activity(author, data)
    path = "/api/v1/activities/versions/" + version["id"] + "/context"
    assert author.get(path).json() is None
    linked = post(
        author,
        "activities/versions/" + version["id"] + "/context",
        command(version)
        | {
            "timetable_entry_id": data["entries"][0]["id"],
            "scheduled_date": "2026-09-01",
        },
    )
    lesson = linked["lesson"]
    assert lesson["group_name"] == "1.A"
    assert lesson["subject_name"] == "Matematika"
    assert lesson["scheduled_date"] == "2026-09-01"
    assert lesson["can_open"] is False
    assert lesson["open_target"] is None
    assert author.get(path).json()["lesson"] == lesson
    assert author.get("/api/v1/timetable/teaching-assignments").status_code == 403
    form = post(
        author,
        "forms",
        {
            "command_id": str(uuid4()),
            "title": "Účast",
            "fields": [{"id": "attend", "label": "Účast", "type": "boolean"}],
            "recipient_ids": [str(student.actor_id)],
            "due_at": (datetime.now(UTC) + timedelta(days=30)).isoformat(),
        },
    )
    assert (
        author.get("/api/v1/forms/versions/" + form["id"] + "/context").json() is None
    )
    form_link = post(
        author,
        "forms/versions/" + form["id"] + "/context",
        command(form)
        | {
            "lesson_occurrence_id": linked["lesson_occurrence_id"],
        },
    )
    assert form_link["lesson"]["subject_name"] == "Matematika"
    assignment = post(
        author,
        "assignments",
        {
            "command_id": str(uuid4()),
            "group_id": data["group"]["id"],
            "subject_id": data["subject"]["id"],
            "title": "Procvičení",
            "instructions": "Vyřeš příklady.",
            "due_at": (datetime.now(UTC) + timedelta(days=30)).isoformat(),
        },
    )
    assignment_link = post(
        author,
        "assignments/" + assignment["id"] + "/lesson-link",
        command(assignment)
        | {
            "lesson_occurrence_id": linked["lesson_occurrence_id"],
        },
    )
    assert assignment_link["lesson"]["group_name"] == "1.A"
    assert (
        author.get("/api/v1/assignments/" + assignment["id"] + "/lesson-link").json()[
            "lesson"
        ]
        == lesson
    )


def test_revoked_channel_access_hides_labels_in_read_and_command_replay(
    api, clients, student, monkeypatch
):
    monkeypatch.setattr(activity_router, "school_today", lambda repo: date(2026, 9, 1))
    author = clients("teacher", {"activities.write", "communication.use"})
    data = setup_plan(api, author, student)
    team = post(
        api,
        "communication/teams",
        {
            "command_id": str(uuid4()),
            "name": "Soukromý projekt",
            "kind": "project",
            "member_ids": [str(author.actor_id)],
        },
    )
    channel = post(
        api,
        "communication/teams/" + team["id"] + "/channels",
        {
            "command_id": str(uuid4()),
            "name": "Citlivý název kanálu",
        },
    )
    version = activity(author, data)
    path = "/api/v1/activities/versions/" + version["id"] + "/context"
    payload = command(version) | {"channel_id": channel["id"]}
    response = author.post(path, json=payload)
    assert response.status_code == 201, response.text
    projection = response.json()["channel"]
    assert projection["channel_name"] == channel["name"]
    assert projection["team_name"] == team["name"]
    target = projection["open_target"]
    assert author.get(target["api_path"]).status_code == 200
    response = api.post(
        "/api/v1/communication/teams/"
        + team["id"]
        + "/channels/"
        + channel["id"]
        + "/permissions",
        json={
            "command_id": str(uuid4()),
            "user_id": str(author.actor_id),
            "can_read": False,
            "can_write": False,
            "can_moderate": False,
        },
    )
    assert response.status_code == 200, response.text
    for response in (author.get(path), author.post(path, json=payload)):
        assert response.status_code in {200, 201}, response.text
        body = response.json()
        assert body["channel"] is None
        assert body["channel_id"] is None
        assert body["context_blockers"] == ["channel_unavailable"]
        assert channel["name"] not in json.dumps(body, ensure_ascii=False)
        assert team["name"] not in json.dumps(body, ensure_ascii=False)


def test_reference_sources_destinations_and_cards_recheck_permission(
    api, clients, engine
):
    from bod_core.access.models import RolePermission
    from sqlalchemy import delete
    from sqlmodel import Session

    author = clients("teacher", {"grading.write", "communication.use"})
    pupil = clients("student", {"grading.read", "communication.use"})
    data = setup_plan(api, author, pupil)
    api.patch(
        "/api/v1/admin/users/" + str(pupil.actor_id),
        json={"first_name": "Jan", "last_name": "Novák"},
    )
    grade = post(
        author,
        "grading/grades",
        {
            "command_id": str(uuid4()),
            "group_id": data["group"]["id"],
            "subject_id": data["subject"]["id"],
            "student_id": str(pupil.actor_id),
            "period_from": "2026-09-01",
            "period_to": "2027-07-01",
            "graded_on": "2026-09-01",
            "scale": ["1", "2"],
            "value": "1",
        },
    )
    response = author.post(
        "/api/v1/grading/grades/" + grade["id"] + "/publish", json=command(grade)
    )
    assert response.status_code == 200, response.text
    conversation = post(
        author,
        "communication/conversations",
        {
            "command_id": str(uuid4()),
            "kind": "direct",
            "member_ids": [str(pupil.actor_id)],
        },
    )
    request = {"source_type": "student_grades", "source_id": grade["id"]}
    page = pupil.get(
        "/api/v1/communication/references/sources",
        params={"source_type": "student_grades"},
    )
    assert page.status_code == 200, page.text
    source = page.json()["sources"][0]
    assert source["display_title"] == "Jan Novák"
    assert source["context"]["subject_name"] == "Matematika"
    assert source["context"]["value"] == "1"
    assert source["context"]["weight"] > 0
    assert isinstance(source["context"]["included_in_average"], bool)
    assert pupil.get(source["open_target"]["api_path"]).status_code == 200
    destinations = author.get(
        "/api/v1/communication/references/destinations", params=request
    )
    assert destinations.status_code == 200, destinations.text
    destination = destinations.json()["conversations"][0]
    assert destination["display_title"] == "Jan Novák"
    assert {row["id"] for row in destination["participants"]} == {
        str(author.actor_id),
        str(pupil.actor_id),
    }
    preview = author.post(
        "/api/v1/communication/references/preview",
        json=request | {"conversation_id": conversation["id"]},
    )
    assert preview.json()["display_title"] == "Jan Novák"
    assert preview.json()["sharing_available"] is True
    reference = post(
        author,
        "communication/references",
        request
        | {
            "conversation_id": conversation["id"],
            "command_id": str(uuid4()),
        },
    )
    path = "/api/v1/communication/references/cards"
    query = {"message_ids": reference["message_id"]}
    card = pupil.get(path, params=query).json()[0]
    assert card["display_title"] == "Jan Novák"
    assert card["context"]["subject_name"] == "Matematika"
    with Session(engine) as db:
        db.execute(
            delete(RolePermission).where(
                RolePermission.role_code == "student",
                RolePermission.permission_code == "grading.read",
            )
        )
        db.commit()
    unavailable = pupil.get(path, params=query).json()[0]
    assert unavailable["available"] is False
    assert unavailable["display_title"] is None
    assert unavailable["context"] is None
    assert pupil.get(source["open_target"]["api_path"]).status_code == 404
    message = post(
        author,
        "communication/conversations/" + conversation["id"] + "/messages",
        {
            "command_id": str(uuid4()),
            "body": "Běžná zpráva",
        },
    )
    response = author.get(
        "/api/v1/communication/system-posts/messages/" + message["id"] + "/reference"
    )
    assert response.status_code == 200, response.text
    assert response.json() is None
