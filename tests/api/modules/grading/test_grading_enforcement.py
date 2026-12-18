from datetime import UTC, datetime, timedelta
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
    publish,
)
from tests.api.support.http import post


def test_approved_policy_enforced_for_create_correction_and_publish(
    grading_setup, api, clients, engine
):
    teacher, student, data = grading_setup
    approved, draft, approver = policy(api, clients, data, minimum="2", maximum="3")
    assert approved["enforced"] is True
    assert (
        teacher.get(
            "/api/v1/grading/policies/drafts/" + draft["id"] + "/approval-preview"
        ).status_code
        == 403
    )
    blocked = teacher.post("/api/v1/grading/grades", json=grade_data(data, student))
    assert blocked.status_code == 409, blocked.text
    assert blocked.json()["error"]["reason"] == "grading_policy_blocked"
    with Session(engine) as db:
        assert db.exec(select(StudentGrade)).all() == []
    saved = post(teacher, "grading/grades", grade_data(data, student, weight="2"))
    assert saved["policy_context"][0]["policy_id"] == approved["id"]
    assert saved["policy_context"][0]["findings"] == []
    published = publish(teacher, saved)
    invalid = teacher.patch(
        "/api/v1/grading/grades/" + saved["id"],
        json={
            "command_id": str(uuid4()),
            "expected_revision": published["revision"],
            "value": "3",
            "weight": "4",
            "reason": "Nepovolená váha",
        },
    )
    assert invalid.status_code == 409, invalid.text
    assert invalid.json()["error"]["reason"] == "grading_policy_blocked"
    assert (
        teacher.get(
            "/api/v1/grading/grades", params={"student_id": str(student.actor_id)}
        ).json()[0]["weight"]
        == "2.0000"
    )
    assert (
        approver.get(
            "/api/v1/grading/policies", params={"school_year_id": data["year"]["id"]}
        ).json()[0]["id"]
        == approved["id"]
    )


def test_justified_exception_is_exact_one_grade_and_revocable(
    grading_setup, api, clients, engine
):
    teacher, student, data = grading_setup
    approved, _, _ = policy(
        api, clients, data, minimum="2", maximum="3", allow_exceptions=True
    )
    reviewer = clients("policy_reviewer", {"grading.policy.override"})
    intended = grade_data(data, student, weight="4")
    exception = post(
        reviewer,
        "grading/policies/" + approved["id"] + "/exceptions",
        intended
        | {
            "expected_policy_revision": approved["revision"],
            "justification": "Odůvodněné individuální rozhodnutí",
        },
    )
    assert (
        teacher.post(
            "/api/v1/grading/policies/" + approved["id"] + "/exceptions",
            json=intended
            | {
                "expected_policy_revision": approved["revision"],
                "justification": "Vlastní výjimka",
            },
        ).status_code
        == 403
    )
    grade = post(teacher, "grading/grades", intended | {"command_id": str(uuid4())})
    assert grade["policy_context"][0]["exception_id"] == exception["id"]
    assert "justification" not in str(grade["policy_context"])
    detail = reviewer.get(
        "/api/v1/grading/policies/exceptions/" + exception["id"]
    ).json()
    assert detail["used_by_grade_id"] == grade["id"]
    duplicate = teacher.post(
        "/api/v1/grading/grades", json=intended | {"command_id": str(uuid4())}
    )
    assert duplicate.status_code == 409
    with Session(engine) as db:
        row = db.get(GradingPolicyException, UUID(exception["id"]))
        row.expires_at = datetime.now(UTC) - timedelta(seconds=1)
        db.add(row)
        db.commit()
    published = publish(teacher, grade)
    detail = reviewer.get(
        "/api/v1/grading/policies/exceptions/" + exception["id"]
    ).json()
    revoked = reviewer.post(
        "/api/v1/grading/policies/exceptions/" + exception["id"] + "/revoke",
        json={"command_id": str(uuid4()), "expected_revision": detail["revision"]},
    )
    assert revoked.status_code == 200, revoked.text
    invalid = teacher.patch(
        "/api/v1/grading/grades/" + grade["id"],
        json={
            "command_id": str(uuid4()),
            "expected_revision": published["revision"],
            "value": "2",
            "reason": "Běžná změna po odvolání výjimky",
        },
    )
    assert invalid.status_code == 409
    assert invalid.json()["error"]["reason"] == "grading_policy_blocked"


