from datetime import UTC, datetime
from uuid import uuid4

import bod_timetable.routes.extra_lessons as extra_lessons
import pytest

from tests.api.factories.timetable import publish, setup_plan
from tests.api.support.http import post


@pytest.fixture
def lesson_setup(api, teacher, student, monkeypatch):
    monkeypatch.setattr(
        extra_lessons, "utcnow", lambda: datetime(2026, 8, 1, tzinfo=UTC)
    )
    data = setup_plan(api, teacher, student)
    publish(api, data)
    url = f"/api/v1/timetable/teaching-plans/{data['plan']['id']}/cycle"
    data["revision"] = api.get(url).json()["revision"]
    return data


def proposal(data, teacher):
    return {
        "command_id": str(uuid4()),
        "expected_revision": data["revision"],
        "group_id": data["group"]["id"],
        "subject_id": data["subject"]["id"],
        "teacher_id": str(teacher.actor_id),
        "starts_at": "2026-09-10T12:00:00+02:00",
        "ends_at": "2026-09-10T12:45:00+02:00",
        "note": "Mimořádná výuka",
    }


def test_extra_lesson_publish_cancel_and_replay(api, teacher, student, lesson_setup):
    base = "/api/v1/timetable/extra-lesson-requests"
    payload = proposal(lesson_setup, teacher)
    assert student.post(base, json=payload).status_code == 403
    created = api.post(base, json=payload)
    assert created.status_code == 201, created.text
    context = created.json()
    assert context["request"]["status"] == "proposed"
    assert context["findings"] == []
    assert api.post(base, json=payload).json() == context
    identifier = context["request"]["id"]
    assert student.get(f"{base}/{identifier}/context").status_code == 403
    action = {
        "command_id": str(uuid4()),
        "expected_revision": context["revision"],
        "decision": "publish",
    }
    assert student.post(f"{base}/{identifier}/decision", json=action).status_code == 403
    published = api.post(f"{base}/{identifier}/decision", json=action)
    assert published.status_code == 200, published.text
    assert published.json()["status"] == "published"
    assert (
        api.post(f"{base}/{identifier}/decision", json=action).json()
        == published.json()
    )
    public = "/api/v1/timetable/extra-lessons"
    dates = {"date_from": "2026-09-10", "date_to": "2026-09-11"}
    visible = student.get(public, params=dates)
    assert visible.status_code == 200
    assert [row["id"] for row in visible.json()] == [identifier]
    refreshed = api.get(f"{base}/{identifier}/context").json()
    assert [item["decision"] for item in refreshed["history"]] == ["publish"]
    cancelled = api.post(
        f"{base}/{identifier}/decision",
        json={
            "command_id": str(uuid4()),
            "expected_revision": refreshed["revision"],
            "decision": "cancel",
            "note": "Změna plánu",
        },
    )
    assert cancelled.status_code == 200, cancelled.text
    assert cancelled.json()["status"] == "cancelled"
    assert student.get(public, params=dates).json() == []
    context = api.get(f"{base}/{identifier}/context").json()
    assert {item["decision"] for item in context["history"]} == {"publish", "cancel"}


@pytest.mark.parametrize("case", ["past", "different_day", "outside_year"])
def test_extra_lesson_rejects_invalid_time_without_creating_request(
    api, teacher, lesson_setup, case
):
    base = "/api/v1/timetable/extra-lesson-requests"
    payload = proposal(lesson_setup, teacher)
    if case == "past":
        payload["starts_at"] = "2026-07-01T10:00:00+02:00"
        payload["ends_at"] = "2026-07-01T11:00:00+02:00"
    elif case == "different_day":
        payload["starts_at"] = "2026-09-10T23:30:00+02:00"
        payload["ends_at"] = "2026-09-11T00:30:00+02:00"
    else:
        payload["starts_at"] = "2028-01-01T10:00:00+01:00"
        payload["ends_at"] = "2028-01-01T11:00:00+01:00"
    response = api.post(base, json=payload)
    assert response.status_code in {409, 422}, response.text
    assert api.get(base).json() == []


