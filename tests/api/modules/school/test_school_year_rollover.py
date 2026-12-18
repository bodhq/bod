from uuid import uuid4

import pytest

from tests.api.factories.timetable import setup_plan
from tests.api.support.http import post


@pytest.fixture
def rollover_setup(api, student):
    source = post(
        api,
        "school/school-years",
        {"name": "2026/27", "starts_on": "2026-09-01", "ends_on": "2027-07-01"},
    )
    target = post(
        api,
        "school/school-years",
        {"name": "2027/28", "starts_on": "2027-09-01", "ends_on": "2028-07-01"},
    )
    school_class = post(
        api, "school/classes", {"school_year_id": source["id"], "name": "1.A"}
    )
    enrollment = post(
        api,
        "school/class-enrollments",
        {
            "student_id": str(student.actor_id),
            "class_id": school_class["id"],
            "valid_from": "2026-09-01",
        },
    )
    return {
        "source": source,
        "target": target,
        "class": school_class,
        "enrollment": enrollment,
    }


def request_for(data):
    return {
        "source_school_year_id": data["source"]["id"],
        "target_school_year_id": data["target"]["id"],
        "classes": [{"source_class_id": data["class"]["id"], "target_name": "2.A"}],
        "copy_groups": False,
        "copy_teaching_assignments": False,
    }


def test_rollover_creates_target_enrollment_and_is_private_and_idempotent(
    api, student, clients, rollover_setup
):
    base = "/api/v1/school/year-rollovers"
    request = request_for(rollover_setup)
    manager = clients("school_manager")
    assert student.post(base + "/previews", json=request).status_code == 403
    preview = api.post(base + "/previews", json=request)
    assert preview.status_code == 201, preview.text
    plan = preview.json()
    assert plan["can_confirm"] is True
    assert plan["total_students"] == 1
    assert plan["students"][0]["student_id"] == str(student.actor_id)
    assert plan["students"][0]["target_class_name"] == "2.A"
    assert manager.get(f"{base}/{plan['id']}").status_code == 403
    assert api.get(f"{base}/{plan['id']}").json()["can_confirm"] is True
    command = {"command_id": str(uuid4()), "expected_revision": plan["revision"]}
    assert manager.post(f"{base}/{plan['id']}/confirm", json=command).status_code == 403
    result = api.post(f"{base}/{plan['id']}/confirm", json=command)
    assert result.status_code == 200, result.text
    assert result.json()["student_count"] == 1
    assert len(result.json()["class_ids"]) == 1
    assert (
        api.post(f"{base}/{plan['id']}/confirm", json=command).json() == result.json()
    )
    state = api.get(f"{base}/{plan['id']}").json()
    assert state["status"] == "completed"
    assert state["can_confirm"] is False
    assert state["result"] == result.json()


def test_rollover_rejects_stale_preview_and_invalid_transition(api, rollover_setup):
    base = "/api/v1/school/year-rollovers"
    request = request_for(rollover_setup)
    assert (
        api.post(
            base + "/previews", json=request | {"copy_teaching_assignments": True}
        ).status_code
        == 422
    )
    preview = api.post(base + "/previews", json=request)
    assert preview.status_code == 201, preview.text
    plan = preview.json()
    post(
        api,
        "school/classes",
        {"school_year_id": rollover_setup["target"]["id"], "name": "2.B"},
    )
    state = api.get(f"{base}/{plan['id']}").json()
    assert state["stale"] is True
    assert state["can_confirm"] is False
    response = api.post(
        f"{base}/{plan['id']}/confirm",
        json={"command_id": str(uuid4()), "expected_revision": plan["revision"]},
    )
    assert response.status_code == 409
    assert api.get(f"{base}/{plan['id']}").json()["status"] == "preview"


def test_rollover_supports_graduating_class_without_creating_enrollment(
    api, student, rollover_setup
):
    base = "/api/v1/school/year-rollovers"
    request = request_for(rollover_setup) | {
        "classes": [],
        "graduate_class_ids": [rollover_setup["class"]["id"]],
    }
    preview = api.post(base + "/previews", json=request)
    assert preview.status_code == 201, preview.text
    plan = preview.json()
    assert plan["students"][0]["graduated"] is True
    response = api.post(
        f"{base}/{plan['id']}/confirm",
        json={"command_id": str(uuid4()), "expected_revision": plan["revision"]},
    )
    assert response.status_code == 200, response.text
    assert response.json()["graduated_student_ids"] == [str(student.actor_id)]
    assert response.json()["class_ids"] == []


def test_rollover_copies_school_group_and_teaching_plan(api, teacher, student):
    original = setup_plan(api, teacher, student)
    target = post(
        api,
        "school/school-years",
        {"name": "2027/28", "starts_on": "2027-09-01", "ends_on": "2028-07-01"},
    )
    base = "/api/v1/school/year-rollovers"
    request = {
        "source_school_year_id": original["year"]["id"],
        "target_school_year_id": target["id"],
        "classes": [{"source_class_id": original["cls"]["id"], "target_name": "2.A"}],
        "copy_groups": True,
        "copy_teaching_assignments": True,
    }
    preview = api.post(base + "/previews", json=request)
    assert preview.status_code == 201, preview.text
    plan = preview.json()
    assert plan["group_count"] == plan["teaching_plan_count"] == 1
    assert plan["copied_assignment_ids"] == [original["assignment"]["id"]]
    result = api.post(
        f"{base}/{plan['id']}/confirm",
        json={"command_id": str(uuid4()), "expected_revision": plan["revision"]},
    )
    assert result.status_code == 200, result.text
    assert len(result.json()["group_ids"]) == 1
    plans = api.get("/api/v1/timetable/teaching-plans").json()
    copied = [row for row in plans if row["school_year_id"] == target["id"]]
    assert len(copied) == 1
    assignments = api.get("/api/v1/timetable/teaching-assignments").json()
    copied_assignments = [
        row for row in assignments if row["teaching_plan_id"] == copied[0]["id"]
    ]
    assert len(copied_assignments) == 1
    assert copied_assignments[0]["teacher_id"] == str(teacher.actor_id)
    assert copied_assignments[0]["group_id"] == result.json()["group_ids"][0]
