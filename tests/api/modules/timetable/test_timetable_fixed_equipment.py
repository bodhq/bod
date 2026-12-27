from uuid import UUID, uuid4

import pytest

from tests.api.factories.authorization import grant_read
from tests.api.factories.timetable import (
    candidates_url,
    diagnostics,
    make_room,
    post,
    publish,
    setup_plan,
)


def equipment(api, room, quantity, previous=None):
    body = {
        "command_id": str(uuid4()),
        "room_id": room["id"],
        "equipment_code": "computer",
        "quantity": quantity,
        "reason": "Inventura",
    }
    if previous:
        body["expected_revision"] = previous["revision"]
    response = api.post("/api/v1/rooms/equipment/fixed", json=body)
    assert response.status_code == 200, response.text
    return response.json()


def prepare(api, teacher, student):
    data = setup_plan(api, teacher, student)
    post(api, "rooms/room-types", {"code": "LAB", "name": "Laboratoř"})
    post(
        api,
        "rooms/equipment/types",
        {"command_id": str(uuid4()), "code": "computer", "name": "Počítač"},
    )
    small = make_room(api, "Small")
    large = make_room(api, "Large")
    equipment(api, small, 2)
    inventory = equipment(api, large, 3)
    response = api.patch(
        "/api/v1/timetable/teaching-assignments/" + data["assignment"]["id"],
        json={"required_fixed_equipment": {"computer": 3}},
    )
    assert response.status_code == 200, response.text
    return data, small, large, inventory


def test_quantity_is_shared_by_candidates_manual_placement_and_publication(
    api, teacher, student
):
    data, small, large, inventory = prepare(api, teacher, student)
    assert [r["id"] for r in api.get(candidates_url(data)).json()] == [large["id"]]
    for entry in data["entries"]:
        path = "/api/v1/timetable/timetable-entries/" + entry["id"]
        wrong = api.patch(path, json={"expected_state": entry, "room_id": small["id"]})
        assert wrong.status_code == 422, wrong.text
        assert wrong.json()["error"]["reason"] == "timetable_room_equipment"
        placed = api.patch(path, json={"expected_state": entry, "room_id": large["id"]})
        assert placed.status_code == 200, placed.text
    inventory = equipment(api, large, 2, inventory)
    issues = diagnostics(api, data)
    assert any(row["code"] == "room_equipment" for row in issues["issues"])
    assert not issues["publication"]["can_publish"]
    response = api.post(
        "/api/v1/timetable/timetable-versions/" + data["version"]["id"] + "/publish"
    )
    assert response.status_code == 422, response.text
    assert response.json()["error"]["reason"] == "room_equipment"
    inventory = equipment(api, large, 3, inventory)
    publish(api, data)
    decreased = api.post(
        "/api/v1/rooms/equipment/fixed",
        json={
            "command_id": str(uuid4()),
            "room_id": large["id"],
            "equipment_code": "computer",
            "quantity": 1,
            "expected_revision": inventory["revision"],
            "reason": "Inventura",
        },
    )
    assert decreased.status_code == 422, decreased.text
    assert decreased.json()["error"]["reason"] == "timetable_room_equipment"
    current = api.get(
        "/api/v1/rooms/equipment/fixed", params={"room_id": large["id"]}
    ).json()
    assert current[0]["quantity"] == 3


@pytest.mark.parametrize("explicit", [False, True])
def test_schedule_projects_actual_classes_to_student_and_parent(
    api, teacher, student, clients, explicit
):
    data = setup_plan(api, teacher, student)
    if explicit:
        group = post(
            api,
            "school/teaching-groups",
            {
                "school_year_id": data["year"]["id"],
                "name": "Seminář bez názvu třídy",
                "membership_mode": "explicit",
            },
        )
        post(
            api,
            "school/teaching-group-memberships",
            {
                "group_id": group["id"],
                "student_id": str(student.actor_id),
                "valid_from": "2026-09-01",
            },
        )
        response = api.patch(
            "/api/v1/timetable/teaching-assignments/" + data["assignment"]["id"],
            json={"group_id": group["id"]},
        )
        assert response.status_code == 200, response.text
    publish(api, data)
    parent = clients("parent", {"timetable.read"})
    post(
        api,
        "school/parent-students",
        {
            "parent_id": str(parent.actor_id),
            "student_id": str(student.actor_id),
        },
    )
    grant_read(api, parent, student)
    for actor in (student, parent):
        response = actor.get(
            "/api/v1/timetable/schedule",
            params={"date_from": "2026-09-01", "date_to": "2026-09-02"},
        )
        assert response.status_code == 200, response.text
        assert response.json()[0]["classes"] == [
            {"id": data["cls"]["id"], "name": "1.A"}
        ]
        assert response.json()[0]["group_source_class_id"] == (
            None if explicit else data["cls"]["id"]
        )
        assert actor.get("/api/v1/school/classes").status_code == 403
    stranger = clients("student")
    assert (
        stranger.get(
            "/api/v1/timetable/schedule",
            params={"date_from": "2026-09-01", "date_to": "2026-09-02"},
        ).json()
        == []
    )


