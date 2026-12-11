"""Timetable audit: cross-plan integrity and parallel, mixed-class teaching."""

from datetime import UTC, datetime
from typing import Any

import pytest
from bod_core.audit.models import AuditEvent
from sqlalchemy import text
from sqlmodel import Session, select

from .test_er_workflows import post, publish, setup_plan

BASE = "/api/v1/timetable"


def test_used_cycle_week_cannot_move_to_another_plan(api, teacher, student, engine):
    data = setup_plan(api, teacher, student)
    other_plan = post(
        api,
        "timetable/teaching-plans",
        {
            "school_year_id": data["year"]["id"],
            "name": "Jiný plán",
            "cycle_anchor_monday": "2026-08-31",
        },
    )
    path = f"{BASE}/teaching-cycle-weeks/{data['weeks'][0]['id']}"
    before = api.get(path).json()
    with Session(engine) as db:
        audit_count = len(db.exec(select(AuditEvent)).all())
    response = api.patch(path, json={"teaching_plan_id": other_plan["id"]})
    assert response.status_code == 409, response.text
    assert api.get(path).json() == before
    with Session(engine) as db:
        assert len(db.exec(select(AuditEvent)).all()) == audit_count
    publish(api, data)


def test_used_block_cannot_change_cycle_week(api, teacher, student, clients):
    data = parallel_plan(api, teacher, student, clients)
    block = api.get(f"{BASE}/teaching-blocks").json()[0]
    path = f"{BASE}/teaching-blocks/{block['id']}"
    response = api.patch(path, json={"cycle_week_id": data["weeks"][1]["id"]})
    assert response.status_code == 409, response.text
    assert api.get(path).json() == block
    publish(api, data)


def test_populated_plan_cannot_change_school_year(api, teacher, student):
    data = setup_plan(api, teacher, student)
    year = post(
        api,
        "school/school-years",
        {"name": "2027/2028", "starts_on": "2027-09-01", "ends_on": "2028-07-01"},
    )
    path = f"{BASE}/teaching-plans/{data['plan']['id']}"
    before = api.get(path).json()
    response = api.patch(path, json={"school_year_id": year["id"]})
    assert response.status_code == 409, response.text
    assert api.get(path).json() == before
    publish(api, data)

    empty = post(
        api,
        "timetable/teaching-plans",
        {
            "school_year_id": data["year"]["id"],
            "name": "Prázdný plán",
            "cycle_anchor_monday": "2026-08-31",
        },
    )
    response = api.patch(
        f"{BASE}/teaching-plans/{empty['id']}", json={"school_year_id": year["id"]}
    )
    assert response.status_code == 200, response.text
    assert response.json()["school_year_id"] == year["id"]


def test_deleting_substitution_cannot_restore_an_unavailable_teacher(
    api, teacher, student, clients, engine
):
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
    replacement = clients("teacher")
    change = post(
        api,
        "timetable/lesson-changes",
        {
            "lesson_occurrence_id": occurrence["id"],
            "change_type": "modified",
            "replacement_teacher_id": str(replacement.actor_id),
        },
    )
    absence = post(
        api,
        "timetable/teacher-unavailability",
        {
            "teacher_id": str(teacher.actor_id),
            "starts_at": "2026-09-01T08:00:00+02:00",
            "ends_at": "2026-09-01T08:45:00+02:00",
        },
    )
    with Session(engine) as db:
        audit_count = len(db.exec(select(AuditEvent)).all())
    path = f"{BASE}/lesson-changes/{change['id']}"
    response = api.delete(path)
    assert response.status_code == 409, response.text
    assert api.get(path).json() == change
    with Session(engine) as db:
        assert len(db.exec(select(AuditEvent)).all()) == audit_count
    assert (
        api.delete(f"{BASE}/teacher-unavailability/{absence['id']}").status_code == 204
    )
    assert api.delete(path).status_code == 204


