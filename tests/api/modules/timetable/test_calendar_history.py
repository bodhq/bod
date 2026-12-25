from contextlib import contextmanager
from datetime import UTC, date, datetime
from urllib.parse import urlsplit
from uuid import uuid4

import bod_school.parent_access as parent_access
import bod_timetable.notifications as notifications
import bod_timetable.routes.calendar as calendar_routes
import pytest
from bod_core.migrations import migrate
from bod_timetable.migrations import UPGRADES, calendar_history
from sqlalchemy import text

from tests.api.factories.authorization import grant_read
from tests.api.factories.timetable import publish, setup_plan
from tests.api.support.http import post

BASE = "/api/v1/timetable/"
DAY = {"date_from": "2026-09-01", "date_to": "2026-09-02"}
NEXT = {"date_from": "2026-09-08", "date_to": "2026-09-09"}


def subscribe(client, monkeypatch, **params):
    monkeypatch.setattr(
        calendar_routes, "utcnow", lambda: datetime(2026, 9, 10, tzinfo=UTC)
    )
    result = client.post(BASE + "calendar-subscriptions", json=params)
    assert result.status_code == 201
    url = urlsplit(result.json()["url"])
    return lambda: client.get(url.path, auth=(url.username, ""))


def export(client, period=DAY):
    response = client.get(BASE + "calendar-export.ics", params=period)
    assert response.status_code == 200
    return [
        line
        for line in response.text.splitlines()
        if line.startswith(("UID:", "DTSTART:", "STATUS:"))
    ]


def teaching(client, period=DAY):
    response = client.get(BASE + "my-teaching-context", params=period)
    assert response.status_code == 200
    return [row["assignment_status"] for row in response.json()["lessons"]]


@contextmanager
def before_history(engine, monkeypatch):
    # Simulace staré verze modulu bez tabulek historie a bez zápisu do nich.
    with engine.begin() as conn:
        conn.execute(
            text(
                "DROP TABLE timetable_lesson_change_history, "
                "timetable_calendar_archives"
            )
        )
        conn.execute(
            text("UPDATE bod_modules SET revision=:revision WHERE module='timetable'"),
            {"revision": UPGRADES.index(calendar_history) + 1},
        )
    with monkeypatch.context() as legacy:
        legacy.setattr(notifications, "record_history", lambda *_: None)
        yield
    migrate(engine)
    migrate(engine)


def remove_history_events(engine):
    # Jen izolovaná kopie. Provozní retence tyto typy chrání.
    with engine.begin() as conn:
        removed = conn.execute(
            text(
                "DELETE FROM audit_events WHERE entity_type "
                "IN ('lesson_changes','timetable_versions')"
            )
        )
        assert removed.rowcount >= 3


@pytest.mark.postgres
@pytest.mark.parametrize("engine", ["fresh"], indirect=True)
def test_history_upgrade_and_audit_removal(
    api, teacher, student, clients, engine, monkeypatch
):
    substitute, final, other = [clients("teacher") for _ in range(3)]
    data = setup_plan(api, teacher, student)
    slot = post(
        api,
        "timetable/time-slots",
        dict(
            time_grid_id=data["grid"]["id"],
            position=2,
            start_time="09:00",
            end_time="09:45",
        ),
    )
    publish(api, data)
    uid = export(teacher)[0]
    archived_uid = export(teacher, NEXT)[0]
    with before_history(engine, monkeypatch):
        occurrence = post(
            api,
            "timetable/lesson-occurrences",
            dict(
                timetable_entry_id=data["entries"][0]["id"],
                scheduled_date=DAY["date_from"],
            ),
        )
        change = post(
            api,
            "timetable/lesson-changes",
            dict(
                lesson_occurrence_id=occurrence["id"],
                change_type="modified",
                replacement_teacher_id=str(substitute.actor_id),
                replacement_time_slot_id=slot["id"],
            ),
        )
        response = api.patch(
            BASE + "lesson-changes/" + change["id"],
            json=dict(
                replacement_teacher_id=str(final.actor_id),
                replacement_time_slot_id=None,
            ),
        )
        assert response.status_code == 200, response.text
        closed = api.post(
            BASE + "timetable-versions/" + data["version"]["id"] + "/close",
            json={"valid_to": NEXT["date_from"]},
        )
        assert closed.status_code == 200, closed.text
    feed = subscribe(substitute, monkeypatch)
    for phase in ("migrated", "pruned"):
        if phase == "pruned":
            remove_history_events(engine)
        assert teaching(teacher) == teaching(substitute) == ["replaced"]
        assert teaching(final) == ["current"]
        assert teaching(other) == export(other) == []
        assert export(teacher) == [uid, "DTSTART:20260901T060000Z", "STATUS:CANCELLED"]
        assert export(substitute) == [
            uid,
            "DTSTART:20260901T070000Z",
            "STATUS:CANCELLED",
        ]
        response = feed()
        assert response.status_code == 200
        assert [
            line
            for line in response.text.splitlines()
            if line.startswith(("UID:", "DTSTART:", "STATUS:"))
        ] == export(substitute)
        assert export(final) == [uid, "DTSTART:20260901T060000Z"]
        assert teaching(teacher, NEXT) == []
        assert export(teacher, NEXT) == [
            archived_uid,
            "DTSTART:20260908T060000Z",
            "STATUS:CANCELLED",
        ]


