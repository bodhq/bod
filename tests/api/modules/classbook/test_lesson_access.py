import pytest

from tests.api.factories.authorization import grant_read
from tests.api.factories.classbook import make_lesson, mark
from tests.api.support.http import post


def test_manual_lesson_requires_assignment_and_rejects_duplicate(
    api, teacher, student, clients
):
    data, lesson = make_lesson(api, teacher, student)
    payload = {
        key: lesson[key]
        for key in (
            "group_id",
            "subject_id",
            "actual_teacher_id",
            "starts_at",
            "ends_at",
            "topic",
        )
    }
    assert teacher.post("/api/v1/classbook/lessons", json=payload).status_code == 409
    outsider = clients("teacher")
    payload.update(
        actual_teacher_id=str(outsider.actor_id),
        starts_at="2026-09-02T08:00:00+02:00",
        ends_at="2026-09-02T08:45:00+02:00",
    )
    assert outsider.post("/api/v1/classbook/lessons", json=payload).status_code == 403


def test_lesson_detail_is_scoped_and_notes_are_private(api, teacher, student, clients):
    _, lesson = make_lesson(api, teacher, student, signed=True)
    path = f"/api/v1/classbook/lessons/{lesson['id']}"
    response = teacher.get(path)
    assert response.status_code == 200, response.text
    assert response.json()["participants"][0]["student_id"] == str(student.actor_id)
    assert response.json()["lesson"]["note"]
    assert student.get(path).json()["lesson"]["note"] is None
    assert student.get("/api/v1/classbook/my-lessons").json()[0]["note"] is None
    outsider = clients("teacher")
    assert outsider.get(path).status_code == 403
    other_student = clients("student")
    assert other_student.get(path).status_code == 403
    parent = clients("parent")
    assert parent.get(path).status_code == 403
    post(
        api,
        "school/parent-students",
        {"parent_id": str(parent.actor_id), "student_id": str(student.actor_id)},
    )
    assert parent.get(path).status_code == 403
    grant_read(api, parent, student)
    assert parent.get(path).status_code == 200
    children = parent.get("/api/v1/classbook/my-children").json()
    assert children[0]["student_id"] == str(student.actor_id)


def test_excuse_inbox_detail_and_decision_scopes(api, teacher, student, clients):
    _, lesson = make_lesson(api, teacher, student)
    record = mark(teacher, lesson, student).json()
    teacher.post(f"/api/v1/classbook/classbook-entries/{lesson['id']}/sign")
    request = post(
        student,
        "classbook/excuse-requests",
        {
            "student_id": str(student.actor_id),
            "reason": "Nemoc",
            "attendance_record_ids": [record["id"]],
        },
    )
    assert (
        teacher.get("/api/v1/classbook/excuse-inbox").json()[0]["id"] == request["id"]
    )
    path = f"/api/v1/classbook/excuse-requests/{request['id']}"
    detail = teacher.get(path)
    assert detail.status_code == 200, detail.text
    assert detail.json()["items"][0]["can_decide"] is True
    assert student.get(path).json()["items"][0]["can_decide"] is False
    manager = clients("classbook_manager", {"classbook.manage"})
    assert manager.get(path).json()["items"][0]["can_decide"] is False
    outsider = clients("teacher")
    assert outsider.get("/api/v1/classbook/excuse-inbox").json() == []
    assert outsider.get(path).status_code == 403
    response = teacher.post(
        f"{path}/items/{record['id']}/decide", json={"decision": "approved"}
    )
    assert response.status_code == 200
    assert teacher.get("/api/v1/classbook/excuse-inbox").json() == []
    assert student.get(path).json()["items"][0]["item"]["decision"] == "approved"


@pytest.mark.postgres
def test_workflow_reads_on_postgres(api, teacher, student, clients):
    test_excuse_inbox_detail_and_decision_scopes(api, teacher, student, clients)