@pytest.mark.parametrize(
    "change", ["version_grid", "version_plan", "slot", "assignment"]
)
@pytest.mark.parametrize("used", [True, False])
def test_parent_changes_cannot_orphan_existing_placements(
    api, teacher, student, change, used
):
    data = setup_plan(api, teacher, student)
    grid = post(api, "timetable/time-grids", {"name": "Jiné zvonění"})
    plan = post(
        api,
        "timetable/teaching-plans",
        {
            "school_year_id": data["year"]["id"],
            "name": "Jiný plán",
            "cycle_anchor_monday": "2026-08-31",
        },
    )
    path, payload = {
        "version_grid": (
            f"timetable-versions/{data['version']['id']}",
            {"time_grid_id": grid["id"]},
        ),
        "version_plan": (
            f"timetable-versions/{data['version']['id']}",
            {"teaching_plan_id": plan["id"]},
        ),
        "slot": (
            f"time-slots/{data['slot']['id']}",
            {"time_grid_id": grid["id"]},
        ),
        "assignment": (
            f"teaching-assignments/{data['assignment']['id']}",
            {"teaching_plan_id": plan["id"]},
        ),
    }[change]
    if not used:
        for entry in data["entries"]:
            assert (
                api.delete(f"{BASE}/timetable-entries/{entry['id']}").status_code == 204
            )
        for week in data["weeks"]:
            assert (
                api.delete(
                    f"{BASE}/teaching-assignment-weeks/{data['assignment']['id']}/{week['id']}"
                ).status_code
                == 204
            )
    before = api.get(f"{BASE}/{path}").json()
    response = api.patch(f"{BASE}/{path}", json=payload)
    assert response.status_code == (409 if used else 200), response.text
    if used:
        assert api.get(f"{BASE}/{path}").json() == before
    else:
        assert all(response.json()[key] == value for key, value in payload.items())
    view = api.get(f"{BASE}/timetable-versions/{data['version']['id']}/overview")
    assert view.status_code == 200, view.text
    if used:
        publish(api, data)


