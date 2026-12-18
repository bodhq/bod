from uuid import UUID, uuid4

import pytest
from bod_grading.models import (
    GradingPolicyException,
    StudentGrade,
)
from sqlmodel import Session, select

from tests.api.factories.grading import (
    grade_data,
    policy,
)
from tests.api.support.http import post


def test_activity_conversion_uses_same_approved_policy(
    completed_activity, api, clients, engine
):
    teacher, student, data, version, attempt = completed_activity
    policy(api, clients, data, minimum="2", maximum="3")
    result = teacher.get(
        "/api/v1/activities/versions/" + version["id"] + "/results"
    ).json()[0]
    proposal = post(
        teacher,
        "activities/grade-proposals",
        {
            "command_id": str(uuid4()),
            "attempt_id": attempt["id"],
            "expected_attempt_revision": result["revision"],
            "scale": ["1", "2", "3"],
            "value": "2",
            "weight": "1",
        },
    )
    response = teacher.post(
        "/api/v1/activities/grade-proposals/" + proposal["id"] + "/convert",
        json={
            "command_id": str(uuid4()),
            "period_from": "2026-09-01",
            "period_to": "2027-07-01",
            "graded_on": "2026-12-01",
        },
    )
    assert response.status_code == 409, response.text
    assert response.json()["error"]["reason"] == "grading_policy_blocked"
    with Session(engine) as db:
        assert db.exec(select(StudentGrade)).all() == []
    assert (
        teacher.get("/api/v1/activities/grade-proposals/" + proposal["id"]).json()[
            "grade_created"
        ]
        is False
    )


@pytest.mark.parametrize(
    "severity,weight,allowed",
    [
        ("error", "1", False),
        ("human_review", "1", False),
        ("warning", "1", True),
        ("error", "2", True),
    ],
)
def test_activity_capability_matches_policy_without_writing(
    completed_activity, api, clients, engine, severity, weight, allowed
):
    from bod_core.audit.models import AuditEvent

    teacher, student, data, version, attempt = completed_activity
    policy(
        api,
        clients,
        data,
        severity=severity,
        minimum="2",
        maximum="3",
        allow_exceptions=severity == "human_review",
    )
    proposal = post(
        teacher,
        "activities/grade-proposals",
        {
            "command_id": str(uuid4()),
            "attempt_id": attempt["id"],
            "expected_attempt_revision": attempt["revision"],
            "scale": ["1", "2", "3"],
            "value": "2",
            "weight": weight,
        },
    )
    with Session(engine) as db:
        audit_ids = {row.id for row in db.exec(select(AuditEvent)).all()}
    for _ in range(2):
        response = teacher.get(
            "/api/v1/activities/versions/" + version["id"] + "/results",
            params={"graded_on": "2026-12-01"},
        )
        assert response.status_code == 200, response.text
        result = response.json()[0]
        assert result["grade_proposal_id"] == proposal["id"]
        assert result["can_convert_to_grade"] is allowed
        assert result["grade_conversion_blockers"] == (
            [] if allowed else ["grading_policy_blocked"]
        )
    with Session(engine) as db:
        assert db.exec(select(StudentGrade)).all() == []
        assert {row.id for row in db.exec(select(AuditEvent)).all()} == audit_ids
    converted = teacher.post(
        "/api/v1/activities/grade-proposals/" + proposal["id"] + "/convert",
        json={
            "command_id": str(uuid4()),
            "period_from": "2026-09-01",
            "period_to": "2027-07-01",
            "graded_on": "2026-12-01",
        },
    )
    assert converted.status_code == (200 if allowed else 409), converted.text
    if not allowed:
        assert converted.json()["error"]["reason"] == "grading_policy_blocked"


def test_activity_capability_does_not_consume_exception_and_rechecks_revocation(
    completed_activity, api, clients, engine
):
    from bod_core.audit.models import AuditEvent

    teacher, student, data, version, attempt = completed_activity
    approved, _, _ = policy(
        api, clients, data, minimum="2", maximum="3", allow_exceptions=True
    )
    proposal = post(
        teacher,
        "activities/grade-proposals",
        {
            "command_id": str(uuid4()),
            "attempt_id": attempt["id"],
            "expected_attempt_revision": attempt["revision"],
            "scale": ["1", "2", "3"],
            "value": "2",
            "weight": "1",
        },
    )
    reviewer = clients("policy_reviewer", {"grading.policy.override"})
    intended = grade_data(
        data, student, scale=["1", "2", "3"], scale_values={}, graded_on="2026-12-01"
    ) | {
        "expected_policy_revision": approved["revision"],
        "justification": "Schválená individuální odchylka při převodu aktivity",
    }
    exception = post(
        reviewer, "grading/policies/" + approved["id"] + "/exceptions", intended
    )
    path = "/api/v1/activities/versions/" + version["id"] + "/results"
    with Session(engine) as db:
        audit_ids = {row.id for row in db.exec(select(AuditEvent)).all()}
    for _ in range(2):
        response = teacher.get(path, params={"graded_on": "2026-12-01"})
        assert response.status_code == 200, response.text
        assert response.json()[0]["can_convert_to_grade"] is True
    with Session(engine) as db:
        saved = db.get(GradingPolicyException, UUID(exception["id"]))
        assert saved.used_by_grade_id is None
        assert db.exec(select(StudentGrade)).all() == []
        assert {row.id for row in db.exec(select(AuditEvent)).all()} == audit_ids
    revoked = reviewer.post(
        "/api/v1/grading/policies/exceptions/" + exception["id"] + "/revoke",
        json={"command_id": str(uuid4()), "expected_revision": exception["revision"]},
    )
    assert revoked.status_code == 200, revoked.text
    result = teacher.get(path, params={"graded_on": "2026-12-01"}).json()[0]
    assert result["can_convert_to_grade"] is False
    assert result["grade_conversion_blockers"] == ["grading_policy_blocked"]
    post(
        reviewer,
        "grading/policies/" + approved["id"] + "/exceptions",
        intended | {"command_id": str(uuid4())},
    )
    converted = teacher.post(
        "/api/v1/activities/grade-proposals/" + proposal["id"] + "/convert",
        json={
            "command_id": str(uuid4()),
            "period_from": "2026-09-01",
            "period_to": "2027-07-01",
            "graded_on": "2026-12-01",
        },
    )
    assert converted.status_code == 200, converted.text
    result = teacher.get(path, params={"graded_on": "2026-12-01"}).json()[0]
    assert result["grade_conversion_blockers"] == ["activity_grade_already_created"]
    with Session(engine) as db:
        rows = db.exec(select(GradingPolicyException)).all()
        assert [str(row.used_by_grade_id) for row in rows if row.used_by_grade_id] == [
            converted.json()["grade_id"]
        ]
