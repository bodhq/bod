"""Backend acceptance of one published lesson in independent sessions."""

from datetime import datetime
from uuid import UUID, uuid4

import httpx
import pytest
from bod_core.audit.models import AuditEvent
from bod_timetable.models import LessonChangeHistory, LessonChanges, TimetableCommands
from sqlmodel import Session, select

from tests.api.factories.accounts import role_revision
from tests.api.factories.timetable import BASE, make_room, publish, setup_plan
from tests.api.support.http import post

CHANGES = BASE + "/lesson-changes"
BATCH = CHANGES + "/batch-command"
PREVIEW = CHANGES + "/preview"
WINDOW = {"date_from": "2026-09-01", "date_to": "2026-09-16"}
RIGHTS = {"timetable.read", "timetable.substitute"}


def schedule(viewer):
    response = viewer.get(BASE + "/schedule", params=WINDOW)
    assert response.status_code == 200, response.text
    return response.json()


def prepare(api, teacher, student):
    data = setup_plan(api, teacher, student)
    post(api, "rooms/room-types", dict(code="STD", name="Třída"))
    rooms = [make_room(api, code, "STD")["id"] for code in ("A1", "B2", "C3")]
    entry = data["entries"][0]
    response = api.patch(
        BASE + "/timetable-entries/" + entry["id"],
        json=dict(expected_state=entry, room_id=rooms[0]),
    )
    assert response.status_code == 200, response.text
    assert schedule(student) == []
    publish(api, data)
    occurrence = post(
        api,
        "timetable/lesson-occurrences",
        dict(timetable_entry_id=entry["id"], scheduled_date=WINDOW["date_from"]),
    )
    before = schedule(student)
    first = before[0]
    assert len(before) == 3
    assert first["lesson_occurrence_id"] == occurrence["id"]
    assert first["group_id"] == data["group"]["id"]
    assert first["subject_id"] == data["subject"]["id"]
    assert first["teacher_id"] == str(teacher.actor_id)
    assert first["room_id"] == rooms[0]
    assert first["scheduled_date"] == WINDOW["date_from"]
    for field, time in (("starts_at", "08:00"), ("ends_at", "08:45")):
        assert datetime.fromisoformat(first[field]) == datetime.fromisoformat(
            f"2026-09-01T{time}:00+02:00"
        )
    return before, rooms


def selection(lesson, room):
    change = dict(
        lesson_occurrence_id=lesson["lesson_occurrence_id"],
        change_type="modified",
        room_changed=room is not None,
    )
    if room:
        change["replacement_room_id"] = room
    return {"changes": [change]}


def preview(actor, lesson, room):
    body = selection(lesson, room)
    response = actor.post(PREVIEW, json=body)
    assert response.status_code == 200, response.text
    plan = response.json()
    assert plan["can_apply"], plan["blocking_reasons"]
    return body | dict(command_id=str(uuid4()), expected_revision=plan["revision"])


def evidence(engine, lesson):
    with Session(engine) as db:
        events = db.exec(
            select(AuditEvent).where(AuditEvent.entity_type == "lesson_changes")
        ).all()
        history = db.exec(select(LessonChangeHistory)).all()
        commands = db.exec(
            select(TimetableCommands).where(
                TimetableCommands.operation == "lesson_changes_batch"
            )
        ).all()
        changes = db.exec(select(LessonChanges)).all()
        assert {e.id for e in events} == {h.event_id for h in history}
        assert all(
            str(h.lesson_occurrence_id) == lesson["lesson_occurrence_id"]
            for h in history
        )
        assert len(changes) == sum(
            {"created": 1, "updated": 0, "deleted": -1}[e.operation] for e in events
        )
        assert len(commands) == len(events)
        return {(row.actor_id, row.command_id) for row in commands}, {
            (e.actor_user_id, e.operation) for e in events
        }