def parallel_plan(api, teacher, student, clients) -> dict[str, Any]:
    """Three specializations, each mixing students from two registration classes."""
    data = setup_plan(api, teacher, student)
    other_class = post(
        api,
        "school/classes",
        {"school_year_id": data["year"]["id"], "name": "1.B"},
    )
    teachers = [teacher, clients("teacher"), clients("teacher")]
    students = [student, *[clients("student") for _ in range(5)]]
    groups, rooms, assignments, entries = [], [], [], []
    post(api, "rooms/room-types", {"code": "LAB", "name": "Laboratoř"})
    second_slot = post(
        api,
        "timetable/time-slots",
        {
            "time_grid_id": data["grid"]["id"],
            "position": 2,
            "start_time": "08:55",
            "end_time": "09:40",
        },
    )
    first_enrollment = api.get("/api/v1/school/class-enrollments").json()[0]
    for index in range(3):
        specialization = post(
            api,
            "school/specializations",
            {"code": f"S{index}", "name": f"Zaměření {index}"},
        )
        group = post(
            api,
            "school/teaching-groups",
            {
                "school_year_id": data["year"]["id"],
                "name": f"Cvičení {index}",
                "membership_mode": "explicit",
            },
        )
        groups.append(group)
        for offset in range(2):
            pupil = students[2 * index + offset]
            if index == offset == 0:
                response = api.patch(
                    "/api/v1/school/class-enrollments/" + first_enrollment["id"],
                    json={"specialization_id": specialization["id"]},
                )
                assert response.status_code == 200, response.text
            else:
                post(
                    api,
                    "school/class-enrollments",
                    {
                        "student_id": str(pupil.actor_id),
                        "class_id": (data["cls"] if offset == 0 else other_class)["id"],
                        "specialization_id": specialization["id"],
                        "valid_from": "2026-09-01",
                    },
                )
            post(
                api,
                "school/teaching-group-memberships",
                {
                    "group_id": group["id"],
                    "student_id": str(pupil.actor_id),
                    "valid_from": "2026-09-01",
                },
            )
        rooms.append(
            post(
                api,
                "rooms",
                {"code": f"LAB{index}", "capacity": 2, "room_type_code": "LAB"},
            )
        )
        assignment_payload = {
            "teaching_plan_id": data["plan"]["id"],
            "group_id": group["id"],
            "subject_id": data["subject"]["id"],
            "teacher_id": str(teachers[index].actor_id),
            "required_room_type_code": "LAB",
        }
        if index == 0:
            response = api.patch(
                f"{BASE}/teaching-assignments/{data['assignment']['id']}",
                json=assignment_payload,
            )
            assert response.status_code == 200, response.text
            assignment = response.json()
            response = api.patch(
                f"{BASE}/teaching-assignment-weeks/{assignment['id']}/{data['weeks'][0]['id']}",
                json={"periods": 2},
            )
            assert response.status_code == 200, response.text
            for entry in data["entries"]:
                response = api.patch(
                    f"{BASE}/timetable-entries/{entry['id']}",
                    json={"room_id": rooms[index]["id"], "expected_state": entry},
                )
                assert response.status_code == 200, response.text
                if entry["cycle_week_id"] == data["weeks"][0]["id"]:
                    entries.append(response.json())
        else:
            assignment = post(api, "timetable/teaching-assignments", assignment_payload)
            post(
                api,
                "timetable/teaching-assignment-weeks",
                {
                    "teaching_assignment_id": assignment["id"],
                    "cycle_week_id": data["weeks"][0]["id"],
                    "periods": 2,
                },
            )
        if index:
            post(
                api,
                "timetable/teaching-assignment-weeks",
                {
                    "teaching_assignment_id": assignment["id"],
                    "cycle_week_id": data["weeks"][1]["id"],
                    "periods": 0,
                },
            )
        assignments.append(assignment)
        for slot in [second_slot] if index == 0 else [data["slot"], second_slot]:
            entries.append(
                post(
                    api,
                    "timetable/timetable-entries",
                    {
                        "timetable_version_id": data["version"]["id"],
                        "teaching_assignment_id": assignment["id"],
                        "cycle_week_id": data["weeks"][0]["id"],
                        "day_of_week": 2,
                        "time_slot_id": slot["id"],
                        "room_id": rooms[index]["id"],
                    },
                )
            )
    block = post(
        api,
        "timetable/teaching-blocks",
        {"cycle_week_id": data["weeks"][0]["id"], "name": "Souběžná cvičení"},
    )
    for assignment in assignments:
        post(
            api,
            "timetable/teaching-block-members",
            {
                "block_id": block["id"],
                "teaching_assignment_id": assignment["id"],
                "cycle_week_id": data["weeks"][0]["id"],
            },
        )
    return data | dict(
        groups=groups,
        rooms=rooms,
        assignments=assignments,
        parallel_entries=entries,
        teachers=teachers,
        students=students,
    )


def test_three_mixed_class_specializations_run_in_parallel(
    api, teacher, student, clients
):
    data = parallel_plan(api, teacher, student, clients)
    response = api.get(f"{BASE}/timetable-versions/{data['version']['id']}/diagnostics")
    assert response.status_code == 200, response.text
    assert not any(issue["severity"] == "error" for issue in response.json()["issues"])
    publish(api, data)
    params = {"date_from": "2026-09-01", "date_to": "2026-09-02"}
    lessons = api.get(f"{BASE}/schedule", params=params).json()
    assert len(lessons) == 6
    assert len({lesson["room_id"] for lesson in lessons}) == 3
    assert len({lesson["teacher_id"] for lesson in lessons}) == 3
    assert len({(lesson["starts_at"], lesson["ends_at"]) for lesson in lessons}) == 2
    for pupil in data["students"]:
        personal = pupil.get(f"{BASE}/schedule", params=params)
        assert personal.status_code == 200, personal.text
        assert len(personal.json()) == 2


