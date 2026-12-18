from datetime import UTC, datetime
from uuid import uuid4

import bod_rooms.routes.search as room_search

from tests.api.factories.timetable import publish, setup_plan
from tests.api.support.http import post


def test_equipment_lifecycle_and_availability_filter(api, teacher, student):
    room_type = post(api, "rooms/room-types", {"code": "STD", "name": "Třída"})
    room = post(
        api,
        "rooms",
        {"code": "A101", "room_type_code": room_type["code"], "capacity": 30},
    )
    other_room = post(
        api,
        "rooms",
        {"code": "A102", "room_type_code": room_type["code"], "capacity": 30},
    )
    base = "/api/v1/rooms/equipment"
    item = {"command_id": str(uuid4()), "code": "projector", "name": "Projektor"}
    assert student.post(base + "/types", json=item).status_code == 403
    created = api.post(base + "/types", json=item)
    assert created.status_code == 201, created.text
    assert api.post(base + "/types", json=item).json() == created.json()
    payload = {
        "command_id": str(uuid4()),
        "room_id": room["id"],
        "equipment_code": "projector",
        "quantity": 2,
        "reason": "Inventura",
    }
    fixed = api.post(base + "/fixed", json=payload)
    assert fixed.status_code == 200, fixed.text
    assert fixed.json()["reservable_resource"] is False
    assert api.post(base + "/fixed", json=payload).json() == fixed.json()
    assert (
        api.post(
            base + "/fixed", json=payload | {"command_id": str(uuid4()), "quantity": 3}
        ).status_code
        == 409
    )
    updated = api.post(
        base + "/fixed",
        json=payload
        | {
            "command_id": str(uuid4()),
            "quantity": 3,
            "expected_revision": fixed.json()["revision"],
        },
    )
    assert updated.status_code == 200
    availability = "/api/v1/rooms/availability"
    params = {
        "starts_at": "2026-09-01T10:00:00+02:00",
        "ends_at": "2026-09-01T11:00:00+02:00",
        "equipment_code": "projector",
        "minimum_equipment_quantity": 3,
    }
    assert student.get(availability, params=params).status_code == 403
    found = teacher.get(availability, params=params)
    assert found.status_code == 200, found.text
    assert [row["id"] for row in found.json()] == [room["id"]]
    assert other_room["id"] not in [row["id"] for row in found.json()]
    removed = api.post(
        base + "/fixed/remove",
        json={
            "command_id": str(uuid4()),
            "expected_revision": updated.json()["revision"],
            "room_id": room["id"],
            "equipment_code": "projector",
            "reason": "Vyřazení",
        },
    )
    assert removed.status_code == 200, removed.text
    assert removed.json()["removed"] is True
    assert teacher.get(availability, params=params).json() == []


def test_room_impact_and_occupancy_include_published_lessons(
    api, teacher, student, monkeypatch
):
    monkeypatch.setattr(room_search, "utcnow", lambda: datetime(2026, 8, 1, tzinfo=UTC))
    data = setup_plan(api, teacher, student)
    post(api, "rooms/room-types", {"code": "STD", "name": "Třída"})
    room = post(api, "rooms", {"code": "A101", "room_type_code": "STD", "capacity": 10})
    entry = data["entries"][0]
    patched = api.patch(
        f"/api/v1/timetable/timetable-entries/{entry['id']}",
        json={"expected_state": entry, "room_id": room["id"]},
    )
    assert patched.status_code == 200, patched.text
    publish(api, data)
    dates = {
        "starts_at": "2026-09-01T08:00:00+02:00",
        "ends_at": "2026-09-01T08:45:00+02:00",
    }
    availability = teacher.get("/api/v1/rooms/availability", params=dates)
    assert availability.status_code == 200, availability.text
    row = next(item for item in availability.json() if item["id"] == room["id"])
    assert row["status"] == "occupied"
    assert "timetable_occupied" in row["reasons"]
    endpoint = f"/api/v1/rooms/{room['id']}/impact-preview"
    payload = dates | {"changes": {"capacity": 1}}
    assert student.post(endpoint, json=payload).status_code == 403
    result = api.post(endpoint, json=payload)
    assert result.status_code == 200, result.text
    assert "timetable" in result.json()["sources_checked"]
    assert len(result.json()["impacts"]) == 1
    assert result.json()["impacts"][0]["object_id"] == entry["id"]
    assert "capacity_review" in result.json()["impacts"][0]["reasons"]


def test_directed_transfer_times_are_revisioned_and_removable(api, teacher, student):
    room_type = post(api, "rooms/room-types", {"code": "STD", "name": "Třída"})
    rooms = [
        post(
            api,
            "rooms",
            {"code": name, "room_type_code": room_type["code"], "capacity": 10},
        )
        for name in ("A101", "A102")
    ]
    base = "/api/v1/rooms/transfer-times"
    url = f"{base}/{rooms[0]['id']}/{rooms[1]['id']}"
    assert student.get(url).status_code == 403
    assert teacher.get(url).status_code == 403
    empty = api.get(url)
    assert empty.status_code == 200
    assert empty.json()["known"] is False
    payload = {
        "command_id": str(uuid4()),
        "expected_revision": empty.json()["revision"],
        "seconds": 120,
        "source": "Změření trasy",
    }
    saved = api.put(url, json=payload)
    assert saved.status_code == 200, saved.text
    assert saved.json()["known"] is True
    assert saved.json()["seconds"] == 120
    assert api.put(url, json=payload).json() == saved.json()
    assert api.put(url, json=payload | {"command_id": str(uuid4())}).status_code == 409
    reverse = api.get(f"{base}/{rooms[1]['id']}/{rooms[0]['id']}")
    assert reverse.json()["known"] is False
    assert len(api.get(base, params={"from_room_id": rooms[0]["id"]}).json()) == 1
    removed = api.post(
        url + "/remove",
        json={
            "command_id": str(uuid4()),
            "expected_revision": saved.json()["revision"],
        },
    )
    assert removed.status_code == 200, removed.text
    assert removed.json()["known"] is False
    assert api.get(url).json()["known"] is False