def test_extra_lesson_collision_blocks_publishing(api, teacher, lesson_setup):
    base = "/api/v1/timetable/extra-lesson-requests"
    payload = proposal(lesson_setup, teacher) | {
        "starts_at": "2026-09-01T08:00:00+02:00",
        "ends_at": "2026-09-01T08:45:00+02:00",
    }
    created = api.post(base, json=payload)
    assert created.status_code == 201, created.text
    context = created.json()
    assert any(item["code"] == "teacher_collision" for item in context["findings"])
    identifier = context["request"]["id"]
    result = api.post(
        f"{base}/{identifier}/decision",
        json={
            "command_id": str(uuid4()),
            "expected_revision": context["revision"],
            "decision": "publish",
        },
    )
    assert result.status_code == 409, result.text
    assert (
        api.get(f"{base}/{identifier}/context").json()["request"]["status"]
        == "proposed"
    )


def test_teacher_teaching_context_is_scoped_and_paginated(
    api, teacher, student, clients, lesson_setup
):
    url = "/api/v1/timetable/my-teaching-context"
    params = {"date_from": "2026-09-01", "date_to": "2026-09-23", "limit": 2}
    assert student.get(url, params=params).status_code == 403
    response = teacher.get(url, params=params)
    assert response.status_code == 200, response.text
    context = response.json()
    assert context["total"] == 4
    assert len(context["lessons"]) == 2
    assert all(row["teacher_id"] == str(teacher.actor_id) for row in context["lessons"])
    next_page = teacher.get(url, params=params | {"offset": 2}).json()
    assert next_page["total"] == 4
    assert len(next_page["lessons"]) == 2
    assert {row["scheduled_date"] for row in context["lessons"]}.isdisjoint(
        {row["scheduled_date"] for row in next_page["lessons"]}
    )
    other_teacher = clients("teacher", {"timetable.read"})
    assert other_teacher.get(url, params=params).json()["lessons"] == []
    assert (
        teacher.get(
            url, params={"date_from": "2026-09-01", "date_to": "2027-01-01"}
        ).status_code
        == 422
    )


def test_teacher_change_request_can_be_reviewed_without_leaking_to_other_teachers(
    api, teacher, student, clients, lesson_setup
):
    occurrence = post(
        api,
        "timetable/lesson-occurrences",
        {
            "timetable_entry_id": lesson_setup["entries"][0]["id"],
            "scheduled_date": "2026-09-01",
        },
    )
    other_teacher = clients("teacher", {"timetable.read"})
    cycle = f"/api/v1/timetable/teaching-plans/{lesson_setup['plan']['id']}/cycle"
    revision = api.get(cycle).json()["revision"]
    url = "/api/v1/timetable/change-requests"
    payload = {
        "command_id": str(uuid4()),
        "expected_revision": revision,
        "reason": "Žádost o zrušení hodiny",
        "changes": [
            {"lesson_occurrence_id": occurrence["id"], "change_type": "cancelled"}
        ],
    }
    assert student.post(url, json=payload).status_code == 403
    assert other_teacher.post(url, json=payload).status_code == 403
    created = teacher.post(url, json=payload)
    assert created.status_code == 201, created.text
    request = created.json()
    assert request["status"] == "proposed"
    assert teacher.post(url, json=payload).json() == request
    assert [row["id"] for row in teacher.get(url).json()] == [request["id"]]
    assert other_teacher.get(url).json() == []
    decision = {
        "command_id": str(uuid4()),
        "expected_revision": api.get(cycle).json()["revision"],
        "decision": "reject",
        "note": "Výuka se uskuteční",
    }
    endpoint = f"{url}/{request['id']}/decide"
    assert other_teacher.post(endpoint, json=decision).status_code == 403
    rejected = api.post(endpoint, json=decision)
    assert rejected.status_code == 200, rejected.text
    assert rejected.json()["status"] == "rejected"
    assert api.post(endpoint, json=decision).json() == rejected.json()
    assert teacher.get(url).json()[0]["status"] == "rejected"


