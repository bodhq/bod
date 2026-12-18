from tests.api.factories.authorization import grant_read
from tests.api.factories.timetable import setup_plan
from tests.api.support.http import post


def test_class_and_student_context_show_active_roster_and_parent_contact(
    api, teacher, student, clients
):
    data = setup_plan(api, teacher, student)
    parent = clients("parent", {"timetable.read"})
    post(
        api,
        "school/parent-students",
        {"parent_id": str(parent.actor_id), "student_id": str(student.actor_id)},
    )
    grant_read(api, parent, student)
    date = "2026-09-10"
    class_url = f"/api/v1/school/classes/{data['cls']['id']}/context"
    assert student.get(class_url, params={"on_date": date}).status_code == 403
    result = api.get(class_url, params={"on_date": date})
    assert result.status_code == 200, result.text
    body = result.json()
    assert body["total_students"] == 1
    assert body["students"][0]["id"] == str(student.actor_id)
    assert body["students"][0]["groups"][0]["id"] == data["group"]["id"]
    assert body["students"][0]["authorized_contacts"][0]["id"] == str(parent.actor_id)
    assert api.get(class_url, params={"on_date": "2025-01-01"}).status_code == 422
    student_url = f"/api/v1/school/students/{student.actor_id}/context"
    params = {"school_year_id": data["year"]["id"], "on_date": date}
    detail = api.get(student_url, params=params)
    assert detail.status_code == 200, detail.text
    assert detail.json()["enrollment"]["class_id"] == data["cls"]["id"]
    assert detail.json()["groups"][0]["id"] == data["group"]["id"]
    assert detail.json()["authorized_contacts"][0]["id"] == str(parent.actor_id)
    assert student.get(student_url, params=params).status_code == 403