@pytest.mark.parametrize(
    "problem", ["teacher", "room", "students", "terms", "capacity", "length"]
)
def test_parallel_block_rejects_resource_and_disjunction_errors(
    api, teacher, student, clients, problem
):
    data = parallel_plan(api, teacher, student, clients)
    entry = data["parallel_entries"][2]
    if problem == "teacher":
        response = api.patch(
            f"{BASE}/teaching-assignments/{data['assignments'][1]['id']}",
            json={"teacher_id": str(teacher.actor_id)},
        )
    elif problem in {"room", "terms"}:
        payload = (
            {"room_id": data["rooms"][0]["id"]}
            if problem == "room"
            else {"day_of_week": 3}
        )
        response = api.patch(
            f"{BASE}/timetable-entries/{entry['id']}",
            json=payload | {"expected_state": entry},
        )
    elif problem == "length":
        assert (
            api.delete(
                f"{BASE}/timetable-entries/{data['parallel_entries'][-1]['id']}"
            ).status_code
            == 204
        )
        response = api.patch(
            f"{BASE}/teaching-assignment-weeks/{data['assignments'][2]['id']}/{data['weeks'][0]['id']}",
            json={"periods": 1},
        )
    else:
        # Capacity grows in the middle of the year; a different group's student
        # creates a disjunction violation only after the membership starts.
        pupil = data["students"][0] if problem == "students" else clients("student")
        response = api.post(
            "/api/v1/school/teaching-group-memberships",
            json={
                "group_id": data["groups"][1]["id"],
                "student_id": str(pupil.actor_id),
                "valid_from": "2027-01-01",
            },
        )
        if problem == "students":
            # Keep capacity valid to isolate the overlapping-student check.
            assert (
                api.patch(
                    "/api/v1/rooms/" + data["rooms"][1]["id"], json={"capacity": 3}
                ).status_code
                == 200
            )
    assert response.status_code in {200, 201}, response.text
    response = api.post(f"{BASE}/timetable-versions/{data['version']['id']}/publish")
    assert response.status_code == (
        409 if problem in {"teacher", "room", "students"} else 422
    ), response.text
    assert (
        api.get(f"{BASE}/teaching-plans/{data['plan']['id']}").json()["frozen_at"]
        is None
    )
    assert (
        api.get(f"{BASE}/timetable-versions/{data['version']['id']}").json()["status"]
        == "draft"
    )


def test_generated_memberships_cannot_create_historical_student_collisions(
    api, teacher, student, clients, monkeypatch
):
    from bod_timetable import invariants, services

    # The affected published version is entirely in the past.
    def now():
        return datetime(2027, 3, 1, tzinfo=UTC)

    monkeypatch.setattr(invariants, "utcnow", now)
    monkeypatch.setattr(services, "utcnow", now)
    data = setup_plan(api, teacher, student)
    assert (
        api.patch(
            f"{BASE}/timetable-versions/{data['version']['id']}",
            json={"valid_to": "2026-10-01"},
        ).status_code
        == 200
    )
    division = post(
        api,
        "school/group-divisions",
        {
            "class_id": data["cls"]["id"],
            "name": "Dělení",
            "method": "alphabetical",
            "effective_from": "2026-09-01",
        },
    )
    groups = [
        post(
            api,
            "school/teaching-groups",
            {
                "school_year_id": data["year"]["id"],
                "name": f"Skupina {i}",
                "membership_mode": "explicit",
                "division_id": division["id"],
                "position": i,
            },
        )
        for i in (1, 2)
    ]
    other_teacher = clients("teacher")
    assignment = post(
        api,
        "timetable/teaching-assignments",
        {
            "teaching_plan_id": data["plan"]["id"],
            "group_id": groups[0]["id"],
            "subject_id": data["subject"]["id"],
            "teacher_id": str(other_teacher.actor_id),
        },
    )
    post(
        api,
        "timetable/teaching-assignment-weeks",
        {
            "teaching_assignment_id": assignment["id"],
            "cycle_week_id": data["weeks"][0]["id"],
            "periods": 1,
        },
    )
    post(
        api,
        "timetable/timetable-entries",
        {
            "timetable_version_id": data["version"]["id"],
            "teaching_assignment_id": assignment["id"],
            "cycle_week_id": data["weeks"][0]["id"],
            "day_of_week": 2,
            "time_slot_id": data["slot"]["id"],
        },
    )
    post(
        api,
        "timetable/teaching-assignment-weeks",
        {
            "teaching_assignment_id": assignment["id"],
            "cycle_week_id": data["weeks"][1]["id"],
            "periods": 0,
        },
    )
    # Complete the initial division without putting the pupil in the parallel
    # assignment. Recomputing alphabetically would move them into its collision.
    membership = post(
        api,
        "school/teaching-group-memberships",
        {
            "group_id": groups[1]["id"],
            "student_id": str(student.actor_id),
            "valid_from": "2026-09-01",
        },
    )
    publish(api, data)
    response = api.post(
        f"/api/v1/school/group-divisions/{division['id']}/generate",
        json={"effective_from": "2026-09-01", "confirm_recompute": True},
    )
    assert response.status_code == 409, response.text
    assert api.get("/api/v1/school/teaching-group-memberships").json() == [membership]