@pytest.mark.parametrize(
    "engine",
    ["sqlite", pytest.param("fresh", marks=pytest.mark.postgres)],
    indirect=True,
)
def test_retry_stale_preview_and_revoke_open_session(
    api, teacher, student, clients, engine
):
    first = clients("scheduler_one", RIGHTS)
    second = clients("scheduler_two", RIGHTS)
    other_admin = clients()
    before, rooms = prepare(api, teacher, student)
    lesson = before[0]
    move = preview(first, lesson, rooms[1])
    stale = preview(second, lesson, rooms[2])
    assert move["expected_revision"] == stale["expected_revision"]
    assert evidence(engine, lesson) == (set(), set())

    # The ASGI handler has committed before the transport loses its reply.
    def disconnect(response):
        assert response.status_code == 200
        raise httpx.ReadError("lost reply", request=response.request)

    first.event_hooks["response"].append(disconnect)
    try:
        with pytest.raises(httpx.ReadError):
            first.post(BATCH, json=move)
    finally:
        first.event_hooks["response"].remove(disconnect)

    applied = (
        {(first.actor_id, UUID(move["command_id"]))},
        {(first.actor_id, "created")},
    )
    assert evidence(engine, lesson) == applied
    after = schedule(student)
    assert after[1:] == before[1:] and after[0]["room_id"] == rooms[1]
    retry = first.post(BATCH, json=move)
    assert retry.status_code == 200, retry.text
    assert retry.json() == first.post(BATCH, json=move).json()
    assert retry.json()["revision"] != move["expected_revision"]
    reused = first.post(BATCH, json=move | selection(lesson, rooms[2]))
    assert (
        reused.status_code == 409
        and reused.json()["error"]["reason"] == "idempotency_key_reused"
    )
    denied = second.post(BATCH, json=stale)
    assert (
        denied.status_code == 409
        and denied.json()["error"]["reason"] == "stale_revision"
    )
    assert (
        denied.json()["error"]["context"]["current_revision"]
        == retry.json()["revision"]
    )
    assert evidence(engine, lesson) == applied and schedule(student) == after

    correction = preview(second, lesson, None)
    assert correction["expected_revision"] == retry.json()["revision"]
    role = "scheduler_two"
    old = role_revision(api, role)
    body = dict(
        name="Rozvrhář", expected_revision=old, permission_codes=["timetable.read"]
    )
    url = "/api/v1/admin/roles/" + role
    revoked = api.put(url, json=body)
    assert revoked.status_code == 200, revoked.text
    assert (
        other_admin.put(
            url, json=body | {"permission_codes": sorted(RIGHTS)}
        ).status_code
        == 409
    )
    assert second.post(BATCH, json=correction).status_code == 403
    assert second.post(PREVIEW, json=selection(lesson, None)).status_code == 403
    assert evidence(engine, lesson) == applied and schedule(student) == after
    reset = preview(first, lesson, None)
    result = first.post(BATCH, json=reset)
    assert result.status_code == 200, result.text
    final = schedule(student)
    assert final == before
    assert result.json()["changes"] == []
    assert first.post(BATCH, json=reset).json() == result.json()
    assert second.actor_id != first.actor_id
    obsolete = first.post(BATCH, json=move | {"command_id": str(uuid4())})
    assert (
        obsolete.status_code == 409
        and obsolete.json()["error"]["reason"] == "stale_revision"
    )
    assert first.post(PREVIEW, json=selection(lesson, None)).status_code == 422
    assert evidence(engine, lesson) == (
        applied[0] | {(first.actor_id, UUID(reset["command_id"]))},
        applied[1] | {(first.actor_id, "deleted")},
    )


def test_snapshot_after_room_reset_is_readable(api, teacher, student, engine):
    from bod_core.domain.repository import DomainRepository
    from bod_timetable.comparison import frozen_snapshot
    from bod_timetable.repository import PlanningSnapshot
    from fastapi.encoders import jsonable_encoder

    before, rooms = prepare(api, teacher, student)
    for room in (rooms[1], None):
        command = preview(api, before[0], room)
        reply = api.post(BATCH, json=command)
        assert reply.status_code == 200, reply.text
        with Session(engine) as db:
            repo = DomainRepository(db)
            snapshot = PlanningSnapshot(repo)
            restored = frozen_snapshot(repo, jsonable_encoder(snapshot.data))
            assert (
                restored.revision() == snapshot.revision() == reply.json()["revision"]
            )


