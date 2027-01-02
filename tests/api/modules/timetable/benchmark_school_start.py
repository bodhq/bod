"""N06. Run explicitly on a disposable PostgreSQL instance with pytest -s."""

import json
import os
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime, timedelta
from math import ceil
from threading import Barrier
from time import perf_counter
from uuid import uuid4

import pytest
from bod_assignments import lifecycle
from bod_assignments.models import AssignmentSubmission
from bod_classbook.models import AttendanceRecords
from bod_core.access.models import UserRole
from bod_core.auth.models import AuthSession
from bod_core.security import DUMMY_PASSWORD_HASH, hash_session_token
from bod_core.users.models import User
from bod_timetable.generation.service import _claim, _execute
from bod_timetable.models import TimetableVersions
from fastapi.testclient import TestClient
from server.main import app
from sqlmodel import Session, select

from tests.api.factories.timetable import BASE
from tests.api.modules.timetable.benchmark_day_start import (
    peak_mib,
    queue_after_restart,
)
from tests.api.modules.timetable.benchmark_generation import school, uid, weekly_plan
from tests.api.support.http import HEADERS, post


def accounts(engine, count):
    # Independent sessions for a teacher and four students in each class.
    identities = [(uid(f"teacher{i}"), "teacher") for i in range(count)]
    identities.extend(
        (uid(f"student{i * 24 + j}"), "student") for i in range(count) for j in range(4)
    )
    tokens = {person: uuid4().hex for person, _ in identities}
    with Session(engine) as db:
        db.add_all(
            [
                User(
                    id=person,
                    person_id=person,
                    username="u" + person.hex,
                    hashed_password=DUMMY_PASSWORD_HASH,
                    must_change_password=False,
                )
                for person, _ in identities
            ]
        )
        db.flush()
        db.add_all(
            [UserRole(user_id=person, role_code=role) for person, role in identities]
        )
        db.flush()
        db.add_all(
            [
                AuthSession(
                    user_id=person,
                    active_role_code=role,
                    token_hash=hash_session_token(tokens[person]),
                    expires_at=datetime.now(UTC) + timedelta(days=1),
                )
                for person, role in identities
            ]
        )
        db.commit()
    return tokens


def prepare(api, engine, count):
    base = school(engine, api.actor_id, count, expanded=True)
    with Session(engine) as db:
        # A published week and its editable copy use the same roster.
        db.get(TimetableVersions, uid("version")).valid_to = date(2026, 9, 8)
        db.commit()
    tokens = accounts(engine, count)
    result = api.post(base + "/publish")
    assert result.status_code == 200, result.text[:350]
    draft = post(
        api,
        "timetable/timetable-versions/" + str(uid("version")) + "/clone",
        dict(name="Výpočet", plan_name="Návrh"),
    )
    lessons = []
    tasks = []
    for i in range(count):
        fields = dict(group_id=str(uid(f"group{i}")), subject_id=str(uid("subject0")))
        lesson = post(
            api,
            "classbook/lessons",
            dict(
                **fields,
                actual_teacher_id=str(uid(f"teacher{i}")),
                actual_room_id=str(uid(f"room{i}")),
                starts_at="2026-09-01T11:00:00+02:00",
                ends_at="2026-09-01T11:45:00+02:00",
                topic="Test",
            ),
        )
        lessons.append(lesson["id"])
        task = post(
            api,
            "assignments",
            dict(
                **fields,
                command_id=str(uuid4()),
                title="Úloha",
                instructions="Vyřeš",
                due_at=(datetime.now(UTC) + timedelta(days=30)).isoformat(),
            ),
        )
        path = "/api/v1/assignments/" + task["id"]
        result = api.post(
            path + "/publish",
            json=dict(command_id=str(uuid4()), expected_revision=task["revision"]),
        )
        assert result.status_code == 200, result.text
        tasks.append(path)
    return tokens, draft["id"], lessons, tasks


