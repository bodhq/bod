from datetime import UTC, datetime
from uuid import uuid4

import bod_timetable.calendar_event_impact as impact

from tests.api.factories.timetable import publish, setup_plan
from tests.api.modules.timetable.test_calendar_history import (
    export,
    subscribe,
    teaching,
)
from tests.api.support.http import post


def test_event_impact_cancel_and_revert_teaching(
    api, teacher, student, monkeypatch, clients
):
    clients("student", {"profile.self.read"})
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
    missing = api.post(base + "/apply", json=command)
    assert missing.status_code == 409, missing.text
    assert (
        missing.json()["error"]["reason"] == "calendar_teaching_impact_selection_stale"
    )
    command["expected_selection_revision"] = selection.json()["selection_revision"]
    schedule_url = "/api/v1/timetable/schedule"
    dates = {"date_from": "2026-09-01", "date_to": "2026-09-02"}
    week = {"date_from": "2026-08-31", "date_to": "2026-09-07"}

    def verify_views(status, changes):
        for period in (dates, week):
            lessons = student.get(schedule_url, params=period).json()
            assert len(lessons) == int(status == "current")
            assert teaching(teacher, period) == [status]
        response = student.get("/api/v1/notifications")
        assert response.status_code == 200
        assert [
            row["parameters"]["change_type"]
            for row in response.json()["items"]
            if row["event_type"] == "timetable.lesson_changed"
        ] == changes
        records = api.get("/api/v1/timetable/lesson-changes").json()
        assert [row["change_type"] for row in records] == (
            ["cancelled"] if status == "cancelled" else []
        )

    verify_views("current", [])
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
    verify_views("cancelled", ["cancelled"])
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
    verify_views("current", [None, "cancelled"])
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


def test_information_cannot_cancel_and_saturday_only_previews_source(
    api, teacher, student, monkeypatch
):
    monkeypatch.setattr(impact, "utcnow", lambda: datetime(2026, 8, 1, tzinfo=UTC))
    data = setup_plan(api, teacher, student)
    publish(api, data)
    events = "/api/v1/school-calendar/events"
    command = {
        "command_id": str(uuid4()),
        "title": "Informace o exkurzi",
        "starts_at": "2026-09-01T08:00:00+02:00",
        "ends_at": "2026-09-01T09:00:00+02:00",
        "target_group_ids": [data["group"]["id"]],
        "teaching": {
            "mode": "information",
            "activity": "excursion",
            "escort_ids": [str(teacher.actor_id)],
        },
    }
    created = api.post(events, json=command)
    assert created.status_code == 201, created.text
    event = created.json()
    assert "escort_ids" not in event["teaching"]
    path = f"/api/v1/timetable/calendar-events/{event['id']}/teaching-impact"
    preview = api.get(path).json()
    assert preview["activity"] == "excursion"
    assert preview["escort_ids"] == [str(teacher.actor_id)]
    lesson = preview["lessons"][0]
    assert lesson["escort_conflict"] and lesson["class_id"] == data["cls"]["id"]
    assert (
        "calendar_teaching_impact_no_cancellation" in preview["confirmation_blockers"]
    )
    response = api.post(
        path + "/apply",
        json={
            "command_id": str(uuid4()),
            "expected_impact_revision": preview["impact_revision"],
            "lessons": [
                {k: lesson[k] for k in ("timetable_entry_id", "scheduled_date")}
            ],
            "reason": "Informace",
        },
    )
    assert response.status_code == 422, response.text
    edited = api.patch(
        f"{events}/{event['id']}",
        json={
            "command_id": str(uuid4()),
            "expected_revision": event["revision"],
            "title": "Nový název",
            "starts_at": command["starts_at"],
            "ends_at": command["ends_at"],
        },
    )
    assert edited.status_code == 200, edited.text
    assert edited.json()["teaching"] == event["teaching"]
    assert api.get(path).json()["escort_ids"] == [str(teacher.actor_id)]
    saturday = command | {
        "command_id": str(uuid4()),
        "starts_at": "2026-09-05T08:00:00+02:00",
        "ends_at": "2026-09-05T09:00:00+02:00",
        "teaching": {"mode": "extra_day"},
    }
    assert api.post(events, json=saturday).status_code == 422
    for day in ("2024-01-01", "2027-07-01"):
        saturday["teaching"]["source_date"] = day
        invalid = api.post(events, json=saturday)
        assert invalid.status_code == 422, invalid.text
        assert (
            invalid.json()["error"]["reason"]
            == "calendar_source_date_outside_school_year"
        )
    saturday["teaching"]["source_date"] = "2026-09-01"
    result = api.post(events, json=saturday)
    assert result.status_code == 201, result.text
    target = f"/api/v1/timetable/calendar-events/{result.json()['id']}/teaching-impact"
    projected = api.get(target).json()
    assert projected["total"] == projected["extra_total"] == 0
    assert projected["source_total"] == 1
    source = projected["source_lessons"][0]
    assert source["timetable_version_id"] == data["version"]["id"]
    assert source["timetable_entry_id"] == lesson["timetable_entry_id"]
    assert source["scheduled_date"] == "2026-09-01"
    assert (
        len(
            student.get(
                "/api/v1/timetable/schedule",
                params={"date_from": "2026-09-01", "date_to": "2026-09-07"},
            ).json()
        )
        == 1
    )

    assert projected["outcome"] == "no_lessons"