def test_signed_classbook_blocks_room_reset(api, teacher, student, engine):
    before, rooms = prepare(api, teacher, student)
    lesson = before[0]
    moved = api.post(BATCH, json=preview(api, lesson, rooms[1]))
    assert moved.status_code == 200, moved.text
    original = schedule(student)
    pending = preview(api, lesson, None)
    entry = post(
        teacher,
        "classbook/lessons",
        dict(
            lesson_occurrence_id=lesson["lesson_occurrence_id"],
            actual_room_id=rooms[1],
            actual_teacher_id=lesson["teacher_id"],
            group_id=lesson["group_id"],
            subject_id=lesson["subject_id"],
            starts_at=lesson["starts_at"],
            ends_at=lesson["ends_at"],
            topic="Test",
        ),
    )
    signed = teacher.post(
        "/api/v1/classbook/classbook-entries/" + entry["id"] + "/sign"
    )
    assert signed.status_code == 200, signed.text
    history = evidence(engine, lesson)
    stale = api.post(BATCH, json=pending)
    assert (
        stale.status_code == 409 and stale.json()["error"]["reason"] == "stale_revision"
    )
    body = selection(lesson, None)
    plan = api.post(PREVIEW, json=body).json()
    assert (
        not plan["can_apply"]
        and "agenda_requires_correction" in plan["blocking_reasons"]
    )
    denied = api.post(
        BATCH,
        json=body | dict(command_id=str(uuid4()), expected_revision=plan["revision"]),
    )
    assert (
        denied.status_code == 409
        and denied.json()["error"]["reason"] == "substitution_invalid"
    )
    assert schedule(student) == original and evidence(engine, lesson) == history
    saved = teacher.get("/api/v1/classbook/lessons/" + entry["id"]).json()["lesson"]
    assert saved["actual_room_id"] == rooms[1] and saved["status"] == "signed"


@pytest.mark.postgres
@pytest.mark.parametrize("engine", ["fresh"], indirect=True)
def test_concurrent_room_claims_recheck_occupied_room(
    api, teacher, student, clients, engine
):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier

    from tests.api.factories.timetable import parallel_plan

    data = parallel_plan(api, teacher, student, clients)
    free = make_room(api, "FREE")["id"]
    publish(api, data)
    actors = [clients("planner_a", RIGHTS), clients("planner_b", RIGHTS)]
    lessons = []
    for entry in data["parallel_entries"][0:4:2]:
        occurrence = post(
            api,
            "timetable/lesson-occurrences",
            dict(timetable_entry_id=entry["id"], scheduled_date=WINDOW["date_from"]),
        )
        lessons.append({"lesson_occurrence_id": occurrence["id"]})
    plans = [
        preview(actor, lesson, free)
        for actor, lesson in zip(actors, lessons, strict=True)
    ]
    assert plans[0]["expected_revision"] == plans[1]["expected_revision"]
    start = Barrier(2, timeout=10)

    def submit(index):
        start.wait()
        return actors[index].post(BATCH, json=plans[index])

    with ThreadPoolExecutor(max_workers=2) as pool:
        replies = list(pool.map(submit, range(2)))
    assert sorted(reply.status_code for reply in replies) == [200, 409]
    winner = next(
        i for i, response in enumerate(replies) if response.status_code == 200
    )
    loser = 1 - winner
    assert replies[loser].json()["error"]["reason"] == "stale_revision"
    expected = evidence(engine, lessons[winner])
    assert expected == (
        {(actors[winner].actor_id, UUID(plans[winner]["command_id"]))},
        {(actors[winner].actor_id, "created")},
    )
    collision = actors[loser].post(PREVIEW, json=selection(lessons[loser], free))
    assert collision.status_code == 200, collision.text
    blocked = collision.json()
    assert not blocked["can_apply"] and "room_collision" in blocked["blocking_reasons"]
    denied = actors[loser].post(
        BATCH,
        json=plans[loser]
        | dict(expected_revision=blocked["revision"], command_id=str(uuid4())),
    )
    assert (
        denied.status_code == 409
        and denied.json()["error"]["reason"] == "substitution_invalid"
    )
    assert evidence(engine, lessons[winner]) == expected
    rows = [row for row in schedule(api) if row["room_id"] == free]
    assert [row["lesson_occurrence_id"] for row in rows] == [
        lessons[winner]["lesson_occurrence_id"]
    ]
