from threading import Event
from uuid import UUID, uuid4

import pytest
from bod_timetable.generation.process import _solve_job
from bod_timetable.generation.service import _claim

from tests.api.factories.timetable import setup_plan
from tests.api.support.http import post


class WorkerMessages:
    def __init__(self):
        self.messages = []
        self.closed = False

    def send(self, message):
        self.messages.append(message)

    def close(self):
        self.closed = True


@pytest.mark.usefixtures("manual_generation_worker")
def test_solver_worker_reports_real_candidate_through_its_channel(
    api, teacher, student, engine
):
    data = setup_plan(api, teacher, student)
    version_id = data["version"]["id"]
    base = f"/api/v1/timetable/timetable-versions/{version_id}"
    deleted = api.delete(
        f"/api/v1/timetable/timetable-entries/{data['entries'][1]['id']}"
    )
    assert deleted.status_code == 204, deleted.text
    queued = api.post(
        base + "/generation-runs",
        json={
            "command_id": str(uuid4()),
            "expected_revision": api.get(base + "/overview").json()["revision"],
            "mode": "full",
            "time_limit_seconds": 10,
        },
    )
    assert queued.status_code == 202, queued.text
    run_id = UUID(queued.json()["id"])
    assert _claim(engine, uuid4()) == run_id
    channel = WorkerMessages()
    _solve_job(
        engine.url.render_as_string(hide_password=False), run_id, channel, Event()
    )
    assert channel.closed
    finished = [message for message in channel.messages if message[0] == "finished"]
    assert len(finished) == 1
    assert finished[0][1] == "succeeded", finished[0]
    assert finished[0][2]["complete"] is True
    assert finished[0][2]["placed_periods"] == 2
    assert any(message[0] == "phase" for message in channel.messages)


def test_solver_worker_reports_missing_job_without_leaking_channel(engine):
    channel = WorkerMessages()
    _solve_job(
        engine.url.render_as_string(hide_password=False), uuid4(), channel, Event()
    )
    assert channel.closed
    assert channel.messages == [
        ("finished", "interrupted", None, 0, "worker_lease_expired", None)
    ]


@pytest.mark.usefixtures("manual_generation_worker")
def test_solver_places_unassigned_lessons_in_room_outside_teacher_absence(
    api, teacher, student, engine
):
    data = setup_plan(api, teacher, student)
    for entry in data["entries"]:
        assert (
            api.delete(f"/api/v1/timetable/timetable-entries/{entry['id']}").status_code
            == 204
        )
    post(api, "rooms/room-types", {"code": "STD", "name": "Třída"})
    room = post(api, "rooms", {"code": "A101", "room_type_code": "STD", "capacity": 10})
    post(
        api,
        "timetable/teacher-unavailability",
        {
            "teacher_id": str(teacher.actor_id),
            "starts_at": "2026-09-01T08:00:00+02:00",
            "ends_at": "2026-09-01T08:45:00+02:00",
        },
    )
    version_id = data["version"]["id"]
    base = f"/api/v1/timetable/timetable-versions/{version_id}"
    queued = api.post(
        base + "/generation-runs",
        json={
            "command_id": str(uuid4()),
            "expected_revision": api.get(base + "/overview").json()["revision"],
            "mode": "full",
            "time_limit_seconds": 10,
        },
    )
    assert queued.status_code == 202, queued.text
    run_id = UUID(queued.json()["id"])
    assert _claim(engine, uuid4()) == run_id
    channel = WorkerMessages()
    _solve_job(
        engine.url.render_as_string(hide_password=False), run_id, channel, Event()
    )
    finished = next(message for message in channel.messages if message[0] == "finished")
    assert finished[1] == "succeeded", finished
    assert finished[2]["complete"] is True
    assert finished[2]["placed_periods"] == 2
    terms = [term for row in finished[2]["replacements"] for term in row["terms"]]
    assert all(term["room_id"] == room["id"] for term in terms)
    first_week = next(
        row
        for row in finished[2]["replacements"]
        if row["cycle_week_id"] == data["weeks"][0]["id"]
    )
    assert all(term["day_of_week"] != 2 for term in first_week["terms"])


@pytest.mark.postgres
@pytest.mark.usefixtures("manual_generation_worker")
@pytest.mark.parametrize("engine", ["fresh"], indirect=True)
def test_concurrent_restart_claims_one_attempt(api, teacher, student, engine):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier

    data = setup_plan(api, teacher, student)
    base = "/api/v1/timetable/timetable-versions/" + data["version"]["id"]
    revision = api.get(base + "/overview").json()["revision"]
    request = dict(
        command_id=str(uuid4()), expected_revision=revision, time_limit_seconds=10
    )
    queued = api.post(base + "/generation-runs", json=request)
    assert queued.status_code == 202
    path = "/api/v1/timetable/generation-runs/" + queued.json()["id"]
    cancelled = api.post(
        path + "/cancel", json=dict(command_id=str(uuid4()), expected_revision=revision)
    )
    assert cancelled.json()["status"] == "cancelled"
    gate = Barrier(2, timeout=10)
    commands = [
        dict(command_id=str(uuid4()), expected_revision=revision) for _ in range(2)
    ]

    def restart(command):
        gate.wait()
        return api.post(path + "/restart", json=command)

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(restart, commands))
    assert sorted(r.status_code for r in results) == [200, 409]
    for command, response in zip(commands, results, strict=True):
        if response.status_code == 200:
            assert api.post(path + "/restart", json=command).json() == response.json()
        else:
            assert response.json()["error"]["reason"] == "generation_already_active"
    assert _claim(engine, uuid4()) == UUID(queued.json()["id"])
    assert _claim(engine, uuid4()) is None