def test_diagnostics_reports_missing_rooms_without_changing_manual_draft(
    api, teacher, student, engine
):
    data = setup_plan(api, teacher, student)
    entry = data["entries"][0]
    # A locked entry can still be deliberately changed by the human editor.
    response = api.patch(
        f"{BASE}/timetable-entries/{entry['id']}",
        json={
            "expected_state": entry,
            "is_locked": True,
        },
    )
    assert response.status_code == 200, response.text
    entry = response.json()
    response = api.patch(
        f"{BASE}/timetable-entries/{entry['id']}",
        json={
            "expected_state": entry,
            "day_of_week": 4,
        },
    )
    assert response.status_code == 200, response.text
    before = api.get(
        f"{BASE}/timetable-versions/{data['version']['id']}/overview"
    ).json()
    with Session(engine) as db:
        audit_count = len(db.exec(select(AuditEvent)).all())
    url = f"{BASE}/timetable-versions/{data['version']['id']}/diagnostics"
    response = api.get(url)
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["publication"] == {"can_publish": True, "issues": []}
    missing_rooms = [
        issue for issue in result["issues"] if issue["code"] == "room_missing"
    ]
    assert len(missing_rooms) == 2
    assert all(issue["severity"] == "warning" for issue in missing_rooms)
    assert all(
        issue["first_date"] and issue["occurrences"] > 1 for issue in missing_rooms
    )
    assert "hashed_password" not in response.text
    assert teacher.get(url).status_code == 403
    assert student.get(url).status_code == 403
    assert (
        api.get(f"{BASE}/timetable-versions/{data['version']['id']}/overview").json()
        == before
    )
    with Session(engine) as db:
        assert len(db.exec(select(AuditEvent)).all()) == audit_count


def test_diagnostics_collects_multiple_problems_instead_of_stopping_at_workload(
    api, teacher, student, clients
):
    data = parallel_plan(api, teacher, student, clients)
    # Teacher, room and students collide, one block member is also incomplete.
    assert (
        api.patch(
            f"{BASE}/teaching-assignments/{data['assignments'][1]['id']}",
            json={"teacher_id": str(teacher.actor_id)},
        ).status_code
        == 200
    )
    entry = data["parallel_entries"][2]
    assert (
        api.patch(
            f"{BASE}/timetable-entries/{entry['id']}",
            json={
                "expected_state": entry,
                "room_id": data["rooms"][0]["id"],
            },
        ).status_code
        == 200
    )
    post(
        api,
        "school/teaching-group-memberships",
        {
            "group_id": data["groups"][1]["id"],
            "student_id": str(student.actor_id),
            "valid_from": "2027-01-01",
        },
    )
    assert (
        api.delete(
            f"{BASE}/timetable-entries/{data['parallel_entries'][-1]['id']}"
        ).status_code
        == 204
    )
    post(
        api,
        "timetable/teacher-unavailability",
        {
            "teacher_id": str(teacher.actor_id),
            "starts_at": "2026-09-01T08:00:00+02:00",
            "ends_at": "2026-09-01T08:45:00+02:00",
        },
    )
    response = api.get(f"{BASE}/timetable-versions/{data['version']['id']}/diagnostics")
    assert response.status_code == 200, response.text
    result = response.json()
    assert not result["publication"]["can_publish"]
    by_code = {issue["code"]: issue for issue in result["issues"]}
    assert {
        "workload_mismatch",
        "block_terms",
        "teacher_collision",
        "room_collision",
        "student_collision",
        "room_capacity",
        "teacher_unavailable",
    } <= by_code.keys()
    assert by_code["student_collision"]["shared_student_count"] == 1
    assert by_code["student_collision"]["first_date"] >= "2027-01-01"
    assert len(by_code["teacher_collision"]["entry_ids"]) == 2
    assert by_code["teacher_collision"]["occurrences"] > 1