def test_warning_policy_preserves_findings(grading_setup, api, clients):
    teacher, student, data = grading_setup
    approved, _, _ = policy(
        api, clients, data, minimum="2", maximum="3", severity="warning"
    )
    saved = post(teacher, "grading/grades", grade_data(data, student, weight="1"))
    assert saved["policy_context"][0]["findings"][0]["severity"] == "warning"
    assert saved["policy_context"][0]["findings"][0]["code"] == "weight_below_minimum"
    assert approved["snapshot"]["constraints"]["severity"] == "warning"


@pytest.mark.postgres
def test_policy_migration_and_native_immutable_evidence(
    grading_setup, api, clients, engine
):
    from bod_grading.migrations import approved_policies_and_classification
    from sqlalchemy import text
    from sqlalchemy.exc import IntegrityError

    teacher, student, data = grading_setup
    approved, _, _ = policy(api, clients, data)
    saved = post(teacher, "grading/grades", grade_data(data, student))
    with engine.begin() as connection:
        approved_policies_and_classification(connection)
        approved_policies_and_classification(connection)
    with pytest.raises(IntegrityError), engine.begin() as connection:
        connection.execute(
            text(
                "UPDATE approved_grading_policies SET approval_reason = 'changed' "
                "WHERE id = :id"
            ),
            {"id": UUID(approved["id"])},
        )
    assert publish(teacher, saved)["policy_context"][0]["policy_id"] == approved["id"]


def test_new_policy_version_preserves_old_grade_context_and_historical_revision(
    grading_setup, api, clients
):
    teacher, student, data = grading_setup
    first, draft, approver = policy(api, clients, data, minimum="2", maximum="3")
    grade = publish(
        teacher, post(teacher, "grading/grades", grade_data(data, student, weight="2"))
    )
    next_draft = post(
        api,
        "grading/policy-drafts",
        {
            "command_id": str(uuid4()),
            "previous_id": draft["id"],
            "expected_previous_revision": draft["revision"],
            "school_year_id": data["year"]["id"],
            "subject_id": data["subject"]["id"],
            "title": "Nové pravidlo",
            "source_document_reference": "Změna školního řádu",
            "policy_text": "Nové váhy",
            "effective_from": "2026-09-01",
            "effective_to": "2027-07-01",
        },
    )
    post(
        api,
        "grading/policy-drafts/" + next_draft["id"] + "/constraints",
        {
            "command_id": str(uuid4()),
            "min_weight": "3",
            "max_weight": "4",
            "allowed_values": ["1", "2", "3", "4", "5"],
            "severity": "error",
        },
    )
    path = "grading/policies/drafts/" + next_draft["id"]
    preview = approver.get("/api/v1/" + path + "/approval-preview").json()
    second = post(
        approver,
        path + "/approve",
        {
            "command_id": str(uuid4()),
            "expected_revision": preview["revision"],
            "reason": "Nové schválení",
        },
    )
    assert second["previous_id"] == first["id"]
    rows = teacher.get(
        "/api/v1/grading/grades", params={"student_id": str(student.actor_id)}
    ).json()
    assert rows[0]["policy_context"][0]["policy_id"] == first["id"]
    changed = teacher.patch(
        "/api/v1/grading/grades/" + grade["id"],
        json={
            "command_id": str(uuid4()),
            "expected_revision": grade["revision"],
            "value": "2",
            "weight": "3",
            "reason": "Změna se schválenou vahou",
        },
    )
    assert changed.status_code == 200, changed.text
    assert changed.json()["policy_context"][0]["policy_id"] == second["id"]
    history = teacher.get("/api/v1/grading/grades/" + grade["id"] + "/history").json()
    assert history[0]["data"]["policy_context"][0]["policy_id"] == first["id"]
