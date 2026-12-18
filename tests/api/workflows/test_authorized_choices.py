from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from bod_school.models import ParentAccessGrants
from sqlmodel import Session, select

from tests.api.factories.authorization import grant_read, scoped_client
from tests.api.factories.timetable import setup_plan
from tests.api.support.http import post


def test_activity_author_gets_own_choices_without_school_directory(
    api, student, clients, engine
):
    author = scoped_client(
        clients, engine, "activity_only", "teacher", {"activities.write"}
    )
    data = setup_plan(api, author, student)
    response = author.get(
        "/api/v1/school/my-teaching-choices",
        params={
            "on_date": "2026-09-01",
        },
    )
    assert response.status_code == 200, response.text
    choice = response.json()[0]
    assert choice["group_id"] == data["group"]["id"]
    assert choice["students"][0]["record_code"].startswith("P-")
    assert author.get("/api/v1/school/classes").status_code == 403
    other = scoped_client(
        clients, engine, "other_activity_only", "teacher", {"activities.write"}
    )
    assert (
        other.get(
            "/api/v1/school/my-teaching-choices",
            params={
                "on_date": "2026-09-01",
            },
        ).json()
        == []
    )


def test_assignment_request_choices_and_write_use_same_scope(
    api, student, clients, engine
):
    author = scoped_client(
        clients,
        engine,
        "requester",
        "teacher",
        {
            "timetable.assignment.request",
        },
    )
    data = setup_plan(api, author, student)
    target = post(
        api,
        "school/school-years",
        {
            "name": "2027/2028",
            "starts_on": "2027-09-01",
            "ends_on": "2028-07-01",
        },
    )
    response = author.get("/api/v1/timetable/assignment-request-choices")
    assert response.status_code == 200, response.text
    choice = response.json()[0]
    assert choice["target_school_year_id"] == target["id"]
    payload = {
        key: choice[key]
        for key in (
            "source_group_id",
            "target_school_year_id",
            "subject_id",
            "valid_from",
            "valid_to",
        )
    } | {"command_id": str(uuid4())}
    created = post(author, "timetable/assignment-requests", payload)
    assert created["source_group_id"] == data["group"]["id"]
    other = scoped_client(
        clients,
        engine,
        "other_requester",
        "teacher",
        {
            "timetable.assignment.request",
        },
    )
    assert other.get("/api/v1/timetable/assignment-request-choices").json() == []
    assert (
        other.post("/api/v1/timetable/assignment-requests", json=payload).status_code
        == 403
    )
    assert author.get("/api/v1/school/subjects").status_code == 403


def test_classbook_choices_do_not_require_school_or_accounts_management(
    api, student, clients, engine
):
    author = scoped_client(
        clients, engine, "class_teacher", "teacher", {"attendance.excuse"}
    )
    data = setup_plan(api, author, student)
    path = "/api/v1/classbook/completeness-choices"
    response = author.get(path)
    assert response.status_code == 200, response.text
    assert response.json()[0]["class_id"] == data["cls"]["id"]
    assert (
        author.get(
            "/api/v1/classbook/completeness",
            params={
                "class_id": data["cls"]["id"],
                "date_from": "2026-09-01",
                "date_to": "2026-09-02",
            },
        ).status_code
        == 200
    )
    other = scoped_client(
        clients, engine, "other_class_teacher", "teacher", {"attendance.excuse"}
    )
    assert other.get(path).json() == []
    assert (
        other.get(
            "/api/v1/classbook/completeness",
            params={
                "class_id": data["cls"]["id"],
                "date_from": "2026-09-01",
                "date_to": "2026-09-02",
            },
        ).status_code
        == 403
    )
    manager = clients("classbook_only", {"classbook.manage"})
    response = manager.get("/api/v1/classbook/teacher-delegations/choices")
    assert response.status_code == 200, response.text
    choices = response.json()
    assert choices["classes"][0]["id"] == data["cls"]["id"]
    assert str(author.actor_id) in {row["id"] for row in choices["teachers"]}
    now = datetime.now(UTC)
    delegation = post(
        manager,
        "classbook/teacher-delegations",
        {
            "command_id": str(uuid4()),
            "class_id": data["cls"]["id"],
            "delegate_id": str(other.actor_id),
            "starts_at": now.isoformat(),
            "ends_at": (now + timedelta(days=1)).isoformat(),
            "can_view_reason": True,
            "can_decide": True,
        },
    )
    assert delegation["delegate_name"]
    assert manager.get("/api/v1/admin/users").status_code == 403


