"""Authorization, atomicity and privacy of the classbook workflow contract."""

from datetime import UTC, datetime
from uuid import UUID, uuid4

import pytest
from bod_core.audit.models import AuditEvent
from bod_core.users.models import User
from bod_school.models import RoleSchoolScope
from sqlmodel import Session, select

from tests.api.factories.accounts import role_revision
from tests.api.factories.classbook import mark
from tests.api.factories.timetable import setup_plan
from tests.api.support.http import post


@pytest.fixture
def excuses(api, teacher, student, clients):
    data = setup_plan(api, teacher, student)
    other = clients("teacher")
    enrollment = api.get("/api/v1/school/class-enrollments").json()[0]
    response = api.patch(
        f"/api/v1/school/class-enrollments/{enrollment['id']}",
        json={"valid_to": "2026-09-03"},
    )
    assert response.status_code == 200, response.text
    other_class = post(
        api,
        "school/classes",
        {
            "school_year_id": data["year"]["id"],
            "name": "2.A",
            "class_teacher_id": str(other.actor_id),
        },
    )
    post(
        api,
        "school/class-enrollments",
        {
            "student_id": str(student.actor_id),
            "class_id": other_class["id"],
            "valid_from": "2026-09-03",
        },
    )
    other_group = post(
        api,
        "school/teaching-groups",
        {
            "school_year_id": data["year"]["id"],
            "name": "2.A",
            "membership_mode": "class_enrollment",
            "source_class_id": other_class["id"],
        },
    )
    lessons, records = [], []
    for day, group in [(1, data["group"]), (2, data["group"]), (3, other_group)]:
        lesson = post(
            api,
            "classbook/lessons",
            {
                "group_id": group["id"],
                "subject_id": data["subject"]["id"],
                "actual_teacher_id": str(teacher.actor_id),
                "starts_at": f"2026-09-0{day}T08:00:00+02:00",
                "ends_at": f"2026-09-0{day}T08:45:00+02:00",
                "topic": "Rovnice",
                "note": "Interní poznámka hodiny",
            },
        )
        response = mark(teacher, lesson, student, note="Interní poznámka docházky")
        assert response.status_code == 200, response.text
        records.append(response.json())
        response = teacher.post(
            f"/api/v1/classbook/classbook-entries/{lesson['id']}/sign"
        )
        assert response.status_code == 200, response.text
        lessons.append(response.json())
    request = post(
        student,
        "classbook/excuse-requests",
        {
            "student_id": str(student.actor_id),
            "reason": "Nemoc",
            "attendance_record_ids": [record["id"] for record in records],
        },
    )
    return request, records, lessons, other


def decision_path(request):
    return f"/api/v1/classbook/excuse-requests/{request['id']}"


def test_batch_and_single_decisions_share_history_and_close_request(
    api, teacher, student, excuses
):
    request, records, _, other = excuses
    path = decision_path(request)
    response = teacher.post(
        f"{path}/decide",
        json={
            "record_ids": [record["id"] for record in records[:2]],
            "decision": "approved",
            "note": "Ověřeno",
        },
    )
    assert response.status_code == 200, response.text
    assert len(response.json()) == 2
    assert all(
        item["decision"] == "approved"
        and item["decision_note"] == "Ověřeno"
        and item["decided_by"] == str(teacher.actor_id)
        and item["decided_at"] is not None
        for item in response.json()
    )
    detail = student.get(path).json()
    assert detail["status"] == "open"
    assert [item["attendance"]["is_excused"] for item in detail["items"]].count(
        True
    ) == 2
    assert teacher.get("/api/v1/classbook/excuse-inbox").json() == []
    response = other.post(
        f"{path}/items/{records[2]['id']}/decide", json={"decision": "rejected"}
    )
    assert response.status_code == 200, response.text
    detail = student.get(path).json()
    assert detail["status"] == "closed" and detail["closed_at"] is not None
    assert not next(
        item["attendance"]["is_excused"]
        for item in detail["items"]
        if item["attendance"]["id"] == records[2]["id"]
    )
    assert api.get("/api/v1/classbook/excuse-inbox").json() == []


