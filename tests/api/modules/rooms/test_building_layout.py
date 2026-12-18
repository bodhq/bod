from uuid import uuid4

import pytest
from server.compat.domain.school_layout_migration import migrate_school_layout
from server.compat.migrations import migrate
from sqlalchemy import text

from tests.api.factories.timetable import publish, setup_plan
from tests.api.support.http import post


def classroom(api, code="A101", **layout):
    if not api.get("/api/v1/rooms/room-types").json():
        post(api, "rooms/room-types", {"code": "classroom", "name": "Učebna"})
    return post(
        api,
        "rooms",
        {"code": code, "room_type_code": "classroom", "capacity": 30, **layout},
    )


def building_floor(api, number=0):
    building = post(api, "rooms/buildings", {"code": "A", "name": "Hlavní budova"})
    floor = post(
        api,
        "rooms/building-floors",
        {"building_id": building["id"], "number": number, "width": 200, "height": 100},
    )
    return building, floor


def test_building_layout_persists_floors_rooms_and_updates(api):
    building, floor = building_floor(api)
    basement = post(
        api, "rooms/building-floors", {"building_id": building["id"], "number": -1}
    )
    room = classroom(api, floor_id=floor["id"], x=10, y=20, width=50, height=30)
    path = "/api/v1/rooms/" + room["id"]
    assert api.patch(path, json={"x": 80}).status_code == 200
    response = api.get(f"/api/v1/rooms/buildings/{building['id']}/layout")
    assert response.status_code == 200, response.text
    result = response.json()
    assert [row["id"] for row in result["floors"]] == [basement["id"], floor["id"]]
    assert result["floors"][0]["rooms"] == []
    assert result["floors"][1]["rooms"][0]["x"] == 80
    assert api.delete("/api/v1/rooms/building-floors/" + floor["id"]).status_code == 409
    assert api.delete("/api/v1/rooms/buildings/" + building["id"]).status_code == 409
    assert (
        api.patch(
            path, json=dict.fromkeys(("floor_id", "x", "y", "width", "height"))
        ).status_code
        == 200
    )
    assert api.delete("/api/v1/rooms/building-floors/" + floor["id"]).status_code == 204


def test_layout_validation_rolls_back_room_and_floor_edits(api):
    _, floor = building_floor(api)
    room = classroom(api, floor_id=floor["id"], x=10, y=20, width=50, height=30)
    path = "/api/v1/rooms/" + room["id"]
    for payload in (
        {"x": -1},
        {"y": True},
        {"x": 1.5},
        {"x": 2147483648},
        {"width": 0},
        {"x": 180},
        {"floor_id": None},
        {"y": None},
    ):
        response = api.patch(path, json=payload)
        assert response.status_code == 422, response.text
    response = api.patch(
        "/api/v1/rooms/building-floors/" + floor["id"], json={"width": 20}
    )
    assert response.status_code == 422, response.text
    assert api.get(path).json()["x"] == 10
    assert (
        api.get("/api/v1/rooms/building-floors/" + floor["id"]).json()["width"] == 200
    )
    assert (
        api.post(
            "/api/v1/rooms/building-floors",
            json={"building_id": floor["building_id"], "number": 0},
        ).status_code
        == 409
    )
    assert classroom(api, code="B101")["floor_id"] is None


def test_room_creation_rejects_incomplete_layout_and_accepts_floor_without_coordinates(
    api,
):
    _, floor = building_floor(api)
    classroom(api)
    path = "/api/v1/rooms"
    base = {"code": "NEW", "room_type_code": "classroom", "capacity": 30}
    for layout in (
        {"x": 0, "y": 0, "width": 20, "height": 20},
        {"floor_id": floor["id"], "x": 0},
        {"floor_id": floor["id"], "x": 0, "y": 0, "width": 20},
        {"floor_id": floor["id"], "x": 190, "y": 0, "width": 20, "height": 20},
    ):
        response = api.post(path, json=base | layout)
        assert response.status_code == 422, response.text
    room = post(api, "rooms", base | {"floor_id": floor["id"]})
    assert all(room[key] is None for key in ("x", "y", "width", "height"))


