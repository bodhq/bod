"""Explicit AUD-110 drill. Two private short-lived collectors, no remote access."""

import json
import os
import subprocess
import sys
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Timer
from time import monotonic, sleep

from redis import Redis
from redis.exceptions import RedisError
from server.scripts.check_diagnostics import Evidence, failure_record, verify

from tests.api.application.drill_school_restore import postgres

TTL = 5


@contextmanager
def collector():
    container = subprocess.check_output(
        [
            "docker",
            "run",
            "--rm",
            "-d",
            "-p",
            "127.0.0.1::6379",
            "redis:7-alpine",
            "--appendonly",
            "no",
            "--save",
            "",
        ],
        text=True,
    ).strip()
    try:
        port = (
            subprocess.check_output(
                ["docker", "port", container, "6379/tcp"], text=True
            )
            .strip()
            .rsplit(":", 1)[1]
        )
        with Redis(
            host="127.0.0.1",
            port=int(port),
            decode_responses=True,
            socket_timeout=2,
            socket_connect_timeout=2,
        ) as client:
            for _ in range(30):
                try:
                    if client.ping():
                        break
                except RedisError:
                    sleep(0.2)
            else:
                raise RuntimeError("Local collector unavailable")
            assert client.dbsize() == 0
            yield client
    finally:
        subprocess.run(
            ["docker", "stop", container], check=True, stdout=subprocess.DEVNULL
        )


def probe(folder, engine, container, stores):
    folder.mkdir()
    api, db = folder / "api.log", folder / "db.log"
    # No inherited .env, SMTP credentials or external database addresses.
    env = dict(
        PATH=os.environ["PATH"],
        HOME=str(folder),
        PYTHONPATH=str(Path.cwd()),
        DEBUG="false",
        BOD_DISPOSABLE_PROBE="1",
        DATABASE_URL=engine.url.render_as_string(hide_password=False),
    )
    with (
        api.open("x") as output,
        subprocess.Popen(
            [sys.executable, "-u", "-m", "tests.api.support.diagnostics_probe"],
            cwd=folder,
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
        ) as process,
    ):
        assert process.stdout is not None
        watchdog = Timer(120, process.kill)
        watchdog.start()
        last_write = None
        try:
            for line in process.stdout:
                output.write(line)
                if "service=api" in line:
                    match = failure_record(line)
                    assert match is not None
                    for store in stores:
                        last_write = monotonic()
                        assert store.set(match["id"], line, ex=TTL, nx=True)
            assert process.wait(timeout=45) == 0
            assert last_write is not None
        finally:
            watchdog.cancel()
            if process.poll() is None:
                process.kill()
    evidence = Evidence.model_validate_json((folder / "evidence.json").read_bytes())
    with db.open("xb") as output:
        subprocess.run(
            ["docker", "logs", container],
            stdout=output,
            stderr=subprocess.STDOUT,
            check=True,
        )
    for i, store in enumerate(stores):
        copy = folder / f"copy-{i}.log"
        keys = list(store.scan_iter())
        assert len(keys) == 2 and set(keys) == set(evidence.ids.values())
        copy.write_text("".join(store.mget(keys)))
        errors = verify(
            evidence, api, db, copy, now=datetime.now(UTC), max_age=timedelta(minutes=1)
        )
        assert not errors, errors
    return set(evidence.ids.values()), last_write


def test_live_expiry():
    with (
        TemporaryDirectory() as work,
        postgres() as (engine, container),
        collector() as first,
        collector() as second,
    ):
        root = Path(work)
        stores = (first, second)
        previous, start = probe(root / "before", engine, container, stores)
        while any(store.dbsize() for store in stores):
            assert monotonic() - start < TTL + 5
            sleep(0.1)
        elapsed = monotonic() - start
        assert elapsed >= TTL - 0.1
        current, _ = probe(root / "after", engine, container, stores)
        assert previous.isdisjoint(current)
        assert all(store.exists(*previous) == 0 for store in stores)
        print(
            json.dumps(
                dict(
                    collectors=len(stores),
                    seconds_configured=TTL,
                    empty_after_last_write_s=round(elapsed, 2),
                    expired=len(previous),
                    fresh=len(current),
                )
            )
        )