@pytest.mark.parametrize("failure", ["unknown", "wrong_request", "scope", "decided"])
def test_invalid_batch_leaves_items_attendance_request_and_audit_unchanged(
    api, teacher, student, engine, excuses, failure
):
    request, records, _, _ = excuses
    path = decision_path(request)
    bad_id, expected = str(uuid4()), 404
    if failure == "wrong_request":
        # A real attendance record is insufficient: it must belong to this request.
        from bod_classbook.models import (
            AbsenceExcuseItems,
            AbsenceExcuseRequests,
        )

        with Session(engine) as db:
            second = AbsenceExcuseRequests(
                student_id=student.actor_id,
                requested_by=student.actor_id,
                reason="Jiná žádost",
            )
            db.add(second)
            db.flush()
            item = db.get(
                AbsenceExcuseItems, (UUID(request["id"]), UUID(records[1]["id"]))
            )
            assert item is not None
            item.request_id = second.id
            db.add(item)
            db.commit()
        bad_id = records[1]["id"]
    elif failure == "scope":
        bad_id, expected = records[2]["id"], 403
    elif failure == "decided":
        response = teacher.post(
            f"{path}/items/{records[1]['id']}/decide", json={"decision": "rejected"}
        )
        assert response.status_code == 200, response.text
        bad_id, expected = records[1]["id"], 409
    before = student.get(path).json()
    with Session(engine) as db:
        audits = [event.model_dump() for event in db.exec(select(AuditEvent)).all()]
    response = teacher.post(
        f"{path}/decide",
        json={"record_ids": [records[0]["id"], bad_id], "decision": "approved"},
    )
    assert response.status_code == expected, response.text
    assert student.get(path).json() == before
    with Session(engine) as db:
        assert [
            event.model_dump() for event in db.exec(select(AuditEvent)).all()
        ] == audits


@pytest.mark.parametrize("case", ["empty", "duplicate", "too_many", "decision", "note"])
def test_batch_rejects_invalid_input(teacher, student, excuses, case):
    request, records, _, _ = excuses
    payload = {"record_ids": [records[0]["id"]], "decision": "approved"}
    if case == "empty":
        payload["record_ids"] = []
    elif case == "duplicate":
        payload["record_ids"] *= 2
    elif case == "too_many":
        payload["record_ids"] = [str(uuid4()) for _ in range(101)]
    elif case == "decision":
        payload["decision"] = "pending"
    else:
        payload["note"] = "x" * 10001
    path = decision_path(request)
    before = student.get(path).json()
    assert teacher.post(f"{path}/decide", json=payload).status_code == 422
    assert student.get(path).json() == before


def test_batch_requires_permission_and_open_request(student, teacher, clients, excuses):
    request, records, _, _ = excuses
    payload = {"record_ids": [records[0]["id"]], "decision": "approved"}
    path = decision_path(request)
    assert student.post(f"{path}/decide", json=payload).status_code == 403
    manager = clients("read_manager", {"classbook.manage"})
    assert manager.post(f"{path}/decide", json=payload).status_code == 403
    assert student.post(f"{path}/withdraw").status_code == 200
    assert teacher.post(f"{path}/decide", json=payload).status_code == 422