@pytest.mark.parametrize("problem", ["missing", "type", "inactive"])
def test_required_room_is_checked_even_for_cycle_outside_version_validity(
    api, teacher, student, problem
):
    data = setup_plan(api, teacher, student)
    post(api, "rooms/room-types", {"code": "LAB", "name": "Laboratoř"})
    room = post(api, "rooms", {"code": "L1", "room_type_code": "LAB", "capacity": 10})
    assert (
        api.patch(
            f"{BASE}/teaching-assignments/{data['assignment']['id']}",
            json={"required_room_type_code": "LAB"},
        ).status_code
        == 200
    )
    entry = data["entries"][0]
    assert (
        api.patch(
            f"{BASE}/timetable-entries/{entry['id']}",
            json={
                "expected_state": entry,
                "room_id": room["id"],
            },
        ).status_code
        == 200
    )
    assert (
        api.patch(
            f"{BASE}/timetable-versions/{data['version']['id']}",
            json={
                "valid_to": "2026-09-10",
            },
        ).status_code
        == 200
    )
    if problem != "missing":
        post(api, "rooms/room-types", {"code": "STD", "name": "Běžná učebna"})
        invalid_room = post(
            api,
            "rooms",
            {
                "code": "L2",
                "room_type_code": "LAB",
                "capacity": 10,
            },
        )
        entry = data["entries"][1]
        assert (
            api.patch(
                f"{BASE}/timetable-entries/{entry['id']}",
                json={
                    "expected_state": entry,
                    "room_id": invalid_room["id"],
                },
            ).status_code
            == 200
        )
        if problem == "type":
            # A room may change type after a valid draft placement.
            assert (
                api.patch(
                    "/api/v1/rooms/" + invalid_room["id"],
                    json={"room_type_code": "STD"},
                ).status_code
                == 200
            )
        if problem == "inactive":
            assert (
                api.patch(
                    "/api/v1/rooms/" + invalid_room["id"],
                    json={
                        "is_active": False,
                    },
                ).status_code
                == 200
            )
    response = api.post(f"{BASE}/timetable-versions/{data['version']['id']}/publish")
    assert response.status_code == 422, response.text
    result = api.get(
        f"{BASE}/timetable-versions/{data['version']['id']}/diagnostics"
    ).json()
    assert any(
        issue["code"]
        == {
            "missing": "room_missing",
            "type": "room_type",
            "inactive": "room_inactive",
        }[problem]
        and issue["severity"] == "error"
        and issue["entry_ids"] == [data["entries"][1]["id"]]
        for issue in result["issues"]
    )


def test_legacy_orphaned_placements_have_a_readable_overview_and_diagnostics(
    api, teacher, student, engine
):
    data = setup_plan(api, teacher, student)
    grid = post(api, "timetable/time-grids", {"name": "Jiné zvonění"})
    # Simulate the inconsistent draft allowed by the old backend.
    with engine.begin() as connection:
        connection.execute(
            text("UPDATE timetable_versions SET time_grid_id=:grid WHERE id=:version"),
            {
                "grid": grid["id"].replace("-", "")
                if engine.dialect.name == "sqlite"
                else grid["id"],
                "version": data["version"]["id"].replace("-", "")
                if engine.dialect.name == "sqlite"
                else data["version"]["id"],
            },
        )
    url = f"{BASE}/timetable-versions/{data['version']['id']}"
    response = api.get(url + "/overview")
    assert response.status_code == 200, response.text
    assert len(response.json()["entries"]) == 2
    result = api.get(url + "/diagnostics").json()
    assert not result["publication"]["can_publish"]
    assert (
        len([issue for issue in result["issues"] if issue["code"] == "entry_integrity"])
        == 2
    )
