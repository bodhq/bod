"""Shared setup helpers for timetable API tests."""

from typing import Any

from tests.api.support.http import post

BASE = "/api/v1/timetable"


def setup_plan(api, teacher, student):
    year = post(
        api,
        "school/school-years",
        {"name": "2026/2027", "starts_on": "2026-09-01", "ends_on": "2027-07-01"},
    )
    cls = post(
        api,
        "school/classes",
        {
            "school_year_id": year["id"],
            "name": "1.A",
            "class_teacher_id": str(teacher.actor_id),
        },
    )
    post(
        api,
        "school/class-enrollments",
        {
            "student_id": str(student.actor_id),
            "class_id": cls["id"],
            "valid_from": "2026-09-01",
        },
    )
    group = post(
        api,
        "school/teaching-groups",
        {
            "school_year_id": year["id"],
            "name": "1.A",
            "membership_mode": "class_enrollment",
            "source_class_id": cls["id"],
        },
    )
    subject = post(api, "school/subjects", {"code": "MAT", "name": "Matematika"})
    plan = post(
        api,
        "timetable/teaching-plans",
        {
            "school_year_id": year["id"],
            "name": "Plán",
            "cycle_anchor_monday": "2026-08-31",
        },
    )
    weeks = [
        post(
            api,
            "timetable/teaching-cycle-weeks",
            {"teaching_plan_id": plan["id"], "position": i, "code": code},
        )
        for i, code in enumerate(["A", "B"], 1)
    ]
    for i, week in enumerate(weeks, 1):
        post(
            api,
            "timetable/teaching-cycle-steps",
            {
                "teaching_plan_id": plan["id"],
                "position": i,
                "cycle_week_id": week["id"],
                "duration_weeks": 2 if i == 1 else 1,
            },
        )
    assignment = post(
        api,
        "timetable/teaching-assignments",
        {
            "teaching_plan_id": plan["id"],
            "group_id": group["id"],
            "subject_id": subject["id"],
            "teacher_id": str(teacher.actor_id),
        },
    )
    grid = post(api, "timetable/time-grids", {"name": "Zvonění"})
    slot = post(
        api,
        "timetable/time-slots",
        {
            "time_grid_id": grid["id"],
            "position": 1,
            "start_time": "08:00",
            "end_time": "08:45",
        },
    )
    distances = post(api, "rooms/room-distance-models", {"name": "Budova"})
    version = post(
        api,
        "timetable/timetable-versions",
        {
            "teaching_plan_id": plan["id"],
            "time_grid_id": grid["id"],
            "distance_model_id": distances["id"],
            "name": "Varianta",
            "valid_from": "2026-09-01",
        },
    )
    entries = []
    for week in weeks:
        post(
            api,
            "timetable/teaching-assignment-weeks",
            {
                "teaching_assignment_id": assignment["id"],
                "cycle_week_id": week["id"],
                "periods": 1,
            },
        )
        entries.append(
            post(
                api,
                "timetable/timetable-entries",
                {
                    "timetable_version_id": version["id"],
                    "teaching_assignment_id": assignment["id"],
                    "cycle_week_id": week["id"],
                    "day_of_week": 2,
                    "time_slot_id": slot["id"],
                },
            )
        )
    return locals()


def publish(api, data):
    response = api.post(
        f"/api/v1/timetable/timetable-versions/{data['version']['id']}/publish"
    )
    assert response.status_code == 200, response.text
    return response.json()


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


def diagnostics(api, data):
    response = api.get(f"{BASE}/timetable-versions/{data['version']['id']}/diagnostics")
    assert response.status_code == 200, response.text
    return response.json()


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
