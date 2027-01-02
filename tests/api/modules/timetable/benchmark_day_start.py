"""N06. Run explicitly with pytest -s on a disposable TEST_POSTGRES_URL."""

import json
import platform
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime, timedelta
from math import ceil
from multiprocessing import get_context
from threading import Barrier
from time import perf_counter, sleep
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine

from tests.api.factories.classbook import mark
from tests.api.factories.timetable import BASE, publish, setup_plan
from tests.api.support.http import HEADERS, post


def peak_mib(children=False):
    import resource

    usage = resource.getrusage(
        resource.RUSAGE_CHILDREN if children else resource.RUSAGE_SELF
    )
    return round(
        usage.ru_maxrss / (1024**2 if platform.system() == "Darwin" else 1024), 1
    )


def claim_in_worker(url, channel):
    from bod_core import (
        database,  # noqa: F401 - register table owners before importing modules
    )
    from bod_timetable.generation.service import _claim

    # Hold the worker immediately after the transaction claiming the run.
    with channel:
        engine = create_engine(url)
        try:
            channel.send(_claim(engine, uuid4()))
            channel.recv()
        finally:
            engine.dispose()


def interrupt_worker(engine, uid):
    from bod_timetable.generation.service import _claim

    context = get_context("spawn")
    local, remote = context.Pipe()
    worker = context.Process(target=claim_in_worker, args=(engine.url, remote))
    worker.start()
    remote.close()
    with local:
        try:
            assert local.poll(60) and local.recv() == uid
            assert _claim(engine, uuid4()) is None
        finally:
            if worker.is_alive():
                worker.terminate()
            worker.join(timeout=10)
            if worker.is_alive():
                worker.kill()
                worker.join(timeout=5)
        assert worker.exitcode is not None and worker.exitcode < 0
        worker.close()


def queue_after_restart(api, engine, draft, *, mode="full", limit=10):
    from bod_timetable.generation.service import _claim

    base = BASE + "/timetable-versions/" + draft
    queued = api.post(
        base + "/generation-runs",
        json=dict(
            command_id=str(uuid4()),
            expected_revision=api.get(base + "/overview").json()["revision"],
            mode=mode,
            time_limit_seconds=limit,
        ),
    )
    assert queued.status_code == 202, queued.text
    uid = UUID(queued.json()["id"])
    path = BASE + "/generation-runs/" + str(uid)
    interrupt_worker(engine, uid)
    started = perf_counter()
    while True:
        assert _claim(engine, uuid4()) is None
        run = api.get(path).json()["run"]
        if run["status"] == "interrupted":
            break
        assert run["status"] == "running" and perf_counter() - started < 60
        sleep(1)
    assert run["termination_reason"] == "worker_lease_expired"
    expired_ms = round((perf_counter() - started) * 1000)
    restarted = api.post(
        path + "/restart",
        json=dict(command_id=str(uuid4()), expected_revision=run["revision"]),
    )
    assert restarted.status_code == 200, restarted.text
    return uid, perf_counter(), expired_ms


@pytest.mark.postgres
@pytest.mark.usefixtures("manual_generation_worker")
@pytest.mark.parametrize("engine", ["fresh"], indirect=True)
@pytest.mark.parametrize("generate", [False, True])
def test_day_start(api, teacher, clients, monkeypatch, engine, generate):
    from bod_assignments import lifecycle
    from bod_timetable.generation.service import _claim, _execute
    from server.main import app

    schema = engine.get_execution_options()["schema_translate_map"][None]
    engine.url = engine.url.update_query_dict({"options": f"-csearch_path={schema}"})
    monkeypatch.setattr(lifecycle, "school_today", lambda repo: date(2026, 9, 1))
    pupil = clients(
        "student", {"timetable.read", "assignments.read", "assignments.submit"}
    )
    data = setup_plan(api, teacher, pupil)
    publish(api, data)
    clone = post(
        api,
        "timetable/timetable-versions/" + data["version"]["id"] + "/clone",
        dict(name="Výpočet", plan_name="Návrh"),
    )
    context = dict(group_id=data["group"]["id"], subject_id=data["subject"]["id"])
    lesson = post(
        teacher,
        "classbook/lessons",
        dict(
            **context,
            actual_teacher_id=str(teacher.actor_id),
            starts_at="2026-09-01T08:00:00+02:00",
            ends_at="2026-09-01T08:45:00+02:00",
            topic="Test",
        ),
    )
    assignment = post(
        api,
        "assignments",
        dict(
            command_id=str(uuid4()),
            **context,
            title="Úloha",
            instructions="Vyřeš",
            allow_resubmission=True,
            due_at=(datetime.now(UTC) + timedelta(days=30)).isoformat(),
        ),
    )
    path = "/api/v1/assignments/" + assignment["id"]
    published = api.post(
        path + "/publish",
        json=dict(command_id=str(uuid4()), expected_revision=assignment["revision"]),
    )
    assert published.status_code == 200, published.text
    schedule = BASE + "/schedule?date_from=2026-09-01&date_to=2026-09-02"
    before = pupil.get(schedule).json()
    assert len(before) == 1
    jobs = ["schedule"] * 4 + ["attendance", "submission"]
    gate = Barrier(len(jobs) + int(generate), timeout=60)
    if generate:
        uid, queued, expired_ms = queue_after_restart(api, engine, clone["id"])

    def solver():
        gate.wait()
        worker = uuid4()
        assert _claim(engine, worker) == uid
        started = perf_counter()
        _execute(engine, worker, uid)
        return dict(
            lease_expiry_ms=expired_ms,
            queue_ms=round((started - queued) * 1000),
            solver_ms=round((perf_counter() - started) * 1000),
            child_peak_mib=peak_mib(True),
        )

    def workload(kind):
        samples = []
        with TestClient(app, headers=HEADERS) as client:
            client.cookies.update((teacher if kind == "attendance" else pupil).cookies)
            gate.wait()
            for index in range(60):
                start = perf_counter()
                if kind == "attendance":
                    response = mark(
                        client,
                        lesson,
                        pupil,
                        status="late",
                        late_minutes=index % 30 + 1,
                    )
                elif kind == "submission":
                    response = client.post(
                        path + "/submissions",
                        json=dict(command_id=str(uuid4()), text=f"Řešení {index}"),
                    )
                else:
                    response = client.get(schedule)
                samples.append(
                    (kind, response.status_code, (perf_counter() - start) * 1000)
                )
                if kind == "schedule" and response.status_code == 200:
                    assert response.json() == before
        return samples

    with ThreadPoolExecutor(max_workers=len(jobs) + 1) as pool:
        future = pool.submit(solver) if generate else None
        rows = [row for batch in pool.map(workload, jobs) for row in batch]
        metrics = future.result() if future else {}
    errors = [(kind, status) for kind, status, _ in rows if status not in (200, 201)]
    for kind in sorted(set(jobs)):
        timings = sorted(ms for label, _, ms in rows if label == kind)
        metrics[kind + "_p95_ms"] = round(timings[ceil(0.95 * len(timings)) - 1], 1)
    print(
        json.dumps(
            dict(
                generate=generate,
                requests=len(rows),
                errors=len(errors),
                process_peak_mib=peak_mib(),
                **metrics,
            )
        )
    )
    assert not errors, errors[:5]
    assert pupil.get(schedule).json() == before
    if generate:
        result = api.get(BASE + "/generation-runs/" + str(uid)).json()
        assert result["run"]["attempt"] == 2
        assert result["run"]["status"] == "succeeded", result["run"]["error_reason"]
        assert result["result"]["complete"]