def test_substitution_recommendations_respect_scope_and_do_not_change_schedule(
    api, teacher, student, clients, lesson_setup
):
    replacement = clients("teacher", {"timetable.read"})
    occurrence = post(
        api,
        "timetable/lesson-occurrences",
        {
            "timetable_entry_id": lesson_setup["entries"][0]["id"],
            "scheduled_date": "2026-09-01",
        },
    )
    url = "/api/v1/timetable/substitution-recommendations"
    payload = {"lesson_occurrence_id": occurrence["id"], "replace": "teacher"}
    assert student.post(url, json=payload).status_code == 403
    assert teacher.post(url, json=payload).status_code == 403
    recommended = api.post(url, json=payload)
    assert recommended.status_code == 200, recommended.text
    body = recommended.json()
    assert body["evaluated_candidates"] >= 1
    assert any(
        item["change"]["replacement_teacher_id"] == str(replacement.actor_id)
        for item in body["candidates"]
    )
    post(api, "rooms/room-types", {"code": "STD", "name": "Třída"})
    room = post(api, "rooms", {"code": "A101", "room_type_code": "STD", "capacity": 10})
    blocked = post(api, "rooms", dict(code="B102", room_type_code="STD", capacity=10))
    post(
        api,
        "rooms/room-unavailability",
        dict(
            room_id=blocked["id"],
            starts_at="2026-09-01T08:00:00+02:00",
            ends_at="2026-09-01T09:00:00+02:00",
            reason="private-note",
        ),
    )
    rooms = teacher.post(url, json=payload | {"replace": "room"})
    assert rooms.status_code == 200, rooms.text
    assert rooms.json()["rejected_candidates"] == [
        dict(kind="room", candidate_id=blocked["id"], reasons=["room_unavailable"])
    ]
    assert "private-note" not in rooms.text
    assert any(
        item["change"]["replacement_room_id"] == room["id"]
        for item in rooms.json()["candidates"]
    )
    assert replacement.post(url, json=payload | {"replace": "room"}).status_code == 403
    assert api.get("/api/v1/timetable/lesson-changes").json() == []


def test_extra_lesson_link_audits_reference_only(
    api, teacher, lesson_setup, engine, monkeypatch
):
    from bod_classbook.routes import absence_notices
    from bod_core.audit.models import AuditEvent
    from sqlmodel import Session, select

    monkeypatch.setattr(
        absence_notices, "utcnow", lambda: datetime(2026, 10, 1, tzinfo=UTC)
    )
    base = "/api/v1/timetable/extra-lesson-requests"
    payload = proposal(lesson_setup, teacher)
    context = api.post(base, json=payload).json()
    identifier = context["request"]["id"]
    published = api.post(
        f"{base}/{identifier}/decision",
        json=dict(
            command_id=str(uuid4()),
            expected_revision=context["revision"],
            decision="publish",
        ),
    )
    assert published.status_code == 200
    lesson = post(
        api,
        "classbook/lessons",
        dict(
            group_id=payload["group_id"],
            subject_id=payload["subject_id"],
            actual_teacher_id=payload["teacher_id"],
            starts_at=payload["starts_at"],
            ends_at=payload["ends_at"],
            topic="Test",
        ),
    )
    linked = teacher.post(
        f"/api/v1/classbook/lessons/{lesson['id']}/link-extra-lesson",
        json=dict(
            command_id=str(uuid4()),
            expected_updated_at=lesson["updated_at"],
            extra_lesson_id=identifier,
            correction_reason="synthetic-link",
        ),
    )
    assert linked.status_code == 200, linked.text
    with Session(engine) as db:
        event = db.exec(
            select(AuditEvent).where(
                AuditEvent.event_code == "classbook.extra_lesson_linked"
            )
        ).one()
        assert event.after_data == {"extra_lesson_id": identifier}