def test_equipment_requirements_reject_unknown_nonpositive_and_inactive_types(
    api, teacher, student
):
    data, _, _, _ = prepare(api, teacher, student)
    path = "/api/v1/timetable/teaching-assignments/" + data["assignment"]["id"]
    for value in (0, -1, True, 1.5, "3"):
        assert (
            api.patch(
                path, json={"required_fixed_equipment": {"computer": value}}
            ).status_code
            == 422
        )
    unknown = api.patch(path, json={"required_fixed_equipment": {"unknown": 1}})
    assert unknown.status_code == 422, unknown.text
    assert unknown.json()["error"]["reason"] == "assignment_equipment_unknown"
    kind = api.get("/api/v1/rooms/equipment/types").json()[0]
    response = api.patch(
        "/api/v1/rooms/equipment/types/computer",
        json={
            "command_id": str(uuid4()),
            "expected_revision": kind["revision"],
            "name": "Počítač",
            "is_active": False,
            "reason": "Ukončení evidence",
        },
    )
    assert response.status_code == 200, response.text
    inactive = api.patch(path, json={"required_fixed_equipment": {"computer": 1}})
    assert inactive.status_code == 422, inactive.text
    assert inactive.json()["error"]["reason"] == "assignment_equipment_inactive"


@pytest.mark.usefixtures("manual_generation_worker")
def test_generator_respects_fixed_equipment_quantities(api, teacher, student, engine):
    from bod_timetable.generation.service import _claim, _execute

    schema = engine.get_execution_options().get("schema_translate_map", {}).get(None)
    if schema:
        engine.url = engine.url.update_query_dict(
            {"options": f"-csearch_path={schema}"}
        )
    data, _, large, _ = prepare(api, teacher, student)
    base = "/api/v1/timetable/timetable-versions/" + data["version"]["id"]
    for entry in data["entries"]:
        assert (
            api.delete("/api/v1/timetable/timetable-entries/" + entry["id"]).status_code
            == 204
        )
    response = api.post(
        base + "/generation-runs",
        json={
            "command_id": str(uuid4()),
            "expected_revision": api.get(base + "/overview").json()["revision"],
            "mode": "full",
            "time_limit_seconds": 5,
        },
    )
    assert response.status_code == 202, response.text
    run_id = UUID(response.json()["id"])
    worker_id = uuid4()
    assert _claim(engine, worker_id) == run_id
    _execute(engine, worker_id, run_id)
    path = "/api/v1/timetable/generation-runs/" + str(run_id)
    result = api.get(path).json()
    assert result["run"]["status"] == "succeeded", result
    assert result["result"]["complete"], result
    preview = api.get(path + "/preview")
    assert preview.status_code == 200, preview.text
    entries = preview.json()["after"]["entries"]
    assert len(entries) == 2
    assert {row["room_id"] for row in entries} == {large["id"]}


@pytest.mark.postgres
def test_equipment_migration_backfills_existing_assignments(
    api, teacher, student, engine
):
    from bod_timetable.migrations import assignment_fixed_equipment
    from sqlalchemy import text

    data = setup_plan(api, teacher, student)
    with engine.begin() as connection:
        connection.execute(
            text(
                "ALTER TABLE teaching_assignments DROP COLUMN required_fixed_equipment"
            )
        )
        assignment_fixed_equipment(connection)
        assignment_fixed_equipment(connection)
        value = connection.execute(
            text(
                "SELECT required_fixed_equipment FROM teaching_assignments WHERE id=:id"
            ),
            {"id": UUID(data["assignment"]["id"])},
        ).scalar_one()
        assert value == {}
