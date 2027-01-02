from uuid import uuid4

from tests.api.factories.grading import scope
from tests.api.factories.timetable import make_room, publish, setup_plan
from tests.api.support.http import post


def test_published_occurrence_preserves_identity(api, teacher, student):
    data = setup_plan(api, teacher, student)
    plan = data["plan"]["id"]
    response = api.post(f"/api/v1/timetable/teaching-plans/{plan}/regenerate-calendar")
    assert response.status_code == 200, response.text
    assert response.json()
    publish(api, data)
    occurrence = post(
        api,
        "timetable/lesson-occurrences",
        {
            "timetable_entry_id": data["entries"][0]["id"],
            "scheduled_date": "2026-09-01",
        },
    )
    path = "/api/v1/timetable/lesson-occurrences/" + occurrence["id"]
    assert api.patch(path, json={"scheduled_date": "2026-09-02"}).status_code == 422
    assert api.delete(path).status_code == 409
    assert api.get(path).json() == occurrence


def test_manage_excuse_reason_preserves_requester(api, student):
    row = post(
        api,
        "classbook/absence-excuse-requests",
        {
            "requested_by": str(api.actor_id),
            "student_id": str(student.actor_id),
            "reason": "Nemoc",
        },
    )
    path = "/api/v1/classbook/absence-excuse-requests/" + row["id"]
    response = api.patch(path, json={"reason": "Kontrola u lékaře"})
    assert response.status_code == 200, response.text
    updated = api.get(path).json()
    assert updated["reason"] == "Kontrola u lékaře"
    assert updated["requested_by"] == str(api.actor_id)


def exercise_record(api, collection, values, changes, key="{id}"):
    created = post(api, collection, values)
    path = f"/api/v1/{collection}/" + key.format(**created)
    assert api.get(path).json() == created
    if changes:
        updated = api.patch(path, json=changes)
        assert updated.status_code == 200, updated.text
        actual = api.get(path).json()
        for field, value in changes.items():
            assert str(actual[field]) == str(value)
    deleted = api.delete(path)
    assert deleted.is_success, deleted.text
    assert api.get(path).status_code == 404


def test_catalog_record_lifecycle(api):
    for name in (
        "school/subjects",
        "school/study-fields",
        "school/specializations",
        "rooms/buildings",
        "rooms/room-types",
    ):
        exercise_record(
            api,
            name,
            {"name": "Ateliér", "code": "ART"},
            {"name": "Výtvarná výchova"},
            "{code}" if name == "rooms/room-types" else "{id}",
        )
    for name in ("timetable/time-grids", "rooms/room-distance-models"):
        exercise_record(api, name, {"name": "Škola"}, {"name": "Hlavní budova"})
    exercise_record(
        api,
        "school/school-years",
        {"name": "2026", "starts_on": "2026-09-01", "ends_on": "2027-08-31"},
        {"name": "2026/2027"},
    )


def test_group_and_room_records(api, teacher, student):
    data = setup_plan(api, teacher, student)
    year = data["year"]["id"]
    exercise_record(
        api, "school/classes", {"school_year_id": year, "name": "1.B"}, {"name": "1.C"}
    )
    exercise_record(
        api,
        "school/teaching-groups",
        {"school_year_id": year, "name": "Laboratoř", "membership_mode": "explicit"},
        {"name": "Cvičení"},
    )
    exercise_record(
        api,
        "school/group-divisions",
        {
            "class_id": data["cls"]["id"],
            "method": "manual",
            "effective_from": "2026-09-01",
            "name": "Jazyky",
        },
        {"name": "Angličtina"},
    )
    post(api, "rooms/room-types", {"name": "Laboratoř", "code": "LAB"})
    a, b = [make_room(api, code)["id"] for code in ("A", "B")]
    exercise_record(
        api,
        "rooms/group-home-rooms",
        {"group_id": data["group"]["id"], "room_id": a},
        {"room_id": b},
        "{group_id}",
    )
    exercise_record(
        api,
        "rooms/room-unavailability",
        {
            "room_id": a,
            "starts_at": "2027-02-01T10:00:00Z",
            "ends_at": "2027-02-01T12:00:00Z",
        },
        {"reason": "Údržba"},
    )
    exercise_record(
        api,
        "rooms/room-connections",
        {
            "distance_model_id": data["distances"]["id"],
            "from_room_id": a,
            "to_room_id": b,
            "relative_cost": 1,
        },
        {"relative_cost": "2.000"},
        "{distance_model_id}/{from_room_id}/{to_room_id}",
    )


def test_planning_and_grading_lookups_share_the_school_context(api, clients, student):
    teacher = clients("teacher", {"grading.write"})
    data = setup_plan(api, teacher, student)
    publish(api, data)
    version = data["version"]["id"]
    year = {"school_year_id": data["year"]["id"]}
    day = "2026-09-01"
    course = scope(data)
    for endpoint, query in [
        ("timetable/planning-resources", year),
        (f"timetable/timetable-versions/{version}/generation-runs", {}),
        (
            f"timetable/timetable-versions/{version}/lunch-breaks",
            {"date_from": day, "date_to": "2026-09-04"},
        ),
        ("school/unassigned-students", year | {"on_date": day}),
        (f"school/students/{student.actor_id}/retired-class-enrollments", {}),
        (f"school/students/{student.actor_id}/retired-group-memberships", {}),
        ("grading/gradebook", course | {"roster_on": day}),
        ("grading/management/assessment-coverage", course),
        (
            "grading/adjustments/for-teaching",
            {
                "group_id": course["group_id"],
                "subject_id": course["subject_id"],
                "student_id": str(student.actor_id),
                "on_date": day,
            },
        ),
    ]:
        caller = api
        if endpoint == "grading/adjustments/for-teaching":
            assert api.get("/api/v1/" + endpoint, params=query).status_code == 403
            caller = teacher
        response = caller.get("/api/v1/" + endpoint, params=query)
        assert response.status_code == 200, (endpoint, response.text)


def test_empty_equipment_schedule_is_available(api):

    resource = post(
        api,
        "reservations/resources",
        {
            "command_id": str(uuid4()),
            "name": "Notebooky",
            "kind": "equipment",
            "capacity": 2,
        },
    )
    query = {
        "starts_at": "2027-01-05T08:00:00+01:00",
        "ends_at": "2027-01-05T09:00:00+01:00",
    }
    for suffix in (
        "available",
        resource["id"] + "/availability",
        resource["id"] + "/occupancy",
    ):
        response = api.get("/api/v1/reservations/resources/" + suffix, params=query)
        assert response.status_code == 200, response.text