@pytest.mark.postgres
@pytest.mark.usefixtures("manual_generation_worker", "teacher")
@pytest.mark.parametrize("engine", ["fresh"], indirect=True)
@pytest.mark.parametrize("generate", [False, True])
def test_school_start(api, clients, engine, monkeypatch, generate):
    count = int(os.environ.get("BOD_BENCHMARK_CLASSES", "42"))
    assert count in (3, 12, 42)
    monkeypatch.setattr(lifecycle, "school_today", lambda repo: date(2026, 9, 1))
    clients("student", {"timetable.read", "assignments.read", "assignments.submit"})
    tokens, draft, lessons, tasks = prepare(api, engine, count)
    print(f"Prepared {count} classes", flush=True)
    # Six reads and four writes in flight, divided among all classes.
    jobs = [("schedule", range(start, count * 3, 6)) for start in range(6)]
    jobs.extend(
        (kind, range(start, count, 2))
        for kind in ("attendance", "submission")
        for start in range(2)
    )
    gate = Barrier(len(jobs) + int(generate), timeout=90)
    if generate:
        run_id, queued, expired = queue_after_restart(
            api, engine, draft, mode="improve", limit=30
        )

    def solver():
        gate.wait()
        worker = uuid4()
        assert _claim(engine, worker) == run_id
        started = perf_counter()
        _execute(engine, worker, run_id)
        return started, perf_counter()

    def workload(job):
        kind, indices = job
        samples = []
        with TestClient(app, headers=HEADERS) as client:
            gate.wait()
            for index in indices:
                i = index % count
                pupil = uid(
                    f"student{i * 24 + (index // count if kind == 'schedule' else 3)}"
                )
                identity = uid(f"teacher{i}") if kind == "attendance" else pupil
                # Expire the previous actor's host-scoped session cookie as well.
                client.cookies.clear()
                client.cookies.set("session_id", tokens[identity])
                start = perf_counter()
                if kind == "schedule":
                    response = client.get(
                        BASE + "/schedule?date_from=2026-09-01&date_to=2026-09-02"
                    )
                elif kind == "attendance":
                    response = client.put(
                        f"/api/v1/classbook/classbook-entries/{lessons[i]}/attendance",
                        json=dict(student_id=str(pupil), status="late", late_minutes=5),
                    )
                else:
                    response = client.post(
                        tasks[i] + "/submissions",
                        json=dict(command_id=str(uuid4()), text="Řešení"),
                    )
                samples.append((kind, response.status_code, start, perf_counter()))
                if response.is_error:
                    print(
                        kind,
                        i,
                        response.status_code,
                        response.json()["error"].get("code"),
                        flush=True,
                    )
                if kind == "schedule" and response.status_code == 200:
                    rows = response.json()
                    expected = {
                        str(uid(f"e{i}-{subject}-2"))
                        for subject, group, _, _, terms in weekly_plan(i, count, True)
                        if group in {i, count + 2 * i}
                        and any(day == 2 for day, _ in terms)
                    }
                    assert len(rows) == len(expected)
                    assert {r["timetable_entry_id"] for r in rows} == expected
                    assert {r["timetable_version_id"] for r in rows} == {
                        str(uid("version"))
                    }
                    assert {r["group_id"] for r in rows} == {
                        str(uid(f"group{i}")),
                        str(uid(f"group{count + 2 * i}")),
                    }
        return samples

    metrics = {}
    with ThreadPoolExecutor(max_workers=len(jobs) + 1) as pool:
        future = pool.submit(solver) if generate else None
        rows = [row for batch in pool.map(workload, jobs) for row in batch]
        if future:
            began, ended = future.result()
            metrics.update(
                lease_expiry_ms=expired,
                queue_ms=round((began - queued) * 1000),
                solver_ms=round((ended - began) * 1000),
                child_peak_mib=peak_mib(True),
            )

    errors = [
        (kind, status)
        for kind, status, _, _ in rows
        if status != (201 if kind == "submission" else 200)
    ]
    for kind in ("schedule", "attendance", "submission"):
        timings = sorted(
            (end - start) * 1000 for label, _, start, end in rows if label == kind
        )
        metrics[kind + "_p95_ms"] = round(timings[ceil(len(timings) * 0.95) - 1], 1)
        if generate:
            metrics[kind + "_overlap"] = sum(
                label == kind and end > began and start < ended
                for label, _, start, end in rows
            )
    print(
        json.dumps(
            dict(
                classes=count,
                generate=generate,
                requests=len(rows),
                errors=len(errors),
                process_peak_mib=peak_mib(),
                **metrics,
            )
        ),
        flush=True,
    )
    assert len(rows) == count * 5 and not errors, errors[:5]
    with Session(engine) as db:
        pupils = [uid(f"student{i * 24 + 3}") for i in range(count)]
        attendance = db.exec(select(AttendanceRecords)).all()
        submissions = db.exec(select(AssignmentSubmission)).all()
        assert len(attendance) == len(submissions) == count
        assert {
            (r.student_id, str(r.classbook_entry_id), r.late_minutes)
            for r in attendance
        } == {(pupil, lessons[i], 5) for i, pupil in enumerate(pupils)}
        assert {
            (r.student_id, str(r.assignment_id), r.attempt) for r in submissions
        } == {(pupil, tasks[i].rsplit("/", 1)[1], 1) for i, pupil in enumerate(pupils)}
    if generate:
        result = api.get(BASE + "/generation-runs/" + str(run_id)).json()
        assert result["run"]["attempt"] == 2
        assert result["run"]["status"] == "succeeded", result["run"]["error_reason"]
        assert result["result"]["complete"]
        assert all(
            metrics[k + "_overlap"] for k in ("schedule", "attendance", "submission")
        )
