from uuid import uuid4

from tests.api.support.http import post


def test_data_policy_requires_permission_and_rejects_stale_or_reused_commands(
    api, student
):
    url = "/api/v1/admin/data-policies"
    assert student.get(url).status_code == 403
    policies = api.get(url)
    assert policies.status_code == 200
    policy = next(row for row in policies.json() if row["dataset"] == "users.contacts")
    assert not policy["configured"]
    payload = {
        "command_id": str(uuid4()),
        "expected_revision": policy["revision"],
        "purpose": "Kontaktování zákonných zástupců",
        "lawful_basis": "Plnění povinností školy",
        "source": "Zákonný zástupce",
        "recipients": ["Škola"],
        "retention_days": 365,
        "retention_rule": "Po dobu školního roku",
    }
    endpoint = url + "/users.contacts"
    assert student.put(endpoint, json=payload).status_code == 403
    saved = api.put(endpoint, json=payload)
    assert saved.status_code == 200, saved.text
    assert saved.json()["configured"] is True
    assert saved.json()["purpose"] == payload["purpose"]
    assert api.put(endpoint, json=payload).json() == saved.json()
    assert api.put(endpoint, json=payload | {"purpose": "Jiný účel"}).status_code == 409
    assert (
        api.put(endpoint, json=payload | {"command_id": str(uuid4())}).status_code
        == 409
    )
    current = next(
        row for row in api.get(url).json() if row["dataset"] == "users.contacts"
    )
    assert current["revision"] == saved.json()["revision"]
    assert current["purpose"] == payload["purpose"]


def test_teacher_qualification_intervals_are_scoped_and_do_not_overlap(
    api, teacher, student
):
    subject = post(api, "school/subjects", {"code": "INF", "name": "Informatika"})
    url = f"/api/v1/school/teacher-qualifications/{teacher.actor_id}/{subject['id']}"
    assert student.get(url).status_code == 403
    empty = api.get(url)
    assert empty.status_code == 200, empty.text
    assert empty.json()["status"] == "unknown"
    payload = {
        "command_id": str(uuid4()),
        "expected_revision": empty.json()["revision"],
        "status": "qualified",
        "valid_from": "2026-09-01",
        "source": "Diplom",
    }
    first = api.put(url, json=payload)
    assert first.status_code == 200, first.text
    assert first.json()["status"] == "qualified"
    assert api.put(url, json=payload).json() == first.json()
    second = payload | {
        "command_id": str(uuid4()),
        "expected_revision": first.json()["revision"],
        "valid_from": "2027-01-01",
        "status": "not_qualified",
    }
    assert api.put(url, json=second).status_code == 409
    closed = api.put(url, json=second | {"close_previous": True})
    assert closed.status_code == 200, closed.text
    assert (
        api.get(url, params={"on_date": "2026-12-31"}).json()["status"] == "qualified"
    )
    assert (
        api.get(url, params={"on_date": "2027-01-01"}).json()["status"]
        == "not_qualified"
    )
    assert api.get(url, params={"on_date": "2026-08-31"}).json()["status"] == "unknown"