def test_history_respects_parent_access_window(
    api, teacher, student, clients, monkeypatch
):
    data = setup_plan(api, teacher, student)
    publish(api, data)
    parent = clients("parent")
    post(
        api,
        "school/parent-students",
        dict(parent_id=str(parent.actor_id), student_id=str(student.actor_id)),
    )
    monkeypatch.setattr(parent_access, "school_today", lambda _: date(2026, 9, 10))
    grant_read(api, parent, student, record_to="2026-09-08", access_until="2026-09-11")
    params = {"student_id": str(student.actor_id)}
    feed = subscribe(parent, monkeypatch, **params)
    assert export(student)[0] in feed().text
    assert export(student, NEXT)[0] not in feed().text
    assert export(parent, DAY | params) == export(student)
    assert export(parent, NEXT | params) == []
    monkeypatch.setattr(parent_access, "school_today", lambda _: date(2026, 9, 11))
    assert (
        parent.get(BASE + "calendar-export.ics", params=DAY | params).status_code == 403
    )
    assert feed().status_code == 403


@pytest.mark.postgres
@pytest.mark.parametrize("engine", ["fresh"], indirect=True)
def test_history_across_bell_grids(api, teacher, student, engine, monkeypatch):
    data = setup_plan(api, teacher, student)
    grid = post(api, "timetable/time-grids", {"name": "Odpolední zvonění"})
    first, second = [
        post(
            api,
            "timetable/time-slots",
            dict(
                time_grid_id=grid["id"],
                position=index,
                start_time=f"{hour}:00",
                end_time=f"{hour}:45",
            ),
        )
        for index, hour in enumerate([13, 14], 1)
    ]
    replacement = post(
        api,
        "timetable/timetable-versions",
        dict(
            teaching_plan_id=data["plan"]["id"],
            time_grid_id=grid["id"],
            distance_model_id=data["distances"]["id"],
            name="Odpolední",
            valid_from=DAY["date_from"],
        ),
    )
    for week in data["weeks"]:
        post(
            api,
            "timetable/timetable-entries",
            dict(
                timetable_version_id=replacement["id"],
                teaching_assignment_id=data["assignment"]["id"],
                cycle_week_id=week["id"],
                day_of_week=2,
                time_slot_id=first["id"],
            ),
        )
    publish(api, data)
    uid = export(teacher)[0]
    with before_history(engine, monkeypatch):
        occurrence = post(
            api,
            "timetable/lesson-occurrences",
            dict(
                timetable_entry_id=data["entries"][0]["id"],
                scheduled_date=DAY["date_from"],
            ),
        )
        url = BASE + "timetable-versions/" + replacement["id"]
        original = {"original_version_id": data["version"]["id"]}
        preview = api.get(url + "/replacement-preview", params=original).json()
        assert preview["can_confirm"]
        confirmed = api.post(
            url + "/replace-published-command",
            json=original
            | dict(
                command_id=str(uuid4()),
                expected_revision=preview["revision"],
                expected_preview_revision=preview["preview_revision"],
            ),
        )
        assert confirmed.status_code == 200, confirmed.text
        # Druhý slot v původním zvonění vůbec neexistoval.
        change = post(
            api,
            "timetable/lesson-changes",
            dict(
                lesson_occurrence_id=occurrence["id"],
                change_type="modified",
                replacement_time_slot_id=second["id"],
            ),
        )
        cancelled = api.patch(
            BASE + "lesson-changes/" + change["id"],
            json=dict(change_type="cancelled", replacement_time_slot_id=None),
        )
        assert cancelled.status_code == 200, cancelled.text
    for prune in [False, True]:
        if prune:
            remove_history_events(engine)
        assert teaching(teacher) == ["cancelled"]
        assert (
            export(teacher)
            == export(student)
            == [uid, "DTSTART:20260901T120000Z", "STATUS:CANCELLED"]
        )