@pytest.mark.parametrize(
    "engine",
    ["sqlite", pytest.param("fresh", marks=pytest.mark.postgres)],
    indirect=True,
)
def test_calendar_extra_lesson_cancel_and_restore(
    api, teacher, student, lesson_setup, engine, monkeypatch, clients
):
    from datetime import date

    import bod_school.parent_access as parent_access
    from bod_timetable import calendar_event_impact as impact
    from bod_timetable.routes import calendar_event_impact as routes
    from sqlalchemy import text
    from sqlalchemy.exc import IntegrityError

    from tests.api.factories.authorization import grant_read
    from tests.api.modules.timetable.test_calendar_history import export, subscribe

    other = clients("student", {"profile.self.read"})
    clients("teacher", {"profile.self.read"})
    parent = clients("parent", {"profile.self.read", "timetable.read"})
    late_parent = clients("parent")
    for guardian in (parent, late_parent):
        post(
            api,
            "school/parent-students",
            dict(parent_id=str(guardian.actor_id), student_id=str(student.actor_id)),
        )
    monkeypatch.setattr(parent_access, "school_today", lambda _: date(2026, 9, 1))
    grant_read(api, parent, student, access_until="2026-09-11")

    for module in (impact, routes):
        monkeypatch.setattr(module, "utcnow", lambda: datetime(2026, 8, 1, tzinfo=UTC))
    data = lesson_setup
    cycle = f"/api/v1/timetable/teaching-plans/{data['plan']['id']}/cycle"
    data["revision"] = api.get(cycle).json()["revision"]
    context = post(api, "timetable/extra-lesson-requests", proposal(data, teacher))
    identity = context["request"]["id"]
    path = f"/api/v1/timetable/extra-lesson-requests/{identity}"

    def notices(client):
        response = client.get("/api/v1/notifications")
        assert response.status_code == 200, response.text
        items = [
            item for item in response.json()["items"] if item["source_id"] == identity
        ]
        for item in items:
            assert item["event_type"] == "timetable.lesson_changed"
            assert item["source_type"] == "timetable_extra_lessons"
            assert set(item["parameters"]) == {
                "extra_lesson_id",
                "scheduled_date",
                "change_type",
            }
        return [item["parameters"]["change_type"] for item in items]

    assert notices(student) == []
    published = api.post(
        path + "/decision",
        json=dict(
            command_id=str(uuid4()),
            expected_revision=context["revision"],
            decision="publish",
        ),
    )
    assert published.status_code == 200, published.text
    event = post(
        api,
        "school-calendar/events",
        dict(
            command_id=str(uuid4()),
            title="Kurz",
            starts_at="2026-09-10T11:00:00+02:00",
            ends_at="2026-09-10T13:00:00+02:00",
            target_group_ids=[data["group"]["id"]],
            teaching={"mode": "teaching_change", "activity": "course"},
        ),
    )
    base = f"/api/v1/timetable/calendar-events/{event['id']}/teaching-impact"
    dates = dict(date_from="2026-09-10", date_to="2026-09-11")
    public = "/api/v1/timetable/extra-lessons"
    original = export(teacher, dates)
    feed = subscribe(teacher, monkeypatch)
    assert original[0] in feed().text
    choice = dict(extra_lesson_ids=[identity], reason="Kurz")
    preview = api.post(base + "/preview", json=choice)
    assert preview.status_code == 200, preview.text
    selected = preview.json()
    assert selected["confirmation_available"], selected
    assert selected["extra_lessons"][0]["disposition"] == "cancel"
    assert selected["preserved_count"] == 0
    assert notices(student) == notices(teacher) == notices(parent) == ["published"]
    assert student.get(public, params=dates).json()[0]["id"] == identity
    payload = choice | dict(
        command_id=str(uuid4()),
        expected_impact_revision=selected["impact_revision"],
        expected_selection_revision=selected["selection_revision"],
    )
    applied = api.post(base + "/apply", json=payload)
    assert applied.status_code == 201, applied.text
    assert api.post(base + "/apply", json=payload).json() == applied.json()
    assert student.get(public, params=dates).json() == []
    assert export(teacher, dates) == [*original, "STATUS:CANCELLED"]
    assert notices(student) == notices(parent) == ["cancelled", "published"]
    assert "STATUS:CANCELLED" in feed().text
    if engine.dialect.name == "postgresql":
        with engine.begin() as conn, pytest.raises(IntegrityError):
            conn.execute(
                text(
                    "UPDATE timetable_extra_lessons SET status='published' WHERE id=:id"
                ),
                {"id": identity},
            )
    undo = f"{base}/{applied.json()['id']}/revert"
    revert = dict(command_id=str(uuid4()), reason="Změna programu")
    restored = api.post(undo, json=revert)
    assert restored.status_code == 200, restored.text
    assert api.post(undo, json=revert).json() == restored.json()
    stale = payload | dict(command_id=str(uuid4()))
    assert api.post(base + "/apply", json=stale).status_code == 409
    assert student.get(public, params=dates).json()[0]["id"] == identity
    assert export(teacher, dates) == original
    assert "STATUS:CANCELLED" not in feed().text
    assert original[0] in feed().text
    history = api.get(path + "/context").json()["history"]
    assert sorted(r["decision"] for r in history) == ["cancel", "publish", "publish"]
    assert (
        notices(student)
        == notices(parent)
        == notices(teacher)
        == ["published", "cancelled", "published"]
    )
    assert notices(other) == []
    grant_read(api, late_parent, student)
    assert notices(late_parent) == []
    monkeypatch.setattr(parent_access, "school_today", lambda _: date(2026, 9, 11))
    assert notices(parent) == []