def test_missing_source_coverage_is_not_zero_impact(api, teacher, student):
    data = setup_plan(api, teacher, student)
    changed = api.patch(
        "/api/v1/timetable/timetable-versions/" + data["version"]["id"],
        json={"valid_from": "2026-09-02"},
    )
    assert changed.status_code == 200, changed.text
    publish(api, data)
    event = post(
        api,
        "school-calendar/events",
        {
            "command_id": str(uuid4()),
            "title": "Sobotní výuka",
            "target_group_ids": [data["group"]["id"]],
            "starts_at": "2026-09-05T08:00:00+02:00",
            "ends_at": "2026-09-05T09:00:00+02:00",
            "teaching": {"mode": "extra_day", "source_date": "2026-09-01"},
        },
    )
    target = f"/api/v1/timetable/calendar-events/{event['id']}/teaching-impact"
    missing = api.get(target).json()
    assert missing["outcome"] == "unavailable"
    assert missing["source_total"] == 0
    assert missing["timetable_coverage"] == "incomplete"
    assert missing["uncovered_group_ids"] == [data["group"]["id"]]


def test_apply_cannot_switch_to_another_valid_lesson(
    api, teacher, student, monkeypatch
):
    monkeypatch.setattr(impact, "utcnow", lambda: datetime(2026, 8, 1, tzinfo=UTC))
    data = setup_plan(api, teacher, student)
    publish(api, data)
    event = post(
        api,
        "school-calendar/events",
        {
            "command_id": str(uuid4()),
            "title": "Kurz",
            "target_group_ids": [data["group"]["id"]],
            "starts_at": "2027-01-05T07:00:00+01:00",
            "ends_at": "2027-01-12T10:00:00+01:00",
        },
    )
    base = f"/api/v1/timetable/calendar-events/{event['id']}/teaching-impact"
    preview = api.get(base).json()
    first, second = [
        {k: row[k] for k in ("timetable_entry_id", "scheduled_date")}
        for row in preview["lessons"]
    ]
    request = dict(
        expected_impact_revision=preview["impact_revision"],
        lessons=[first],
        reason="Kurz",
    )
    selected = api.post(base + "/preview", json=request).json()
    assert selected["confirmation_available"]
    for token in ({}, {"expected_selection_revision": selected["selection_revision"]}):
        changed = api.post(
            base + "/apply",
            json=request | token | dict(command_id=str(uuid4()), lessons=[second]),
        )
        assert changed.status_code == 409, changed.text
        assert (
            changed.json()["error"]["reason"]
            == "calendar_teaching_impact_selection_stale"
        )
    assert api.get(base).json()["impact_revision"] == preview["impact_revision"]
    assert api.get("/api/v1/timetable/lesson-changes").json() == []
