from uuid import UUID, uuid4

import pytest
from bod_timetable.generation.service import _claim, _execute
from bod_timetable.models import TimetableRuns
from sqlmodel import Session

from tests.api.factories.timetable import publish, setup_plan


@pytest.mark.usefixtures("manual_generation_worker")
def test_generation_worker_acceptance_and_published_student_schedule(
    api, teacher, student, engine
):
    schema = engine.get_execution_options().get("schema_translate_map", {}).get(None)
    if schema:
        # samostatny proces musi zustat ve stejnem izolovanem testovacim schematu
        engine.url = engine.url.update_query_dict(
            {"options": f"-csearch_path={schema}"}
        )
    data = setup_plan(api, teacher, student)
    version_id = data["version"]["id"]
    base = f"/api/v1/timetable/timetable-versions/{version_id}"
    locked = data["entries"][0]
    response = api.patch(
        f"/api/v1/timetable/timetable-entries/{locked['id']}",
        json={"is_locked": True, "expected_state": locked},
    )
    assert response.status_code == 200, response.text
    response = api.delete(
        f"/api/v1/timetable/timetable-entries/{data['entries'][1]['id']}"
    )
    assert response.status_code == 204, response.text
    response = api.post(
        base + "/generation-runs",
        json={
            "command_id": str(uuid4()),
            "expected_revision": api.get(base + "/overview").json()["revision"],
            "mode": "full",
            "time_limit_seconds": 10,
        },
    )
    assert response.status_code == 202, response.text
    run_id = response.json()["id"]
    worker_id = uuid4()
    assert _claim(engine, worker_id) == UUID(run_id)
    _execute(engine, worker_id, UUID(run_id))
    run_url = f"/api/v1/timetable/generation-runs/{run_id}"
    response = api.get(run_url)
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["run"]["status"] == "succeeded", result
    assert result["result"]["complete"], result
    assert result["result"]["can_accept"], result
    assert result["result"]["placed_periods"] == 2
    preview = api.get(run_url + "/preview")
    assert preview.status_code == 200, preview.text
    entries = preview.json()["after"]["entries"]
    assert len(entries) == 2
    assert any(
        all(entry[key] == locked[key] for key in ("id", "day_of_week", "time_slot_id"))
        and entry["is_locked"]
        for entry in entries
    )
    # po casovem limitu lze navazat na ulozeny vysledek

    with Session(engine) as session:
        saved = session.get(TimetableRuns, UUID(run_id))
        assert saved is not None
        saved.termination_reason = "time_limit"
        session.commit()
    restart = {
        "command_id": str(uuid4()),
        "expected_revision": result["run"]["revision"],
    }
    resumed = api.post(run_url + "/restart", json=restart)
    assert resumed.status_code == 200, resumed.text
    assert resumed.json()["status"] == "queued"
    assert resumed.json()["request"]["time_limit_seconds"] == 10
    assert api.get(run_url).json()["result"]["complete"]
    assert _claim(engine, worker_id) == UUID(run_id)
    _execute(engine, worker_id, UUID(run_id))
    updated = api.get(run_url).json()
    assert updated["run"]["attempt"] == 2
    assert updated["result"]["soft_penalty"] <= result["result"]["soft_penalty"]
    result = updated
    payload = {
        "command_id": str(uuid4()),
        "expected_revision": result["run"]["revision"],
        "result_revision": result["result_revision"],
        "confirm_warnings": True,
    }
    accepted = api.post(run_url + "/accept", json=payload)
    assert accepted.status_code == 200, accepted.text
    assert api.post(run_url + "/accept", json=payload).json() == accepted.json()
    assert len(api.get(base + "/overview").json()["entries"]) == 2
    publish(api, data)
    response = student.get(
        "/api/v1/timetable/schedule",
        params={"date_from": "2026-09-01", "date_to": "2026-09-23"},
    )
    assert response.status_code == 200, response.text
    assert len(response.json()) == 4
