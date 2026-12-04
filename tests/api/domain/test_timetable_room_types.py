"""Backend room constraints for timetable planning and placement."""

from uuid import uuid4

from tests.api.domain.test_er_workflows import post, setup_plan

BASE = "/api/v1/timetable"


def candidates_url(data):
    return (
        f"{BASE}/timetable-versions/{data['version']['id']}"
        f"/teaching-assignments/{data['assignment']['id']}/suitable-rooms"
    )


def make_room(api, code, room_type="LAB", **values):
    return post(
        api,
        "rooms",
        {"code": code, "room_type_code": room_type, "capacity": 10, **values},
    )


def prepare(api, teacher, student):
    data = setup_plan(api, teacher, student)
    for code in ("LAB", "STD"):
        post(api, "rooms/room-types", {"code": code, "name": code})
    response = api.patch(
        f"{BASE}/teaching-assignments/{data['assignment']['id']}",
        json={"required_room_type_code": "LAB"},
    )
    assert response.status_code == 200, response.text
    return data


def test_selected_room_type_is_checked_on_create_and_patch(api, teacher, student):
    data = prepare(api, teacher, student)
    wrong = make_room(api, "Standard", "STD")
    lab = make_room(api, "Laboratoř")
    entry = data["entries"][0]
    path = f"{BASE}/timetable-entries/{entry['id']}"
    response = api.patch(path, json={"expected_state": entry, "room_id": wrong["id"]})
    assert response.status_code == 422, response.text
    assert api.get(path).json() == entry
    payload = {key: value for key, value in entry.items() if key != "id"}
    payload.update(day_of_week=3, room_id=wrong["id"])
    assert api.post(f"{BASE}/timetable-entries", json=payload).status_code == 422
    payload["room_id"] = lab["id"]
    assert api.post(f"{BASE}/timetable-entries", json=payload).status_code == 201
    response = api.patch(path, json={"expected_state": entry, "room_id": lab["id"]})
    assert response.status_code == 200, response.text
    # An unassigned room is allowed while editing an incomplete draft.
    response = api.patch(
        path, json={"expected_state": response.json(), "room_id": None}
    )
    assert response.status_code == 200, response.text


def test_candidates_filter_type_activity_and_future_capacity_before_pagination(
    api, teacher, student, clients
):
    data = prepare(api, teacher, student)
    make_room(api, "0-wrong", "STD")
    make_room(api, "1-inactive", is_active=False)
    small = make_room(api, "2-small", capacity=1)
    large = make_room(api, "3-large", capacity=2)
    url = candidates_url(data)
    assert [r["id"] for r in api.get(url).json()] == [small["id"], large["id"]]
    later_student = clients("student")
    post(
        api,
        "school/class-enrollments",
        {
            "student_id": str(later_student.actor_id),
            "class_id": data["cls"]["id"],
            "valid_from": "2027-01-01",
        },
    )
    response = api.get(url, params={"limit": 1})
    assert response.status_code == 200, response.text
    assert [r["id"] for r in response.json()] == [large["id"]]
    assert api.get(url, params={"offset": 1}).json() == []
    priorities = api.get(
        f"{BASE}/timetable-versions/{data['version']['id']}/planning-priorities"
    ).json()
    assert priorities[0]["suitable_room_count"] == 1
    assert api.get(url, params={"limit": 0}).status_code == 422
    assert student.get(url).status_code == 403
    assert teacher.get(url).status_code == 403
    assert (
        api.get(url.replace(data["assignment"]["id"], str(uuid4()))).status_code == 404
    )
    # A shorter version only needs seats for its own validity interval.
    response = api.patch(
        f"{BASE}/timetable-versions/{data['version']['id']}",
        json={"valid_to": "2027-01-01"},
    )
    assert response.status_code == 200, response.text
    assert len(api.get(url).json()) == 2


def test_no_required_type_accepts_all_active_room_types_and_empty_result_is_valid(
    api, teacher, student
):
    data = prepare(api, teacher, student)
    standard = make_room(api, "Standard", "STD")
    assert api.get(candidates_url(data)).json() == []
    response = api.patch(
        f"{BASE}/teaching-assignments/{data['assignment']['id']}",
        json={"required_room_type_code": None},
    )
    assert response.status_code == 200, response.text
    assert [r["id"] for r in api.get(candidates_url(data)).json()] == [standard["id"]]
    entry = data["entries"][0]
    response = api.patch(
        f"{BASE}/timetable-entries/{entry['id']}",
        json={"expected_state": entry, "room_id": standard["id"]},
    )
    assert response.status_code == 200, response.text
