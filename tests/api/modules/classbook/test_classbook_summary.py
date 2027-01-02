from uuid import uuid4

from tests.api.factories.classbook import mark
from tests.api.factories.timetable import publish, setup_plan
from tests.api.support.http import post


def test_classbook_summaries_report_unresolved_and_excused_minutes(
    api, teacher, student, clients
):
    data = setup_plan(api, teacher, student)
    other_student = clients("student")
    records = []
    for day, status, extra in [(1, "absent", {}), (2, "late", {"late_minutes": 10})]:
        lesson = post(
            api,
            "classbook/lessons",
            {
                "group_id": data["group"]["id"],
                "subject_id": data["subject"]["id"],
                "actual_teacher_id": str(teacher.actor_id),
                "starts_at": f"2026-09-0{day}T08:00:00+02:00",
                "ends_at": f"2026-09-0{day}T08:45:00+02:00",
                "topic": "Výuka",
            },
        )
        marked = mark(teacher, lesson, student, status=status, **extra)
        assert marked.status_code == 200, marked.text
        records.append(marked.json())
        signed = teacher.post(
            f"/api/v1/classbook/classbook-entries/{lesson['id']}/sign"
        )
        assert signed.status_code == 200, signed.text
    url = "/api/v1/classbook/attendance-summary"
    params = {
        "student_id": str(student.actor_id),
        "date_from": "2026-09-01",
        "date_to": "2026-09-03",
    }
    assert other_student.get(url, params=params).status_code == 403
    summary = student.get(url, params=params)
    assert summary.status_code == 200, summary.text
    body = summary.json()
    assert body["checked_lessons"] == 2
    assert body["recorded_scope_complete"] is True
    assert [row["absent_minutes"] for row in body["groups"]] == [45, 10]
    assert sum(row["unresolved_minutes"] for row in body["groups"]) == 55
    grouped = student.get(url, params=params | {"group_by": "subject"}).json()
    assert grouped["total_groups"] == 1
    assert grouped["groups"][0]["scheduled_minutes"] == 90
    request = post(
        student,
        "classbook/excuse-requests",
        {
            "student_id": str(student.actor_id),
            "reason": "Nemoc",
            "attendance_record_ids": [records[0]["id"]],
        },
    )
    decision = teacher.post(
        f"/api/v1/classbook/excuse-requests/{request['id']}/decide",
        json={"record_ids": [records[0]["id"]], "decision": "approved"},
    )
    assert decision.status_code == 200, decision.text
    after = student.get(url, params=params | {"group_by": "subject"}).json()
    assert after["groups"][0]["excused_minutes"] == 45
    assert after["groups"][0]["unresolved_minutes"] == 10


def test_classbook_completeness_reports_missing_scheduled_lesson(
    api, teacher, student, clients
):
    data = setup_plan(api, teacher, student)
    publish(api, data)
    other = clients("teacher", {"attendance.excuse", "classbook.read"})
    url = "/api/v1/classbook/completeness"
    params = {
        "class_id": data["cls"]["id"],
        "date_from": "2026-09-01",
        "date_to": "2026-09-23",
    }
    assert student.get(url, params=params).status_code == 403
    assert other.get(url, params=params).status_code == 403
    result = teacher.get(url, params=params)
    assert result.status_code == 200, result.text
    body = result.json()
    assert body["checked_scheduled_lessons"] == 4
    assert body["unlinked_lessons"] == 4
    assert all(row["code"] == "unlinked_lesson" for row in body["issues"])
    page = teacher.get(url, params=params | {"limit": 2, "offset": 2}).json()
    assert page["total_issues"] == 4
    assert len(page["issues"]) == 2


def test_linking_manual_entry_to_actual_lesson_requires_matching_context(
    api, teacher, student, clients, engine
):
    data = setup_plan(api, teacher, student)
    publish(api, data)
    other = clients("teacher", {"classbook.write", "classbook.read"})
    occurrence = post(
        api,
        "timetable/lesson-occurrences",
        {
            "timetable_entry_id": data["entries"][0]["id"],
            "scheduled_date": "2026-09-01",
        },
    )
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
    endpoint = f"/api/v1/classbook/lessons/{lesson['id']}/link-occurrence"
    payload = {
        "command_id": str(uuid4()),
        "lesson_occurrence_id": occurrence["id"],
        "expected_updated_at": lesson["updated_at"],
        "correction_reason": "Přiřazení k rozvrhu",
    }
    assert student.post(endpoint, json=payload).status_code == 403
    assert other.post(endpoint, json=payload).status_code == 403
    linked = teacher.post(endpoint, json=payload)
    assert linked.status_code == 200, linked.text
    assert linked.json()["lesson_occurrence_id"] == occurrence["id"]
    from bod_core.audit.models import AuditEvent
    from sqlmodel import Session, select

    with Session(engine) as db:
        event = db.exec(
            select(AuditEvent).where(
                AuditEvent.event_code == "classbook.actual_lesson_linked"
            )
        ).one()
        assert event.after_data == {"lesson_occurrence_id": occurrence["id"]}
    assert teacher.post(endpoint, json=payload).json() == linked.json()
    assert (
        teacher.post(
            endpoint,
            json=payload
            | {
                "command_id": str(uuid4()),
                "expected_updated_at": linked.json()["updated_at"],
            },
        ).status_code
        == 422
    )
