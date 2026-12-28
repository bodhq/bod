from datetime import UTC, datetime
from uuid import uuid4

import bod_timetable.calendar_event_impact as impact

from tests.api.factories.timetable import publish, setup_plan
from tests.api.modules.timetable.test_calendar_history import export, subscribe
from tests.api.support.http import post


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
    assert projected["total"] == projected["preserved_count"] == 1
    assert projected["outcome"] == "affected"
    assert projected["lessons"][0]["disposition"] == "keep"
    original = export(teacher)
    feed = subscribe(teacher, monkeypatch)
    assert original[0] in feed().text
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
    assert selection.json()["lessons"][0]["disposition"] == "cancel"
    assert selection.json()["cancellation_count"] == 1
    assert selection.json()["preserved_count"] == 0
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
    assert export(teacher) == [*original, "STATUS:CANCELLED"]
    assert original[0] + "\r\n" in feed().text
    assert "STATUS:CANCELLED" in feed().text
    assert api.get("/api/v1/classbook/attendance-records").json() == []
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
    assert export(teacher) == original
    assert "STATUS:CANCELLED" not in feed().text
    assert len(student.get(schedule_url, params=dates).json()) == 1
    assert api.get(base + "/decisions").json()[0]["status"] == "reverted"
    updated = api.patch(event_url, json=change)
    assert updated.status_code == 200, updated.text


def test_changed_substitution_note_requires_new_preview(
    api, teacher, student, monkeypatch, clients
):
    monkeypatch.setattr(impact, "utcnow", lambda: datetime(2026, 8, 1, tzinfo=UTC))
    data = setup_plan(api, teacher, student)
    publish(api, data)
    key = dict(timetable_entry_id=data["entries"][0]["id"], scheduled_date="2026-09-01")
    occurrence = post(api, "timetable/lesson-occurrences", key)
    change = post(
        api,
        "timetable/lesson-changes",
        dict(
            lesson_occurrence_id=occurrence["id"],
            change_type="modified",
            replacement_teacher_id=str(clients("teacher").actor_id),
            note="První",
        ),
    )
    event = post(
        api,
        "school-calendar/events",
        dict(
            command_id=str(uuid4()),
            title="Exkurze",
            starts_at="2026-09-01T08:00:00+02:00",
            ends_at="2026-09-01T09:00:00+02:00",
            target_group_ids=[data["group"]["id"]],
        ),
    )
    base = f"/api/v1/timetable/calendar-events/{event['id']}/teaching-impact"
    preview = api.get(base).json()
    assert preview["lessons"][0]["has_substitution"]
    path = "/api/v1/timetable/lesson-changes/" + change["id"]
    assert api.patch(path, json=dict(note="Změna")).status_code == 200
    payload = dict(
        command_id=str(uuid4()),
        expected_impact_revision=preview["impact_revision"],
        lessons=[key],
        reason="Exkurze",
    )
    assert api.post(base + "/apply", json=payload).status_code == 409
    assert api.get(path).json()["note"] == "Změna"
    assert api.get(base + "/decisions").json() == []


def test_partial_attendance_and_signed_classbook_protect_published_lesson(
    api, teacher, student, clients, monkeypatch
):
    from tests.api.factories.classbook import mark

    monkeypatch.setattr(impact, "utcnow", lambda: datetime(2026, 8, 1, tzinfo=UTC))
    data = setup_plan(api, teacher, student)
    other = clients("student", {"timetable.read"})
    post(
        api,
        "school/class-enrollments",
        dict(
            student_id=str(other.actor_id),
            class_id=data["cls"]["id"],
            valid_from="2026-09-01",
        ),
    )
    partial = post(
        api,
        "school/teaching-groups",
        dict(
            school_year_id=data["year"]["id"], name="Výlet", membership_mode="explicit"
        ),
    )
    post(
        api,
        "school/teaching-group-memberships",
        dict(
            group_id=partial["id"],
            student_id=str(student.actor_id),
            valid_from="2026-09-01",
        ),
    )
    publish(api, data)
    interval = dict(
        starts_at="2026-09-01T08:00:00+02:00", ends_at="2026-09-01T08:45:00+02:00"
    )

    def create_event(group):
        row = post(
            api,
            "school-calendar/events",
            dict(
                command_id=str(uuid4()),
                title="Výlet",
                target_group_ids=[group["id"]],
                **interval,
            ),
        )
        return f"/api/v1/timetable/calendar-events/{row['id']}/teaching-impact"

    key = dict(timetable_entry_id=data["entries"][0]["id"], scheduled_date="2026-09-01")
    half = create_event(partial)
    preview = api.get(half).json()
    lesson = preview["lessons"][0]
    assert lesson["student_ids"] == [str(student.actor_id)]
    assert lesson["unaffected_student_count"] == 1
    assert "calendar_teaching_impact_indirect_group" in lesson["selection_blockers"]
    schedule = "/api/v1/timetable/schedule?date_from=2026-09-01&date_to=2026-09-02"
    before = other.get(schedule).json()
    assert len(before) == 1

    def apply(path, revision):
        return api.post(
            path + "/apply",
            json=dict(
                command_id=str(uuid4()),
                expected_impact_revision=revision,
                lessons=[key],
                reason="Výlet",
            ),
        )

    assert apply(half, preview["impact_revision"]).status_code == 422
    assert other.get(schedule).json() == before
    full = create_event(data["group"])
    occurrence = post(api, "timetable/lesson-occurrences", key)
    revision = api.get(full).json()["impact_revision"]
    entry = post(
        teacher,
        "classbook/lessons",
        dict(
            lesson_occurrence_id=occurrence["id"],
            group_id=data["group"]["id"],
            subject_id=data["subject"]["id"],
            actual_teacher_id=str(teacher.actor_id),
            topic="Matematika",
            **interval,
        ),
    )
    assert mark(teacher, entry, student).status_code == 200
    assert (
        teacher.post(
            "/api/v1/classbook/classbook-entries/" + entry["id"] + "/sign"
        ).status_code
        == 200
    )
    assert apply(full, revision).status_code == 409
    updated = api.get(full).json()
    assert (
        "calendar_teaching_impact_classbook_conflict"
        in updated["lessons"][0]["selection_blockers"]
    )
    assert apply(full, updated["impact_revision"]).status_code == 422
    assert len(other.get(schedule).json()) == 1
    assert len(api.get("/api/v1/classbook/attendance-records").json()) == 1