def test_inbox_summaries_only_include_actionable_pending_records(
    api, teacher, student, engine, excuses
):
    request, records, lessons, other = excuses
    with Session(engine) as db:
        user = db.get(User, student.actor_id)
        assert user is not None
        user.display_name = "Žák Černý"
        db.add(user)
        db.commit()

    def summary(client):
        response = client.get("/api/v1/classbook/excuse-inbox", params={"limit": 1})
        assert response.status_code == 200, response.text
        row = response.json()[0]
        assert row["student_name"] == "Žák Černý"
        assert row["id"] == request["id"]
        return row

    def instant(value):
        # SQLite's aggregate timestamps omit UTC offsets, like its table reads.
        value = datetime.fromisoformat(value)
        return value.replace(tzinfo=UTC) if value.tzinfo is None else value

    row = summary(teacher)
    assert row["pending_count"] == 2
    assert instant(row["starts_at"]) == instant(lessons[0]["starts_at"])
    assert instant(row["ends_at"]) == instant(lessons[1]["ends_at"])
    row = summary(other)
    assert row["pending_count"] == 1
    assert instant(row["starts_at"]) == instant(lessons[2]["starts_at"])
    assert instant(row["ends_at"]) == instant(lessons[2]["ends_at"])
    assert summary(api)["pending_count"] == 3
    response = teacher.post(
        f"{decision_path(request)}/items/{records[0]['id']}/decide",
        json={"decision": "rejected"},
    )
    assert response.status_code == 200, response.text
    row = summary(teacher)
    assert row["pending_count"] == 1
    assert instant(row["starts_at"]) == instant(lessons[1]["starts_at"])
    assert summary(api)["pending_count"] == 2
    assert student.get("/api/v1/classbook/excuse-inbox").status_code == 403


@pytest.mark.parametrize("custom_role", [False, True])
def test_attendance_only_teacher_reads_own_lessons_without_internal_notes(
    api, teacher, student, clients, engine, excuses, custom_role
):
    _, _, lessons, _ = excuses
    reader = teacher
    if custom_role:
        # The active role's school scope, rather than its name, determines ownership.
        reader = clients("attendance_clerk", {"attendance.mark"})
        with Session(engine) as db:
            db.add(
                RoleSchoolScope(
                    role_code="attendance_clerk", school_role_code="teacher"
                )
            )
            db.commit()
        response = api.patch(
            f"/api/v1/classbook/lessons/{lessons[0]['id']}",
            json={
                "actual_teacher_id": str(reader.actor_id),
                "expected_updated_at": lessons[0]["updated_at"],
                "correction_reason": "Oprava učitele",
            },
        )
        assert response.status_code == 200, response.text
    else:
        response = api.put(
            "/api/v1/admin/roles/teacher",
            json={
                "expected_revision": role_revision(api, "teacher"),
                "name": "Docházka",
                "permission_codes": ["attendance.mark"],
            },
        )
        assert response.status_code == 200, response.text
    response = reader.get(
        "/api/v1/classbook/my-lessons",
        params={"date_from": "2026-09-01", "date_to": "2026-09-02", "limit": 1},
    )
    assert response.status_code == 200, response.text
    assert [row["id"] for row in response.json()] == [lessons[0]["id"]]
    assert response.json()[0]["note"] is None
    response = reader.get(f"/api/v1/classbook/lessons/{lessons[0]['id']}")
    assert response.status_code == 200, response.text
    detail = response.json()
    assert detail["lesson"]["note"] is None
    assert detail["participants"][0]["attendance"]["note"] is None
    assert detail["participants"][0]["student_id"] == str(student.actor_id)
    outsider = clients("teacher")
    assert outsider.get("/api/v1/classbook/my-lessons").json() == []
    assert (
        outsider.get(f"/api/v1/classbook/lessons/{lessons[0]['id']}").status_code == 403
    )
    nonteacher = clients("attendance_observer", {"attendance.mark"})
    assert nonteacher.get("/api/v1/classbook/my-lessons").status_code == 403
    assert (
        nonteacher.get(f"/api/v1/classbook/lessons/{lessons[0]['id']}").status_code
        == 403
    )
    assert reader.get("/api/v1/classbook/classbook-entries").status_code == 403
    assert reader.get("/api/v1/classbook/my-attendance").status_code == 403


