"""K24. One command moves the lesson, its draft and the room occupancy."""

from datetime import UTC, datetime
from uuid import uuid4

import pytest
from bod_classbook import invariants
from bod_core.domain.service import instant

from tests.api.factories.timetable import BASE, publish, setup_plan
from tests.api.support.http import post


@pytest.mark.parametrize(
    "engine",
    ["sqlite", pytest.param("fresh", marks=pytest.mark.postgres)],
    indirect=True,
)
def test_room_change_replay_keeps_classbook_and_bookings_in_sync(
    api, teacher, student, monkeypatch
):
    monkeypatch.setattr(invariants, "utcnow", lambda: datetime(2026, 8, 31, tzinfo=UTC))
    data = setup_plan(api, teacher, student)
    post(api, "rooms/room-types", dict(code="STD", name="Třída"))
    resources = {}
    for code in ("A1", "B2"):
        room = post(api, "rooms", dict(code=code, room_type_code="STD", capacity=30))
        resources[room["id"]] = post(
            api,
            "reservations/resources",
            dict(command_id=str(uuid4()), name=code, kind="room", room_id=room["id"]),
        )["id"]
    old, new = resources
    entry = data["entries"][0]
    saved = api.patch(
        BASE + "/timetable-entries/" + entry["id"],
        json=dict(expected_state=entry, room_id=old),
    )
    assert saved.status_code == 200, saved.text
    publish(api, data)
    occurrence = post(
        api,
        "timetable/lesson-occurrences",
        dict(timetable_entry_id=entry["id"], scheduled_date="2026-09-01"),
    )
    period = dict(
        starts_at="2026-09-01T08:00:00+02:00", ends_at="2026-09-01T08:45:00+02:00"
    )
    lesson = post(
        teacher,
        "classbook/lessons",
        dict(
            **period,
            group_id=data["group"]["id"],
            subject_id=data["subject"]["id"],
            actual_teacher_id=str(teacher.actor_id),
            actual_room_id=old,
            lesson_occurrence_id=occurrence["id"],
            topic="Test",
        ),
    )
    changes = BASE + "/lesson-changes"
    bookings = "/api/v1/reservations/resources/"

    def verify(expected):
        book = teacher.get("/api/v1/classbook/lessons/" + lesson["id"])
        assert book.status_code == 200, book.text
        actual = book.json()["lesson"]
        assert actual["status"] == "draft" and actual["topic"] == "Test"
        assert actual["actual_room_id"] == expected
        assert actual["actual_teacher_id"] == str(teacher.actor_id)
        for viewer in (student, teacher):
            response = viewer.get(
                BASE + "/schedule",
                params=dict(date_from="2026-09-01", date_to="2026-09-02"),
            )
            assert response.status_code == 200, response.text
            (row,) = response.json()
            assert (
                row["lesson_occurrence_id"]
                == actual["lesson_occurrence_id"]
                == occurrence["id"]
            )
            assert (
                row["room_id"] == expected
                and row["teacher_id"] == actual["actual_teacher_id"]
            )
            for field, value in period.items():
                assert (
                    datetime.fromisoformat(row[field])
                    == instant(datetime.fromisoformat(actual[field]))
                    == datetime.fromisoformat(value)
                )
        for room_id, resource_id in resources.items():
            reply = api.get(bookings + resource_id + "/availability", params=period)
            assert reply.status_code == 200, reply.text
            result = reply.json()
            assert result["verified"] and result["available"] == (room_id != expected)
            assert ("teaching_occupancy" in result["reasons"]) == (room_id == expected)
        available = api.get(bookings + "available", params=period).json()
        assert {item["room_id"] for item in available} == set(resources) - {expected}
        return actual

    original = verify(old)
    selection = dict(
        changes=[
            dict(
                lesson_occurrence_id=occurrence["id"],
                change_type="modified",
                room_changed=True,
                replacement_room_id=new,
            )
        ]
    )
    preview = api.post(changes + "/preview", json=selection)
    assert preview.status_code == 200, preview.text
    plan = preview.json()
    assert (
        plan["can_apply"] and plan["agenda_impacts"][0]["disposition"] == "update_draft"
    )
    assert verify(old) == original
    payload = dict(
        **selection, command_id=str(uuid4()), expected_revision=plan["revision"]
    )
    moved = api.post(changes + "/batch-command", json=payload)
    assert moved.status_code == 200, moved.text
    after = verify(new)
    assert api.post(changes + "/batch-command", json=payload).json() == moved.json()
    assert verify(new) == after
    assert len(api.get(changes).json()) == 1
