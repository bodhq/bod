from uuid import uuid4

from tests.api.factories.timetable import publish, setup_plan
from tests.api.support.http import post


def test_bulk_transfer_preview_conflicts_and_confirmation(api, teacher, student):
    plan = setup_plan(api, teacher, student)
    target = post(
        api,
        "school/classes",
        {"school_year_id": plan["year"]["id"], "name": "1.B"},
    )
    base = "/api/v1/school/class-enrollments"
    request = {
        "school_year_id": plan["year"]["id"],
        "effective_on": "2026-10-01",
        "transfers": [
            {"student_id": str(student.actor_id), "target_class_id": target["id"]}
        ],
    }
    assert student.post(base + "/bulk-preview", json=request).status_code == 403
    duplicate = request | {"transfers": request["transfers"] * 2}
    conflict = api.post(base + "/bulk-preview", json=duplicate)
    assert conflict.status_code == 200
    assert conflict.json()["confirmation_available"] is False
    assert "duplicate_student" in conflict.json()["rows"][0]["conflicts"]
    preview = api.post(base + "/bulk-preview", json=request)
    assert preview.status_code == 200, preview.text
    assert preview.json()["confirmation_available"] is True
    assert preview.json()["rows"][0]["current_class_id"] == plan["cls"]["id"]
    command = request | {
        "command_id": str(uuid4()),
        "expected_revision": preview.json()["preview_revision"],
    }
    assert student.post(base + "/bulk-confirm", json=command).status_code == 403
    completed = api.post(base + "/bulk-confirm", json=command)
    assert completed.status_code == 200, completed.text
    assert completed.json()["rows"][0]["target_class_id"] == target["id"]
    assert api.post(base + "/bulk-confirm", json=command).json() == completed.json()
    assert (
        api.post(
            base + "/bulk-confirm", json=command | {"command_id": str(uuid4())}
        ).status_code
        == 409
    )
    next_preview = api.post(base + "/bulk-preview", json=request).json()
    assert "already_in_target_class" in next_preview["rows"][0]["conflicts"]


def test_bulk_transfer_teaching_impact_reflects_published_lessons_and_revision(
    api, teacher, student
):
    plan = setup_plan(api, teacher, student)
    publish(api, plan)
    target = post(
        api,
        "school/classes",
        {"school_year_id": plan["year"]["id"], "name": "1.B"},
    )
    request = {
        "school_year_id": plan["year"]["id"],
        "effective_on": "2026-10-01",
        "transfers": [
            {"student_id": str(student.actor_id), "target_class_id": target["id"]}
        ],
    }
    preview = api.post("/api/v1/school/class-enrollments/bulk-preview", json=request)
    assert preview.status_code == 200, preview.text
    payload = request | {
        "expected_preview_revision": preview.json()["preview_revision"],
        "date_from": "2026-10-01",
        "date_to": "2026-10-20",
    }
    url = "/api/v1/timetable/enrollment-teaching-impact"
    assert student.post(url, json=payload).status_code == 403
    result = api.post(url, json=payload)
    assert result.status_code == 200, result.text
    body = result.json()
    assert body["preview_confirmation_available"] is True
    assert body["coverage_complete"] is True
    assert body["total"] > 0
    assert all(
        str(student.actor_id) in lesson["leaving_student_ids"]
        for lesson in body["lessons"]
    )
    assert (
        api.post(
            url, json=payload | {"expected_preview_revision": "0" * 64}
        ).status_code
        == 409
    )
    assert api.post(url, json=payload | {"date_from": "2026-09-01"}).status_code == 422