@pytest.mark.postgres
def test_inbox_and_batch_scopes_postgres(api, teacher, student, engine, excuses):
    test_inbox_summaries_only_include_actionable_pending_records(
        api, teacher, student, engine, excuses
    )
    request, records, _, _ = excuses
    response = teacher.post(
        f"{decision_path(request)}/decide",
        json={
            "record_ids": [records[1]["id"], records[2]["id"]],
            "decision": "approved",
        },
    )
    assert response.status_code == 403, response.text
    _, _, _, other = excuses
    path = decision_path(request)
    response = teacher.post(
        f"{path}/decide",
        json={"record_ids": [records[1]["id"]], "decision": "approved"},
    )
    assert response.status_code == 200, response.text
    response = other.post(
        f"{path}/items/{records[2]['id']}/decide", json={"decision": "rejected"}
    )
    assert response.status_code == 200, response.text
    assert student.get(path).json()["status"] == "closed"
    assert api.get("/api/v1/classbook/excuse-inbox").json() == []


@pytest.mark.postgres
def test_concurrent_batch_and_single_decisions_are_atomic(teacher, student, excuses):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier

    from fastapi.testclient import TestClient
    from server.main import app

    request, records, _, _ = excuses
    path = decision_path(request)
    barrier = Barrier(2)

    def decide(batch):
        with TestClient(app, headers={"X-Requested-With": "bod"}) as client:
            client.cookies.update(teacher.cookies)
            barrier.wait(timeout=10)
            if batch:
                return client.post(
                    f"{path}/decide",
                    json={
                        "record_ids": [record["id"] for record in records[:2]],
                        "decision": "approved",
                    },
                ).status_code
            return client.post(
                f"{path}/items/{records[1]['id']}/decide", json={"decision": "rejected"}
            ).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        statuses = list(pool.map(decide, [True, False]))
    assert sorted(statuses) == [200, 409]
    items = {row["attendance"]["id"]: row for row in student.get(path).json()["items"]}
    if statuses[0] == 200:
        for record in records[:2]:
            assert items[record["id"]]["item"]["decision"] == "approved"
            assert items[record["id"]]["attendance"]["is_excused"]
    else:
        assert items[records[0]["id"]]["item"]["decision"] == "pending"
        assert not items[records[0]["id"]]["attendance"]["is_excused"]
        assert items[records[1]["id"]]["item"]["decision"] == "rejected"


def test_private_reminder_and_repeat_resolution(api, teacher, student, clients):
    data = setup_plan(api, teacher, student)
    lesson = post(
        api,
        "classbook/lessons",
        dict(
            group_id=data["group"]["id"],
            subject_id=data["subject"]["id"],
            actual_teacher_id=str(teacher.actor_id),
            starts_at="2026-09-01T08:00:00+02:00",
            ends_at="2026-09-01T08:45:00+02:00",
            topic="Rovnice",
        ),
    )
    record = mark(teacher, lesson, student, note="Soukromá poznámka").json()
    assert (
        teacher.post(
            f"/api/v1/classbook/classbook-entries/{lesson['id']}/sign"
        ).status_code
        == 200
    )
    path = f"/api/v1/classbook/attendance/{record['id']}/reminders"
    assert clients("teacher").get(path).status_code == 403
    command = dict(command_id=str(uuid4()), recipient_id=str(student.actor_id))
    response = teacher.post(path, json=command)
    assert response.status_code == 200, response.text
    assert response.json()[0]["sent_at"]
    assert response.json()[0]["read_at"] is None
    assert teacher.post(path, json=command).json() == response.json()
    decision = dict(
        command_id=str(uuid4()),
        resolution="excused",
        reason="Doloženo",
        records=[dict(id=record["id"], expected_updated_at=record["updated_at"])],
    )
    url = "/api/v1/classbook/attendance-resolution"
    result = teacher.post(url, json=decision)
    assert result.status_code == 200, result.text
    assert result.json()[0]["is_excused"]
    assert "Soukromá poznámka" not in result.text
    assert teacher.post(url, json=decision).json() == result.json()
