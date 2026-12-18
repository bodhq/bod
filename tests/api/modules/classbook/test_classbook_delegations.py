from datetime import UTC, datetime, timedelta
from uuid import uuid4

from tests.api.factories.classbook import mark
from tests.api.factories.timetable import setup_plan
from tests.api.support.http import post


def test_class_teacher_delegation_controls_access_and_can_be_revoked(
    api, teacher, student, clients
):
    data = setup_plan(api, teacher, student)
    delegate = clients("teacher", {"classbook.read", "attendance.excuse"})
    other = clients("teacher", {"classbook.read", "attendance.excuse"})
    lesson = post(
        api,
        "classbook/lessons",
        {
            "group_id": data["group"]["id"],
            "subject_id": data["subject"]["id"],
            "actual_teacher_id": str(teacher.actor_id),
            "starts_at": "2026-09-01T08:00:00+02:00",
            "ends_at": "2026-09-01T08:45:00+02:00",
            "topic": "Výuka",
        },
    )
    record = mark(teacher, lesson, student)
    assert record.status_code == 200
    assert (
        teacher.post(
            f"/api/v1/classbook/classbook-entries/{lesson['id']}/sign"
        ).status_code
        == 200
    )
    request = post(
        student,
        "classbook/excuse-requests",
        {
            "student_id": str(student.actor_id),
            "reason": "Nemoc",
            "attendance_record_ids": [record.json()["id"]],
        },
    )
    request_url = f"/api/v1/classbook/excuse-requests/{request['id']}"
    assert delegate.get(request_url).status_code == 403
    now = datetime.now(UTC)
    base = "/api/v1/classbook/teacher-delegations"
    payload = {
        "command_id": str(uuid4()),
        "class_id": data["cls"]["id"],
        "delegate_id": str(delegate.actor_id),
        "starts_at": (now - timedelta(minutes=5)).isoformat(),
        "ends_at": (now + timedelta(days=1)).isoformat(),
        "can_view_reason": True,
        "can_decide": True,
    }
    assert student.post(base, json=payload).status_code == 403
    granted = api.post(base, json=payload)
    assert granted.status_code == 201, granted.text
    assert granted.json()["active"] is True
    assert api.post(base, json=payload).json()["id"] == granted.json()["id"]
    assert [row["id"] for row in delegate.get(base).json()] == [granted.json()["id"]]
    assert other.get(base).json() == []
    assert delegate.get(request_url).status_code == 200
    assert other.get(request_url).status_code == 403
    revoke = api.post(
        f"{base}/{granted.json()['id']}/revoke",
        json={
            "command_id": str(uuid4()),
            "expected_revision": granted.json()["revision"],
        },
    )
    assert revoke.status_code == 200, revoke.text
    assert revoke.json()["active"] is False
    assert delegate.get(request_url).status_code == 403
