from datetime import UTC, datetime, timedelta
from urllib.parse import urlsplit
from uuid import uuid4

import bod_classbook.absence_notices as absence_notices
import pytest

from tests.api.factories.authorization import grant_read
from tests.api.factories.timetable import publish, setup_plan
from tests.api.support.http import post


def test_personal_calendar_subscription_is_private_and_revocable(
    api, teacher, student, clients
):
    plan = setup_plan(api, teacher, student)
    publish(api, plan)
    other = clients("student")
    base = "/api/v1/timetable/calendar-subscriptions"
    assert (
        student.post(base, json={"student_id": str(other.actor_id)}).status_code == 403
    )
    created = student.post(base, json={})
    assert created.status_code == 201, created.text
    data = created.json()
    assert data["student_id"] == str(student.actor_id)
    token_url = urlsplit(data["url"])
    token = token_url.username
    assert token and len(token) == 43
    listing = student.get(base)
    assert listing.status_code == 200
    assert listing.json()[0]["id"] == data["id"]
    assert "url" not in listing.json()[0]
    assert token not in listing.text
    assert other.delete(f"{base}/{data['id']}").status_code == 403
    assert student.get(token_url.path).status_code == 404
    feed = student.get(token_url.path, auth=(token, ""))
    assert feed.status_code == 200, feed.text
    assert feed.headers["content-type"].startswith("text/calendar")
    assert "BEGIN:VCALENDAR" in feed.text
    cached = student.get(
        token_url.path,
        auth=(token, ""),
        headers={"If-None-Match": feed.headers["etag"]},
    )
    assert cached.status_code == 304
    assert student.delete(f"{base}/{data['id']}").status_code == 204
    assert student.delete(f"{base}/{data['id']}").status_code == 204
    assert student.get(token_url.path, auth=(token, "")).status_code == 404


def test_absence_notice_rejects_other_student_and_overlapping_dates(student, clients):
    other = clients("student")
    endpoint = "/api/v1/classbook/absence-notices"
    starts = datetime.now(UTC) + timedelta(days=7)
    payload = {
        "command_id": str(uuid4()),
        "student_id": str(student.actor_id),
        "starts_at": starts.isoformat(),
        "ends_at": (starts + timedelta(hours=4)).isoformat(),
        "reason": "Lékařské vyšetření",
    }
    assert other.post(endpoint, json=payload).status_code == 403
    first = student.post(endpoint, json=payload)
    assert first.status_code == 201, first.text
    assert first.json()["student_id"] == str(student.actor_id)
    assert student.post(endpoint, json=payload).json() == first.json()
    overlapping = payload | {
        "command_id": str(uuid4()),
        "starts_at": (starts + timedelta(hours=1)).isoformat(),
    }
    assert student.post(endpoint, json=overlapping).status_code == 409
    adjacent = payload | {
        "command_id": str(uuid4()),
        "starts_at": (starts + timedelta(hours=4)).isoformat(),
        "ends_at": (starts + timedelta(hours=5)).isoformat(),
    }
    assert student.post(endpoint, json=adjacent).status_code == 201


def test_parent_calendar_subscription_requires_relationship(api, student, clients):
    parent = clients("parent", {"timetable.read", "profile.self.read"})
    endpoint = "/api/v1/timetable/calendar-subscriptions"
    payload = {"student_id": str(student.actor_id)}
    assert parent.post(endpoint, json={}).status_code == 422
    assert parent.post(endpoint, json=payload).status_code == 403
    post(
        api,
        "school/parent-students",
        {"parent_id": str(parent.actor_id), "student_id": str(student.actor_id)},
    )
    grant_read(api, parent, student)
    created = parent.post(endpoint, json=payload)
    assert created.status_code == 201, created.text
    assert created.json()["student_id"] == str(student.actor_id)


