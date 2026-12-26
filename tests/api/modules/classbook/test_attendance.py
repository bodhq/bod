from uuid import uuid4

import pytest

from tests.api.factories.classbook import make_lesson, mark
from tests.api.factories.timetable import publish, setup_plan
from tests.api.support.http import post


def test_absence_is_recorded_and_schedule_shows_unresolved_work(api, teacher, student):
    data = setup_plan(api, teacher, student)
    publish(api, data)
    post(
        api,
        "timetable/teacher-unavailability",
        {
            "teacher_id": str(teacher.actor_id),
            "starts_at": "2026-09-01T05:00:00Z",
            "ends_at": "2026-09-01T08:00:00Z",
            "reason": "Nemoc",
        },
    )
    response = student.get(
        "/api/v1/timetable/schedule",
        params={
            "date_from": "2026-09-01",
            "date_to": "2026-09-02",
        },
    )
    lesson = response.json()[0]
    assert lesson["unresolved_reasons"] == ["teacher_unavailable"]
    assert lesson["subject_name"] == "Matematika"
    assert lesson["group_name"] == "1.A"
    assert lesson["teacher_name"]


def test_draft_delete_cleans_roster_but_retains_attendance(api, teacher, student):
    _, lesson = make_lesson(api, teacher, student)
    path = f"/api/v1/classbook/lessons/{lesson['id']}"
    assert mark(teacher, lesson, student).status_code == 200
    assert teacher.delete(path).status_code == 409
    record = api.get("/api/v1/classbook/attendance-records").json()[0]
    assert (
        api.delete(f"/api/v1/classbook/attendance-records/{record['id']}").status_code
        == 204
    )
    assert teacher.delete(path).status_code == 204
    assert api.get("/api/v1/classbook/classbook-participants").json() == []


def test_absence_minutes_and_draft_visibility(api, teacher, student):
    _, lesson = make_lesson(api, teacher, student)
    assert mark(teacher, lesson, student, missed_minutes=0).status_code == 422
    response = mark(teacher, lesson, student)
    assert response.status_code == 200, response.text
    assert response.json()["missed_minutes"] == 45
    response = student.post(
        "/api/v1/classbook/excuse-requests",
        json={
            "student_id": str(student.actor_id),
            "reason": "Nemoc",
            "attendance_record_ids": [response.json()["id"]],
        },
    )
    assert response.status_code == 422
    assert student.get("/api/v1/classbook/my-attendance").json() == []
    assert student.get(f"/api/v1/classbook/lessons/{lesson['id']}").status_code == 403
    assert (
        teacher.post(
            f"/api/v1/classbook/classbook-entries/{lesson['id']}/sign"
        ).status_code
        == 200
    )
    assert len(student.get("/api/v1/classbook/my-attendance").json()) == 1


def test_attendance_batch_is_atomic(api, teacher, student):
    _, lesson = make_lesson(api, teacher, student)
    path = f"/api/v1/classbook/lessons/{lesson['id']}/attendance"
    records = [
        {"student_id": str(student.actor_id), "status": "present"},
        {"student_id": str(uuid4()), "status": "present"},
    ]
    assert teacher.put(path, json={"records": records}).status_code == 404
    assert api.get("/api/v1/classbook/attendance-records").json() == []
    assert teacher.put(path, json={"records": records[:1] * 2}).status_code == 422
    assert teacher.put(path, json={"records": records[:1]}).status_code == 200


def test_stale_edits_and_signed_corrections(api, teacher, student, engine):
    _, lesson = make_lesson(api, teacher, student)
    path = f"/api/v1/classbook/lessons/{lesson['id']}"
    payload = {"topic": "Nové téma", "expected_updated_at": lesson["updated_at"]}
    assert teacher.patch(path, json=payload).status_code == 200
    assert teacher.patch(path, json=payload).status_code == 409
    signed = teacher.post(
        f"/api/v1/classbook/classbook-entries/{lesson['id']}/sign"
    ).json()
    assert teacher.patch(path, json={"topic": "Oprava"}).status_code == 422
    assert (
        teacher.patch(
            path,
            json={
                "topic": "Oprava",
                "correction_reason": "Překlep",
                "expected_updated_at": signed["updated_at"],
            },
        ).status_code
        == 200
    )

    from bod_core.audit.models import AuditEvent
    from sqlmodel import Session, select

    with Session(engine) as db:
        event = db.exec(
            select(AuditEvent).where(AuditEvent.event_code == "classbook.corrected")
        ).one()
        assert event.before_data is event.after_data is None


def test_period_filter_and_pagination_apply_to_visible_lessons(api, teacher, student):
    _, lesson = make_lesson(api, teacher, student, signed=True)
    assert (
        teacher.get("/api/v1/classbook/my-lessons", params={"offset": 1}).json() == []
    )
    assert (
        student.get(
            "/api/v1/classbook/my-lessons", params={"date_from": "2026-09-02"}
        ).json()
        == []
    )
    assert (
        teacher.get(
            "/api/v1/classbook/my-lessons",
            params={"date_from": "2026-09-02", "date_to": "2026-09-01"},
        ).status_code
        == 422
    )


@pytest.mark.postgres
def test_independent_lessons_do_not_share_exclusive_write_lock(
    api, teacher, student, engine
):
    from concurrent.futures import ThreadPoolExecutor

    from fastapi.testclient import TestClient
    from server.main import app
    from sqlalchemy import text

    data, lesson = make_lesson(api, teacher, student)
    second = post(
        teacher,
        "classbook/lessons",
        {
            "group_id": data["group"]["id"],
            "subject_id": data["subject"]["id"],
            "actual_teacher_id": str(teacher.actor_id),
            "starts_at": "2026-09-02T08:00:00+02:00",
            "ends_at": "2026-09-02T08:45:00+02:00",
        },
    )

    def write_other():
        with TestClient(app, headers={"X-Requested-With": "bod"}) as client:
            client.cookies.update(teacher.cookies)
            return mark(client, second, student).status_code

    with engine.connect() as connection, ThreadPoolExecutor(max_workers=1) as pool:
        transaction = connection.begin()
        connection.execute(text("SELECT pg_advisory_xact_lock_shared(7463812041)"))
        connection.execute(text("SELECT pg_advisory_xact_lock_shared(7463812042)"))
        connection.execute(
            text("SELECT pg_advisory_xact_lock(hashtextextended(:key,0))"),
            {"key": "bod:classbook:entry:" + lesson["id"]},
        )
        future = pool.submit(write_other)
        try:
            assert future.result(timeout=5) == 200
        finally:
            transaction.rollback()
