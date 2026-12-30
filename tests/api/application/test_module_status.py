"""K01. Exercise a failed module against the rest of the same installation."""

import json

import pytest
from bod_core.modules import installed
from fastapi.testclient import TestClient
from server import main
from server.scripts import module_status
from sqlalchemy import text

from tests.api.factories.timetable import publish, setup_plan
from tests.api.support.http import HEADERS, post


@pytest.mark.postgres
@pytest.mark.parametrize("engine", ["fresh"], indirect=True)
def test_module_failure_isolated_during_requests(
    api, teacher, student, engine, monkeypatch, capsys
):
    monkeypatch.setattr(module_status, "engine", engine)

    def report(code):
        assert module_status.main() == code
        data = json.loads(capsys.readouterr().out)
        assert data["ok"] == (code == 0)
        return data["modules"]

    data = setup_plan(api, teacher, student)
    publish(api, data)

    def schedule():
        result = student.get(
            "/api/v1/timetable/schedule",
            params=dict(date_from="2026-09-01", date_to="2026-09-02"),
        )
        assert result.status_code == 200, result.text
        (lesson,) = result.json()
        return lesson

    before = schedule()
    healthy = report(0)
    assert set(healthy) == {"core", *installed}
    assert all(r["version"] and r["available"] for r in healthy.values())
    assert api.get("/api/v1/assignments").status_code == 200
    with engine.begin() as conn:
        conn.execute(
            text("ALTER TABLE school_assignments RENAME COLUMN title TO offline_title")
        )
    with TestClient(main.app, headers=HEADERS, raise_server_exceptions=False) as client:
        client.cookies.update(api.cookies)
        failed = client.get("/api/v1/assignments")
        assert failed.status_code in {500, 503}
        assert "offline_title" not in failed.text and "SELECT" not in failed.text
        degraded = report(1)
        assert degraded["assignments"]["reasons"] == ["schema_unreadable"]
        assert {k for k, v in degraded.items() if not v["available"]} == {"assignments"}
        assert schedule() == before
        subject = post(
            client, "school/subjects", dict(code="OK", name="Funkční předmět")
        )
        assert api.get("/api/v1/school/subjects/" + subject["id"]).status_code == 200
        assert client.get("/api/v1/assignments").status_code == failed.status_code
    with engine.begin() as conn:
        conn.execute(
            text("ALTER TABLE school_assignments RENAME COLUMN offline_title TO title")
        )
    assert report(0) == healthy
    assert api.get("/api/v1/assignments").status_code == 200
    assert schedule() == before

    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE rooms RENAME TO unavailable_rooms"))
    degraded = report(1)
    assert degraded["rooms"]["reasons"] == ["missing_tables"]
    assert degraded["timetable"]["blocked_by"] == ["rooms"]
    assert "timetable" in degraded["classbook"]["blocked_by"]
    assert degraded["assignments"]["available"]