def test_parent_choices_require_excuse_grants_for_entire_interval(api, clients, engine):
    parent = clients("parent", {"classbook.read", "attendance.request"})
    children = [clients("student") for _ in range(2)]
    for child in children:
        post(
            api,
            "school/parent-students",
            {"parent_id": str(parent.actor_id), "student_id": str(child.actor_id)},
        )
        visible = parent.get("/api/v1/classbook/my-children").json()
        expected = [] if child is children[0] else [str(children[0].actor_id)]
        assert [row["student_id"] for row in visible] == expected
        grant_read(api, parent, child)
    with Session(engine) as db:
        for child in children:
            grants = db.exec(
                select(ParentAccessGrants).where(
                    ParentAccessGrants.student_id == child.actor_id
                )
            ).all()
            for grant in grants:
                grant.can_request_excuse = child is children[0]
                grant.record_from = datetime(2026, 9, 1).date()
                grant.record_to = datetime(2026, 10, 1).date()
                db.add(grant)
        db.commit()
    path = "/api/v1/classbook/my-children"
    assert len(parent.get(path).json()) == 2
    query = {
        "purpose": "request_excuse",
        "date_from": "2026-09-01",
        "date_to": "2026-10-01",
    }
    response = parent.get(path, params=query)
    assert response.status_code == 200, response.text
    assert [row["student_id"] for row in response.json()] == [str(children[0].actor_id)]
    assert parent.get(path, params=query | {"date_to": "2026-10-02"}).json() == []
    assert parent.get(path, params={"purpose": "request_excuse"}).status_code == 422
    denied = parent.post(
        "/api/v1/classbook/absence-notices",
        json={
            "command_id": str(uuid4()),
            "student_id": str(children[1].actor_id),
            "starts_at": "2026-09-02T08:00:00+02:00",
            "ends_at": "2026-09-02T09:00:00+02:00",
            "reason": "Nemoc",
        },
    )
    assert denied.status_code == 403
    changes = [
        dict(
            parent_id=str(parent.actor_id),
            student_id=str(children[0].actor_id),
            operation="unlink",
        )
    ]
    url = "/api/v1/school/family-links/"
    plan = api.post(url + "preview", json={"changes": changes}).json()
    assert plan["impacts"][0]["revoked_grants"] == 1
    assert len(parent.get(path).json()) == 2
    result = api.post(
        url + "confirm",
        json=dict(
            changes=changes,
            expected_revision=plan["preview_revision"],
            command_id=str(uuid4()),
        ),
    )
    assert result.status_code == 200, result.text
    assert [row["student_id"] for row in parent.get(path).json()] == [
        str(children[1].actor_id)
    ]


@pytest.mark.postgres
def test_notice_close_capability_matches_authorized_write(
    api, teacher, student, monkeypatch
):
    from bod_classbook import absence_notices
    from bod_classbook.routes import absence_notices as notice_routes

    now = datetime(2026, 8, 1, tzinfo=UTC)
    monkeypatch.setattr(absence_notices, "utcnow", lambda: now)
    monkeypatch.setattr(notice_routes, "utcnow", lambda: now)
    setup_plan(api, teacher, student)
    notice = post(
        student,
        "classbook/absence-notices",
        {
            "command_id": str(uuid4()),
            "student_id": str(student.actor_id),
            "starts_at": "2026-09-01T08:00:00+02:00",
            "ends_at": "2026-09-01T09:00:00+02:00",
            "reason": "Nemoc",
        },
    )
    now = datetime(2026, 9, 2, tzinfo=UTC)
    path = "/api/v1/classbook/excuse-requests/" + notice["id"]
    detail = teacher.get(path)
    assert detail.status_code == 200, detail.text
    assert detail.json()["can_close_notice"] is True
    own = student.get(path).json()
    assert own["can_close_notice"] is False
    assert "notice_close_forbidden" in own["close_notice_blockers"]
    command = {"command_id": str(uuid4()), "expected_updated_at": notice["updated_at"]}
    response = teacher.post(
        "/api/v1/classbook/absence-notices/" + notice["id"] + "/close", json=command
    )
    assert response.status_code == 200, response.text
    after = teacher.get(path).json()
    assert after["can_close_notice"] is False
    assert "notice_already_closed" in after["close_notice_blockers"]