def test_parent_grants_replace_revoke_and_require_adult_consent(api, student, clients):
    parent = clients("parent", {"timetable.read", "profile.self.read"})
    post(
        api,
        "school/parent-students",
        {"parent_id": str(parent.actor_id), "student_id": str(student.actor_id)},
    )
    base = "/api/v1/school/parent-access-grants"
    context_url = f"{base}/context/{parent.actor_id}/{student.actor_id}"
    context = api.get(context_url)
    assert context.status_code == 200
    assert context.json()["legacy_grant_count"] == 0
    assert (
        parent.post(
            "/api/v1/timetable/calendar-subscriptions",
            json={"student_id": str(student.actor_id)},
        ).status_code
        == 403
    )
    assert parent.get(context_url).status_code == 403
    subscription = "/api/v1/timetable/calendar-subscriptions"
    payload = {
        "command_id": str(uuid4()),
        "expected_revision": context.json()["revision"],
        "parent_id": str(parent.actor_id),
        "student_id": str(student.actor_id),
        "relationship": "parent",
        "access_from": (datetime.now(UTC) - timedelta(days=1)).date().isoformat(),
        "can_read": True,
        "can_request_excuse": False,
        "source": "Ověřený vztah",
    }
    saved = api.post(base, json=payload)
    assert saved.status_code == 201, saved.text
    assert api.post(base, json=payload).json() == saved.json()
    assert (
        api.post(base, json=payload | {"command_id": str(uuid4())}).status_code == 409
    )
    assert api.get(context_url).json()["legacy_grant_count"] == 0
    assert (
        parent.post(
            subscription, json={"student_id": str(student.actor_id)}
        ).status_code
        == 201
    )

    age_url = f"/api/v1/school/student-access-contexts/{student.actor_id}"
    initial = api.get(age_url)
    assert initial.status_code == 200
    adulthood = api.put(
        age_url,
        json={
            "command_id": str(uuid4()),
            "expected_revision": initial.json()["revision"],
            "adulthood_on": (datetime.now(UTC) - timedelta(days=1)).date().isoformat(),
            "source": "Dosažení zletilosti",
        },
    )
    assert adulthood.status_code == 200, adulthood.text
    assert (
        parent.post(
            subscription, json={"student_id": str(student.actor_id)}
        ).status_code
        == 403
    )
    fresh_context = api.get(context_url).json()
    consent = api.post(
        base,
        json=payload
        | {
            "command_id": str(uuid4()),
            "expected_revision": fresh_context["revision"],
            "adult_consent": True,
            "source": "Souhlas zletilého žáka",
        },
    )
    assert consent.status_code == 201, consent.text
    assert (
        parent.post(
            subscription, json={"student_id": str(student.actor_id)}
        ).status_code
        == 201
    )
    revoke = api.post(
        f"{base}/{consent.json()['id']}/revoke",
        json={
            "command_id": str(uuid4()),
            "expected_revision": consent.json()["revision"],
            "reason": "Souhlas byl odvolán",
        },
    )
    assert revoke.status_code == 200, revoke.text
    assert revoke.json()["revoked_at"] is not None
    assert (
        parent.post(
            subscription, json={"student_id": str(student.actor_id)}
        ).status_code
        == 403
    )


@pytest.mark.postgres
def test_absence_notice_closes_only_after_end_and_by_authorized_teacher(
    api, teacher, student, clients, monkeypatch
):
    setup_plan(api, teacher, student)
    other = clients("teacher", {"attendance.excuse", "classbook.read"})
    now = datetime.now(UTC)
    starts = now + timedelta(days=2)
    ends = starts + timedelta(hours=4)
    base = "/api/v1/classbook/absence-notices"
    notice = student.post(
        base,
        json={
            "command_id": str(uuid4()),
            "student_id": str(student.actor_id),
            "starts_at": starts.isoformat(),
            "ends_at": ends.isoformat(),
            "reason": "Vyšetření",
        },
    )
    assert notice.status_code == 201, notice.text
    url = f"{base}/{notice.json()['id']}/close"
    command = {
        "command_id": str(uuid4()),
        "expected_updated_at": notice.json()["updated_at"],
    }
    assert other.post(url, json=command).status_code == 403
    assert teacher.post(url, json=command).status_code == 422
    monkeypatch.setattr(absence_notices, "utcnow", lambda: ends + timedelta(minutes=1))
    closed = teacher.post(url, json=command)
    assert closed.status_code == 200, closed.text
    assert closed.json()["status"] == "closed"
    assert teacher.post(url, json=command).json() == closed.json()


def test_published_templates_and_substitution_work_respect_access(
    api, teacher, student, clients
):
    data = setup_plan(api, teacher, student)
    publish(api, data)
    outsider = clients("student")
    dates = {"date_from": "2026-09-01", "date_to": "2026-09-08"}
    templates_url = "/api/v1/timetable/published-templates"
    visible = student.get(templates_url, params=dates)
    assert visible.status_code == 200, visible.text
    assert len(visible.json()) == 1
    assert visible.json()[0]["version"]["id"] == data["version"]["id"]
    assert outsider.get(templates_url, params=dates).json() == []
    assert (
        outsider.get(
            templates_url, params=dates | {"student_id": str(student.actor_id)}
        ).status_code
        == 403
    )
    absence = post(
        api,
        "timetable/teacher-unavailability",
        {
            "teacher_id": str(teacher.actor_id),
            "starts_at": "2026-09-01T08:00:00+02:00",
            "ends_at": "2026-09-01T08:45:00+02:00",
        },
    )
    url = "/api/v1/timetable/substitution-work"
    assert student.get(url, params=dates).status_code == 403
    result = api.get(url, params=dates)
    assert result.status_code == 200, result.text
    body = result.json()
    assert body["total_unavailability"] == 1
    assert body["unavailability"][0]["id"] == absence["id"]
    assert body["total_lessons"] == 1
    assert body["lessons"][0]["lesson"]["teacher_id"] == str(teacher.actor_id)
