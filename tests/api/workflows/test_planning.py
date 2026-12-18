from uuid import uuid4

import pytest

from tests.api.factories.classbook import mark
from tests.api.factories.timetable import publish, setup_plan
from tests.api.support.http import post


def test_planning_batches(api, clients):
    from tests.api.factories.timetable import setup_plan

    data = setup_plan(api, clients("teacher", set()), clients("student", set()))
    post(api, "rooms/room-types", {"code": "LABX", "name": "Laboratoř"})
    rooms = [
        post(api, "rooms", dict(code=code, capacity=32, room_type_code="LABX"))["id"]
        for code in ["R01", "R02"]
    ]
    pair = dict(from_room_id=rooms[0], to_room_id=rooms[1])
    path = "/api/v1/rooms/transfer-times/"

    def confirm(url, request, wrapped=False):
        result = api.post(url + "preview", json=request)
        assert result.status_code == 200, result.text
        plan = result.json()
        assert plan["confirmation_available"], plan
        cmd = dict(
            expected_revision=plan["preview_revision"], command_id=str(uuid4())
        ) | ({"selection": request} if wrapped else request)
        result = api.post(url + "confirm", json=cmd)
        assert result.status_code == 200, result.text
        assert api.post(url + "confirm", json=cmd).json() == result.json()
        return result.json()

    times = {"changes": [pair | dict(seconds=42, source="Měření")]}
    confirm(path, times, True)
    assert api.post(path + "preview", json=times).json()["changes"] == []
    confirm(
        path,
        dict(
            distance_model_id=data["distances"]["id"],
            changes=[pair | dict(relative_cost=1.5)],
        ),
        True,
    )
    assignment = data["assignment"].copy()
    identity = assignment.pop("id")
    load = dict(
        assignment_id=identity,
        assignment=assignment,
        periods={data["weeks"][0]["id"]: 2},
    )
    url = "/api/v1/timetable/teaching-plans/" + data["plan"]["id"] + "/workloads/"
    result = confirm(url, {"changes": [load]})
    assert result["assignment_ids"] == [identity]


def test_occurrence_reservation(api, clients):
    from tests.api.factories.timetable import setup_plan

    data = setup_plan(api, clients("teacher", set()), clients("student", set()))
    interval = dict(
        starts_at="2027-01-05T08:00:00+01:00", ends_at="2027-01-05T08:45:00+01:00"
    )
    event = post(
        api,
        "school-calendar/events",
        dict(
            command_id=str(uuid4()),
            title="Projekt",
            target_group_ids=[data["group"]["id"]],
            **interval,
        ),
    )
    next_day = {k: v.replace("01-05", "01-06") for k, v in interval.items()}
    occurrence = post(
        api,
        "school-calendar/events/" + event["id"] + "/occurrences",
        dict(command_id=str(uuid4()), **next_day),
    )
    resource = post(
        api,
        "reservations/resources",
        dict(command_id=str(uuid4()), name="Projektor", kind="equipment"),
    )
    reservation = post(
        api,
        "reservations",
        dict(
            command_id=str(uuid4()),
            purpose="Projekt",
            resource_id=resource["id"],
            event_occurrence_id=occurrence["id"],
            **next_day,
        ),
    )
    result = api.get(
        "/api/v1/reservations/event-occurrences/" + occurrence["id"] + "/impact",
        params=interval,
    )
    assert result.status_code == 200, result.text
    assert result.json()[0]["reservation_id"] == reservation["id"]
    assert result.json()[0]["can_move"]
    preview = api.post(
        "/api/v1/timetable/calendar-events/" + event["id"] + "/move-preview",
        json=interval | dict(occurrence_id=occurrence["id"]),
    )
    assert preview.status_code == 200, preview.text
    assert preview.json()["reservation_moves"][0]["revision"] == reservation["revision"]
    assert preview.json()["reservation_decision"] == "review"
    assert (
        api.get("/api/v1/reservations").json()[0]["revision"] == reservation["revision"]
    )

    booking = post(
        api,
        "reservations",
        dict(
            command_id=str(uuid4()),
            purpose="Jiná akce",
            resource_id=resource["id"],
            **interval,
        ),
    )
    path = "/api/v1/timetable/calendar-events/" + event["id"] + "/move-preview"
    proposal = interval | dict(occurrence_id=occurrence["id"])
    conflict = api.post(path, json=proposal)
    assert conflict.json()["reservation_decision"] == "conflict"
    assert booking["id"] not in conflict.text
    assert conflict.json()["reservation_moves"][0]["can_move"] is False
    assert not conflict.json()["applied"]


