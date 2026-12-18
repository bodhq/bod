from uuid import uuid4

import pytest

from tests.api.support.http import post


@pytest.fixture
def allocation(api, student, clients):
    second = clients("student")
    third = clients("student")
    year = post(
        api,
        "school/school-years",
        {"name": "2027/28", "starts_on": "2027-09-01", "ends_on": "2028-07-01"},
    )
    return {
        "school_year_id": year["id"],
        "effective_on": "2027-09-01",
        "classes": [
            {"key": "A", "name": "1.A", "capacity": 1},
            {"key": "B", "name": "1.B", "capacity": 1},
        ],
        "students": [
            {"student_id": str(student.actor_id), "allowed_class_keys": ["A", "B"]},
            {"student_id": str(second.actor_id), "allowed_class_keys": ["A"]},
        ],
        "extra_student": str(third.actor_id),
    }


def request(data):
    return {key: value for key, value in data.items() if key != "extra_student"}


def test_class_allocation_rebalances_and_confirms_atomically(api, student, allocation):
    base = "/api/v1/school/class-allocation"
    payload = request(allocation)
    assert student.post(base + "-preview", json=payload).status_code == 403
    preview = api.post(base + "-preview", json=payload)
    assert preview.status_code == 200, preview.text
    result = preview.json()
    assert result["confirmation_available"] is True
    assert [row["assigned_class_key"] for row in result["students"]] == ["B", "A"]
    assert [row["assigned_count"] for row in result["classes"]] == [1, 1]
    command = payload | {
        "command_id": str(uuid4()),
        "expected_revision": result["preview_revision"],
    }
    assert student.post(base + "-confirm", json=command).status_code == 403
    confirmed = api.post(base + "-confirm", json=command)
    assert confirmed.status_code == 201, confirmed.text
    assert len(confirmed.json()["classes"]) == len(confirmed.json()["enrollments"]) == 2
    assert api.post(base + "-confirm", json=command).json() == confirmed.json()
    assert (
        api.post(
            base + "-confirm", json=command | {"command_id": str(uuid4())}
        ).status_code
        == 409
    )


@pytest.mark.parametrize("case", ["capacity", "invalid_selected", "unknown_student"])
def test_class_allocation_reports_conflicts_without_writes(api, allocation, case):
    base = "/api/v1/school/class-allocation"
    payload = request(allocation)
    if case == "capacity":
        payload["students"] = payload["students"] + [
            {"student_id": allocation["extra_student"]}
        ]
        expected = "allocation_unassigned"
    elif case == "invalid_selected":
        payload["students"] = [payload["students"][0] | {"selected_class_key": "C"}]
        expected = "invalid_selected_class_key"
    else:
        payload["students"] = [{"student_id": str(uuid4())}]
        expected = "student_missing_or_inactive"
    response = api.post(base + "-preview", json=payload)
    assert response.status_code == 200, response.text
    preview = response.json()
    assert preview["confirmation_available"] is False
    assert any(expected in row["conflicts"] for row in preview["students"])
    command = payload | {
        "command_id": str(uuid4()),
        "expected_revision": preview["preview_revision"],
    }
    assert api.post(base + "-confirm", json=command).status_code == 422
    assert api.get("/api/v1/school/classes").json() == []