@pytest.mark.parametrize(
    "engine",
    ["sqlite", pytest.param("fresh", marks=pytest.mark.postgres)],
    indirect=True,
)
def test_substitution_limits_and_actual_teacher_after_second_change(
    api, teacher, clients, lesson_setup, monkeypatch
):
    from bod_timetable.routes import substitution

    from tests.api.modules.timetable.test_calendar_history import BASE, DAY, teaching

    first, second, excluded = [clients("teacher") for _ in range(3)]
    subject = lesson_setup["subject"]["id"]
    qualification = (
        f"/api/v1/school/teacher-qualifications/{excluded.actor_id}/{subject}"
    )
    saved = api.put(
        qualification,
        json=dict(
            command_id=str(uuid4()),
            expected_revision=api.get(qualification).json()["revision"],
            status="not_qualified",
            valid_from=DAY["date_from"],
            source="Zkušební evidence",
        ),
    )
    assert saved.status_code == 200, saved.text
    occurrence = post(
        api,
        "timetable/lesson-occurrences",
        dict(
            timetable_entry_id=lesson_setup["entries"][0]["id"],
            scheduled_date=DAY["date_from"],
        ),
    )
    payload = dict(lesson_occurrence_id=occurrence["id"], replace="teacher")

    def recommend(**limits):
        response = api.post(
            BASE + "substitution-recommendations", json=payload | limits
        )
        assert response.status_code == 200, response.text
        return response.json()

    def candidates(result):
        return {r["change"]["replacement_teacher_id"] for r in result["candidates"]}

    limited = recommend(max_evaluations=1)
    assert limited["evaluated_candidates"] == 1
    assert (
        not limited["search_complete"] and limited["stop_reason"] == "evaluation_limit"
    )
    with monkeypatch.context() as clock:
        ticks = iter([0, 0, 5])
        clock.setattr(substitution, "monotonic", lambda: next(ticks))
        timed = recommend()
    assert timed["evaluated_candidates"] == 1
    assert not timed["search_complete"] and timed["stop_reason"] == "time_limit"
    assert candidates(timed) == candidates(limited)
    assert timed["rejection_counts"] == limited["rejection_counts"]
    assert timed["rejected_candidates"] == limited["rejected_candidates"]
    assert len(timed["rejected_candidates"]) + len(timed["candidates"]) == 1
    for limit in (1, 10):
        full = recommend(limit=limit)
        assert full["search_complete"] and full["stop_reason"] is None
        assert full["evaluated_candidates"] == 3
        assert full["rejection_counts"] == {"teacher_not_qualified": 1}
        assert full["rejected_candidates"] == [
            dict(
                candidate_id=str(excluded.actor_id),
                kind="teacher",
                reasons=["teacher_not_qualified"],
            )
        ]
        assert len(full["candidates"]) == min(limit, 2)
    assert candidates(full) == {str(first.actor_id), str(second.actor_id)}
    change = post(
        api,
        "timetable/lesson-changes",
        dict(
            lesson_occurrence_id=occurrence["id"],
            change_type="modified",
            replacement_teacher_id=str(first.actor_id),
        ),
    )
    assert teaching(first) == ["current"]
    assert str(first.actor_id) not in candidates(recommend())
    changed = api.patch(
        BASE + "lesson-changes/" + change["id"],
        json=dict(replacement_teacher_id=str(second.actor_id)),
    )
    assert changed.status_code == 200, changed.text
    after = recommend()
    assert after["search_complete"] and after["evaluated_candidates"] == 3
    assert after["rejection_counts"] == {"teacher_not_qualified": 1}
    assert candidates(after) == {str(teacher.actor_id), str(first.actor_id)}
    assert teaching(teacher) == teaching(first) == ["replaced"]
    assert teaching(second) == ["current"]
    assert teaching(excluded) == []