def test_next_year_enrollment_has_bounded_end(api, teacher, student):
    data = setup_plan(api, teacher, student)
    enrollment = api.get("/api/v1/school/class-enrollments").json()[0]
    assert enrollment["valid_to"] == "2027-07-01"
    assert data["version"]["valid_to"] == "2027-07-01"
    year = post(
        api,
        "school/school-years",
        {
            "name": "2027/2028",
            "starts_on": "2027-09-01",
            "ends_on": "2028-07-01",
        },
    )
    cls = post(api, "school/classes", {"school_year_id": year["id"], "name": "2.A"})
    post(
        api,
        "school/class-enrollments",
        {
            "student_id": str(student.actor_id),
            "class_id": cls["id"],
            "valid_from": "2027-09-01",
        },
    )


def test_required_room_type_blocks_publication_without_room(api, teacher, student):
    data = setup_plan(api, teacher, student)
    post(api, "rooms/room-types", {"code": "LAB", "name": "Laboratoř"})
    response = api.patch(
        f"/api/v1/timetable/teaching-assignments/{data['assignment']['id']}",
        json={"required_room_type_code": "LAB"},
    )
    assert response.status_code == 200
    response = api.post(
        f"/api/v1/timetable/timetable-versions/{data['version']['id']}/publish"
    )
    assert response.status_code == 422
    assert "místnost" in response.json()["error"]["message"]


def test_schedule_keeps_moved_and_cancelled_lessons(api, teacher, student):
    data = setup_plan(api, teacher, student)
    publish(api, data)
    occurrence = post(
        api,
        "timetable/lesson-occurrences",
        {
            "timetable_entry_id": data["entries"][0]["id"],
            "scheduled_date": "2026-09-01",
        },
    )
    post(
        api,
        "timetable/lesson-changes",
        {
            "lesson_occurrence_id": occurrence["id"],
            "change_type": "modified",
            "replacement_date": "2026-09-07",
        },
    )
    path = "/api/v1/timetable/schedule"
    moved = student.get(
        path, params={"date_from": "2026-09-07", "date_to": "2026-09-08"}
    ).json()
    assert len(moved) == 1
    assert moved[0]["scheduled_date"] == "2026-09-01"
    assert moved[0]["change_type"] == "modified"
    assert moved[0]["original_starts_at"].startswith("2026-09-01")
    assert (
        student.get(
            path, params={"date_from": "2026-09-01", "date_to": "2026-09-02"}
        ).json()
        == []
    )
    post(
        api,
        "timetable/lesson-changes",
        {
            "lesson_occurrence_id": post(
                api,
                "timetable/lesson-occurrences",
                {
                    "timetable_entry_id": data["entries"][0]["id"],
                    "scheduled_date": "2026-09-08",
                },
            )["id"],
            "change_type": "cancelled",
        },
    )
    params = {"date_from": "2026-09-08", "date_to": "2026-09-09"}
    assert student.get(path, params=params).json() == []
    assert (
        student.get(path, params=params | {"include_cancelled": True}).json()[0][
            "change_type"
        ]
        == "cancelled"
    )


def test_timetable_edit_rejects_stale_state(api, teacher, student):
    data = setup_plan(api, teacher, student)
    entry = data["entries"][0]
    path = f"/api/v1/timetable/timetable-entries/{entry['id']}"
    assert api.patch(path, json={"day_of_week": 3}).status_code == 422
    payload = {"day_of_week": 3, "expected_state": entry}
    assert api.patch(path, json=payload).status_code == 200
    assert api.patch(path, json=payload).status_code == 409


def test_custom_role_school_scope_does_not_combine_permissions(api, student, clients):
    response = api.post(
        "/api/v1/admin/roles",
        json={
            "code": "custom_teacher",
            "name": "Vyučující",
            "school_role_code": "teacher",
            "permission_codes": ["timetable.read", "classbook.read", "classbook.write"],
        },
    )
    assert response.status_code == 201, response.text
    teacher = clients("custom_teacher")
    data = setup_plan(api, teacher, student)
    publish(api, data)
    response = teacher.get(
        "/api/v1/timetable/schedule",
        params={
            "date_from": "2026-09-01",
            "date_to": "2026-09-02",
        },
    )
    assert response.status_code == 200 and len(response.json()) == 1
    lesson = post(
        teacher,
        "classbook/lessons",
        {
            "group_id": data["group"]["id"],
            "subject_id": data["subject"]["id"],
            "actual_teacher_id": str(teacher.actor_id),
            "starts_at": "2026-09-01T08:00:00+02:00",
            "ends_at": "2026-09-01T08:45:00+02:00",
        },
    )
    assert teacher.get(f"/api/v1/classbook/lessons/{lesson['id']}").status_code == 200
    assert mark(teacher, lesson, student).status_code == 403


