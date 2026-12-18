"""Shared setup helpers for API tests."""

from tests.api.factories.timetable import setup_plan
from tests.api.support.http import post


def make_lesson(api, teacher, student, *, signed=False):
    data = setup_plan(api, teacher, student)
    lesson = post(
        teacher,
        "classbook/lessons",
        {
            "group_id": data["group"]["id"],
            "subject_id": data["subject"]["id"],
            "actual_teacher_id": str(teacher.actor_id),
            "starts_at": "2026-09-01T08:00:00+02:00",
            "ends_at": "2026-09-01T08:45:00+02:00",
            "topic": "Rovnice",
            "note": "Interní poznámka učitele",
        },
    )
    if signed:
        response = teacher.post(
            f"/api/v1/classbook/classbook-entries/{lesson['id']}/sign"
        )
        assert response.status_code == 200, response.text
        lesson = response.json()
    return data, lesson


def mark(teacher, lesson, student, **fields):
    return teacher.put(
        f"/api/v1/classbook/classbook-entries/{lesson['id']}/attendance",
        json={
            "student_id": str(student.actor_id),
            "status": "absent",
            **fields,
        },
    )