def test_moving_room_to_smaller_floor_preserves_its_previous_location(api):
    building, floor = building_floor(api)
    smaller = post(
        api,
        "rooms/building-floors",
        {"building_id": building["id"], "number": 1, "width": 30, "height": 30},
    )
    room = classroom(api, floor_id=floor["id"], x=10, y=20, width=50, height=30)
    path = "/api/v1/rooms/" + room["id"]
    response = api.patch(path, json={"floor_id": smaller["id"]})
    assert response.status_code == 422, response.text
    assert api.get(path).json() == room
    response = api.patch(
        path,
        json={"floor_id": smaller["id"], "x": 10, "y": 10, "width": 20, "height": 20},
    )
    assert response.status_code == 200, response.text
    layout = api.get(f"/api/v1/rooms/buildings/{building['id']}/layout").json()
    assert layout["floors"][0]["rooms"] == []
    assert layout["floors"][1]["rooms"][0]["id"] == room["id"]


def test_new_resources_require_the_existing_module_permissions(api, teacher):
    building, _ = building_floor(api)
    for path in (
        "school/study-fields",
        "school/group-study-field-rules",
        "rooms/buildings",
        "rooms/building-floors",
        f"rooms/buildings/{building['id']}/layout",
    ):
        assert teacher.get("/api/v1/" + path).status_code == 403
    assert (
        teacher.post(
            "/api/v1/rooms/buildings", json={"code": "B", "name": "B"}
        ).status_code
        == 403
    )


def test_timetable_can_be_published_without_legacy_distance_model(
    api, teacher, student
):
    data = setup_plan(api, teacher, student)
    draft = post(
        api,
        "timetable/timetable-versions",
        {
            "teaching_plan_id": data["plan"]["id"],
            "time_grid_id": data["grid"]["id"],
            "name": "Bez modelu vzdáleností",
        },
    )
    assert draft["distance_model_id"] is None
    assert draft["valid_from"] is None
    assert draft["valid_to"] is None
    draft_path = "/api/v1/timetable/timetable-versions/" + draft["id"]
    assert api.post(draft_path + "/publish").status_code == 422
    assert api.patch(draft_path, json={"valid_to": "2027-07-01"}).status_code == 422
    response = api.patch(draft_path, json={"valid_from": "2026-09-01"})
    assert response.status_code == 200, response.text
    assert response.json()["valid_to"] == "2027-07-01"
    deleted = api.delete(draft_path)
    assert deleted.status_code == 204, deleted.text
    path = "/api/v1/timetable/timetable-versions/" + data["version"]["id"]
    response = api.patch(path, json={"distance_model_id": None})
    assert response.status_code == 200, response.text
    assert publish(api, data)["distance_model_id"] is None
    response = api.post(
        path + "/clone-command",
        json={
            "name": "Kopie",
            "plan_name": "Kopie plánu",
            "command_id": str(uuid4()),
            "expected_revision": api.get(path + "/overview").json()["revision"],
        },
    )
    assert response.status_code == 201, response.text
    assert response.json()["distance_model_id"] is None


@pytest.mark.postgres
def test_upgrade_preserves_existing_school_and_room_data(api, engine):
    specialization = post(api, "school/specializations", {"code": "WEB", "name": "Web"})
    room = classroom(api)
    # Simulate the pre-upgrade schema inside the fixture's isolated test schema.
    with engine.begin() as connection:
        for statement in (
            "DROP TABLE group_study_field_rules",
            "ALTER TABLE specializations DROP COLUMN study_field_id",
            "ALTER TABLE class_enrollments DROP COLUMN study_field_id",
            "DROP TABLE study_fields",
            "ALTER TABLE rooms DROP COLUMN floor_id, DROP COLUMN x, "
            "DROP COLUMN y, DROP COLUMN width, DROP COLUMN height",
            "DROP TABLE building_floors",
            "DROP TABLE buildings",
            "ALTER TABLE timetable_versions "
            "ALTER COLUMN distance_model_id SET NOT NULL",
            "DELETE FROM schema_migrations WHERE version='20261120_10_school_layout'",
        ):
            connection.execute(text(statement))
    migrate(engine)
    migrate(engine)
    with engine.begin() as connection:
        migrate_school_layout(connection)
    assert (
        api.get("/api/v1/school/specializations/" + specialization["id"]).json()
        == specialization
    )
    assert api.get("/api/v1/rooms/" + room["id"]).json() == room
    assert api.get("/api/v1/school/study-fields").json() == []
    building_floor(api)