@pytest.mark.postgres
def test_migration_bounds_existing_annual_intervals(api, teacher, student, engine):
    from server.compat.migrations import migrate
    from sqlalchemy import text

    data = setup_plan(api, teacher, student)
    publish(api, data)
    with engine.begin() as connection:
        connection.execute(
            text("ALTER TABLE timetable_versions DISABLE TRIGGER guard_er_history")
        )
        connection.execute(text("UPDATE timetable_versions SET valid_to=NULL"))
        connection.execute(
            text("ALTER TABLE timetable_versions ENABLE TRIGGER guard_er_history")
        )
        connection.execute(text("UPDATE class_enrollments SET valid_to=NULL"))
        connection.execute(
            text(
                "DELETE FROM schema_migrations "
                "WHERE version='20261113_07_annual_intervals'"
            )
        )
    migrate(engine)
    assert (
        api.get("/api/v1/school/class-enrollments").json()[0]["valid_to"]
        == "2027-07-01"
    )
    version = api.get(
        f"/api/v1/timetable/timetable-versions/{data['version']['id']}"
    ).json()
    assert version["status"] == "published" and version["valid_to"] == "2027-07-01"


def test_historical_membership_change_still_rejects_student_collision(
    api, teacher, student, clients
):
    data = setup_plan(api, teacher, student)
    other = clients("teacher")
    group = post(
        api,
        "school/teaching-groups",
        {
            "school_year_id": data["year"]["id"],
            "name": "Druhá skupina",
            "membership_mode": "explicit",
        },
    )
    assignment = post(
        api,
        "timetable/teaching-assignments",
        {
            "teaching_plan_id": data["plan"]["id"],
            "group_id": group["id"],
            "subject_id": data["subject"]["id"],
            "teacher_id": str(other.actor_id),
        },
    )
    for week in data["weeks"]:
        post(
            api,
            "timetable/teaching-assignment-weeks",
            {
                "teaching_assignment_id": assignment["id"],
                "cycle_week_id": week["id"],
                "periods": 1,
            },
        )
        post(
            api,
            "timetable/timetable-entries",
            {
                "timetable_version_id": data["version"]["id"],
                "teaching_assignment_id": assignment["id"],
                "cycle_week_id": week["id"],
                "day_of_week": 2,
                "time_slot_id": data["slot"]["id"],
            },
        )
    publish(api, data)
    response = api.post(
        "/api/v1/school/teaching-group-memberships",
        json={
            "group_id": group["id"],
            "student_id": str(student.actor_id),
            "valid_from": "2026-09-01",
            "valid_to": "2026-09-02",
        },
    )
    assert response.status_code == 409, response.text
    assert api.get("/api/v1/school/teaching-group-memberships").json() == []


def test_current_room_type_does_not_revalidate_archived_requirements(
    api, teacher, student, monkeypatch
):
    from datetime import UTC, datetime

    data = setup_plan(api, teacher, student)
    post(api, "rooms/room-types", {"code": "LAB", "name": "Laboratoř"})
    post(api, "rooms/room-types", {"code": "STD", "name": "Běžná učebna"})
    room = post(
        api,
        "rooms",
        {"code": "A1", "name": "Laboratoř", "capacity": 30, "room_type_code": "LAB"},
    )
    api.patch(
        f"/api/v1/timetable/teaching-assignments/{data['assignment']['id']}",
        json={"required_room_type_code": "LAB"},
    )
    for entry in data["entries"]:
        response = api.patch(
            f"/api/v1/timetable/timetable-entries/{entry['id']}",
            json={"room_id": room["id"], "expected_state": entry},
        )
        assert response.status_code == 200, response.text
    publish(api, data)
    response = api.post(
        f"/api/v1/timetable/timetable-versions/{data['version']['id']}/close",
        json={"valid_to": "2026-09-02"},
    )
    assert response.status_code == 200, response.text
    for module in (
        "bod_timetable.invariants",
        "bod_timetable.services",
    ):
        monkeypatch.setattr(
            module + ".utcnow",
            lambda: datetime(2028, 1, 1, tzinfo=UTC),
        )
    response = api.patch(f"/api/v1/rooms/{room['id']}", json={"room_type_code": "STD"})
    assert response.status_code == 200, response.text
    enrollment = api.get("/api/v1/school/class-enrollments").json()[0]
    response = api.patch(
        f"/api/v1/school/class-enrollments/{enrollment['id']}",
        json={"valid_to": "2026-09-03"},
    )
    assert response.status_code == 200, response.text
