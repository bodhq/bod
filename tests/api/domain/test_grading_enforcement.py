from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import pytest
from bod_grading.models import (
    ClassificationDecision,
    GradingPolicyException,
    StudentGrade,
)
from sqlmodel import Session, select

from .test_activity_result_recovery import completed_activity as completed_activity
from .test_er_workflows import post, setup_plan


@pytest.fixture
def grading_setup(api, clients):
    teacher = clients(
        "teacher",
        {"grading.write", "grading.classification.decide", "activities.write"},
    )
    student = clients("student", {"grading.read"})
    data = setup_plan(api, teacher, student)
    return teacher, student, data


def policy(
    api,
    clients,
    data,
    *,
    severity="error",
    allow_exceptions=False,
    minimum="0.1",
    maximum="10",
):
    draft = post(
        api,
        "grading/policy-drafts",
        {
            "command_id": str(uuid4()),
            "school_year_id": data["year"]["id"],
            "subject_id": data["subject"]["id"],
            "title": "Pravidla hodnocení",
            "source_document_reference": "Školní řád 2026",
            "policy_text": "Pravidla schválená školou",
            "effective_from": "2026-09-01",
            "effective_to": "2027-07-01",
        },
    )
    post(
        api,
        "grading/policy-drafts/" + draft["id"] + "/constraints",
        {
            "command_id": str(uuid4()),
            "min_weight": minimum,
            "max_weight": maximum,
            "allowed_values": ["1", "2", "3", "4", "5"],
            "severity": severity,
        },
    )
    approver = clients("policy_approver", {"grading.policy.approve"})
    path = "grading/policies/drafts/" + draft["id"]
    preview = approver.get("/api/v1/" + path + "/approval-preview")
    assert preview.status_code == 200, preview.text
    assert preview.json()["confirmation_available"] is True
    approved = post(
        approver,
        path + "/approve",
        {
            "command_id": str(uuid4()),
            "expected_revision": preview.json()["revision"],
            "allow_exceptions": allow_exceptions,
            "reason": "Schválení vedením školy",
        },
    )
    return approved, draft, approver


def grade_data(data, student, **changes):
    return {
        "command_id": str(uuid4()),
        "group_id": data["group"]["id"],
        "student_id": str(student.actor_id),
        "subject_id": data["subject"]["id"],
        "period_from": "2026-09-01",
        "period_to": "2027-07-01",
        "graded_on": "2027-01-05",
        "scale": ["1", "2", "3", "4", "5"],
        "scale_values": {"1": 1.0, "2": 2.0, "3": 3.0, "4": 4.0, "5": 5.0},
        "weight": "1",
        "value": "2",
        **changes,
    }


def publish(teacher, row):
    response = teacher.post(
        "/api/v1/grading/grades/" + row["id"] + "/publish",
        json={"command_id": str(uuid4()), "expected_revision": row["revision"]},
    )
    assert response.status_code == 200, response.text
    return response.json()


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


def scope(data):
    return {
        "group_id": data["group"]["id"],
        "subject_id": data["subject"]["id"],
        "period_from": "2026-09-01",
        "period_to": "2027-02-01",
    }


def decision(teacher, intent):
    preview = teacher.post(
        "/api/v1/grading/classification/decision-preview", json=intent
    )
    assert preview.status_code == 200, preview.text
    assert preview.json()["confirmation_available"] is True, preview.text
    payload = intent | {
        "command_id": str(uuid4()),
        "expected_preview_revision": preview.json()["preview_revision"],
    }
    saved = post(teacher, "grading/classification/decisions", payload)
    assert (
        teacher.post("/api/v1/grading/classification/decisions", json=payload).json()
        == saved
    )
    return saved


def test_classification_manual_decision_closure_history_and_explicit_correction(
    grading_setup, api, clients, engine
):
    teacher, student, data = grading_setup
    policy(api, clients, data)
    first = publish(
        teacher,
        post(
            teacher, "grading/grades", grade_data(data, student, value="2", weight="1")
        ),
    )
    second = publish(
        teacher,
        post(
            teacher, "grading/grades", grade_data(data, student, value="4", weight="3")
        ),
    )
    task = assessment(teacher, data)
    intent = scope(data) | {
        "student_id": str(student.actor_id),
        "value": "3",
        "justification": "Konečné pedagogické posouzení",
    }
    plan = teacher.post(
        "/api/v1/grading/classification/decision-preview", json=intent
    ).json()
    assert plan["evidence"]["summary"]["average"] == "3.50"
    with Session(engine) as db:
        assert db.exec(select(ClassificationDecision)).all() == []
    saved = decision(teacher, intent)
    assert saved["value"] == "3"
    assert saved["official_decision"] is True
    assert saved["document_issued"] is False
    assert set(saved["evidence"]["summary"]["included_grade_ids"]) == {
        first["id"],
        second["id"],
    }
    private = student.get("/api/v1/grading/classification/decisions/" + saved["id"])
    assert private.status_code == 200, private.text
    assert private.json()["evidence"] is None
    assert (
        clients("other_reader", {"grading.read"})
        .get("/api/v1/grading/classification/decisions/" + saved["id"])
        .status_code
        == 403
    )
    closer = clients("classification_closer", {"grading.classification.close"})
    preview = closer.post(
        "/api/v1/grading/classification/closure-preview", json=scope(data)
    )
    assert preview.status_code == 200, preview.text
    assert preview.json()["confirmation_available"] is True, preview.text
    payload = scope(data) | {
        "command_id": str(uuid4()),
        "expected_preview_revision": preview.json()["preview_revision"],
        "reason": "Schválená pololetní klasifikace",
    }
    closed = post(closer, "grading/classification/closures", payload)
    assert (
        closer.post("/api/v1/grading/classification/closures", json=payload).json()
        == closed
    )
    assert (
        teacher.post("/api/v1/grading/grades", json=grade_data(data, student)).json()[
            "error"
        ]["reason"]
        == "grading_period_closed"
    )
    task_path = "/api/v1/grading/assessments/" + task["id"]
    outcome = teacher.post(
        task_path + "/outcomes",
        json={
            "command_id": str(uuid4()),
            "student_id": str(student.actor_id),
            "status": "not_graded",
            "reason": "Pozdní změna",
        },
    )
    assert outcome.status_code == 409, outcome.text
    assert outcome.json()["error"]["reason"] == "grading_period_closed"
    outcome_preview = teacher.post(
        task_path + "/batch-outcomes-preview",
        json={"entries": [{"student_id": str(student.actor_id), "status": "absent"}]},
    )
    assert outcome_preview.status_code == 200, outcome_preview.text
    assert outcome_preview.json()["confirmation_available"] is False
    assert (
        outcome_preview.json()["validation_issues"][0]["reason"]
        == "grading_period_closed"
    )
    grade_preview = teacher.post(
        task_path + "/batch-preview",
        json={"entries": [{"student_id": str(student.actor_id), "value": "2"}]},
    )
    assert grade_preview.status_code == 200, grade_preview.text
    assert grade_preview.json()["confirmation_available"] is False
    assert (
        grade_preview.json()["validation_issues"][0]["reason"]
        == "grading_period_closed"
    )
    blocked = teacher.patch(
        "/api/v1/grading/grades/" + first["id"],
        json={
            "command_id": str(uuid4()),
            "expected_revision": first["revision"],
            "value": "1",
            "reason": "Běžná oprava",
        },
    )
    assert blocked.status_code == 409, blocked.text
    assert blocked.json()["error"]["reason"] == "grading_period_closed"
    assert (
        teacher.post(
            "/api/v1/grading/classification/decision-preview",
            json=intent
            | {
                "previous_id": saved["id"],
                "expected_previous_revision": saved["revision"],
                "correction_reason": "Bez oprávnění",
            },
        ).status_code
        == 403
    )
    corrector = clients("classification_corrector", {"grading.classification.correct"})
    corrected = decision(
        corrector,
        intent
        | {
            "value": "2",
            "previous_id": saved["id"],
            "expected_previous_revision": saved["revision"],
            "correction_reason": "Oprava podle rozhodnutí pedagogické rady",
            "source_reference": "Zápis rady 2027/01",
        },
    )
    assert corrected["version"] == 2
    assert corrected["closure_id"] == closed["id"]
    document = "/api/v1/grading/classification/closures/" + closed["id"] + "/extract"
    original = closer.get(document)
    assert original.status_code == 200, original.text
    assert original.json()["lines"][0]["decision_id"] == saved["id"]
    assert (
        closer.get(document, params={"variant": "corrected"}).json()["lines"][0][
            "decision_id"
        ]
        == corrected["id"]
    )
    assert corrected["previous_id"] == saved["id"]
    assert (
        closer.get("/api/v1/grading/classification/closures/" + closed["id"]).json()[
            "snapshot"
        ]
        == closed["snapshot"]
    )
    old = corrector.get(
        "/api/v1/grading/classification/decisions/" + saved["id"]
    ).json()
    assert old["value"] == "3"
    assert old["evidence_revision"] == saved["evidence_revision"]
    history = student.get(
        "/api/v1/grading/classification/decisions",
        params=scope(data)
        | {"student_id": str(student.actor_id), "latest_only": False},
    ).json()
    assert [row["version"] for row in history] == [2, 1]
    assert all(
        row["evidence"] is None and row["correction_reason"] is None for row in history
    )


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


def assessment(teacher, data):
    payload = grade_data(data, type("Unused", (), {"actor_id": uuid4()})())
    for key in ("student_id", "value"):
        payload.pop(key)
    payload |= {"title": "Písemná práce", "kind": "test"}
    saved = post(teacher, "grading/assessments", payload)
    response = teacher.post(
        "/api/v1/grading/assessments/" + saved["id"] + "/publish",
        json={"command_id": str(uuid4()), "expected_revision": saved["revision"]},
    )
    assert response.status_code == 200, response.text
    return response.json()


def test_batch_preview_validates_policy_and_rolls_back_exception_consumption(
    grading_setup, api, clients, engine
):
    teacher, student, data = grading_setup
    item = assessment(teacher, data)
    approved, _, _ = policy(
        api, clients, data, minimum="2", maximum="3", allow_exceptions=True
    )
    path = "/api/v1/grading/assessments/" + item["id"]
    entries = [{"student_id": str(student.actor_id), "value": "2"}]
    first = teacher.post(path + "/batch-preview", json={"entries": entries})
    assert first.status_code == 200, first.text
    assert first.json()["confirmation_available"] is False
    assert first.json()["validation_issues"][0]["reason"] == "grading_policy_blocked"
    assert (
        teacher.post(path + "/batch-preview", json={"entries": entries}).json()[
            "preview_revision"
        ]
        == first.json()["preview_revision"]
    )
    reviewer = clients("policy_reviewer", {"grading.policy.override"})
    exception = post(
        reviewer,
        "grading/policies/" + approved["id"] + "/exceptions",
        grade_data(data, student, assessment_id=item["id"])
        | {
            "expected_policy_revision": approved["revision"],
            "justification": "Schválená nižší váha práce",
        },
    )
    good = teacher.post(path + "/batch-preview", json={"entries": entries})
    assert good.status_code == 200, good.text
    assert good.json()["confirmation_available"] is True, good.text
    with Session(engine) as db:
        assert db.exec(select(StudentGrade)).all() == []
        assert (
            db.get(GradingPolicyException, UUID(exception["id"])).used_by_grade_id
            is None
        )
    response = teacher.post(
        path + "/batch-drafts",
        json={
            "command_id": str(uuid4()),
            "expected_preview_revision": good.json()["preview_revision"],
            "entries": entries,
        },
    )
    assert response.status_code == 201, response.text
    grade = response.json()["grades"][0]
    publication = teacher.post(
        path + "/batch-publish-preview", json={"grade_ids": [grade["id"]]}
    )
    assert publication.status_code == 200, publication.text
    assert publication.json()["confirmation_available"] is True, publication.text
    assert publication.json()["grades"][0]["recipients"][0]["user_id"] == str(
        student.actor_id
    )
    published = teacher.post(
        path + "/batch-publish",
        json={
            "command_id": str(uuid4()),
            "grade_ids": [grade["id"]],
            "expected_preview_revision": publication.json()["preview_revision"],
        },
    )
    assert published.status_code == 200, published.text


def test_new_policy_blocks_old_batch_publication_before_writing(
    grading_setup, api, clients
):
    teacher, student, data = grading_setup
    item = assessment(teacher, data)
    grade = post(
        teacher, "grading/grades", grade_data(data, student, assessment_id=item["id"])
    )
    path = "/api/v1/grading/assessments/" + item["id"]
    request = {"grade_ids": [grade["id"]]}
    old = teacher.post(path + "/batch-publish-preview", json=request)
    assert old.status_code == 200, old.text
    assert old.json()["confirmation_available"] is True
    policy(api, clients, data, minimum="2", maximum="3")
    fresh = teacher.post(path + "/batch-publish-preview", json=request)
    assert fresh.status_code == 200, fresh.text
    assert fresh.json()["confirmation_available"] is False
    assert fresh.json()["validation_issues"][0]["reason"] == "grading_policy_blocked"
    assert (
        teacher.post(path + "/batch-publish-preview", json=request).json()[
            "preview_revision"
        ]
        == fresh.json()["preview_revision"]
    )
    stale = teacher.post(
        path + "/batch-publish",
        json=request
        | {
            "command_id": str(uuid4()),
            "expected_preview_revision": old.json()["preview_revision"],
        },
    )
    assert stale.status_code == 409, stale.text
    assert stale.json()["error"]["reason"] == "stale_preview"
    assert (
        teacher.get(
            "/api/v1/grading/grades", params={"student_id": str(student.actor_id)}
        ).json()[0]["status"]
        == "draft"
    )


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


def test_closure_preview_detects_new_evidence_and_pending_drafts(
    grading_setup, api, clients
):
    teacher, student, data = grading_setup
    policy(api, clients, data)
    grade = publish(teacher, post(teacher, "grading/grades", grade_data(data, student)))
    intent = scope(data) | {
        "student_id": str(student.actor_id),
        "value": "2",
        "justification": "Pedagogické posouzení",
    }
    old = teacher.post(
        "/api/v1/grading/classification/decision-preview", json=intent
    ).json()
    pending = post(teacher, "grading/grades", grade_data(data, student, value="5"))
    stale = teacher.post(
        "/api/v1/grading/classification/decisions",
        json=intent
        | {
            "command_id": str(uuid4()),
            "expected_preview_revision": old["preview_revision"],
        },
    )
    assert stale.status_code == 409
    assert stale.json()["error"]["reason"] == "classification_preview_stale"
    blocked = teacher.post(
        "/api/v1/grading/classification/decision-preview", json=intent
    ).json()
    assert blocked["confirmation_available"] is False
    assert any(
        item["code"] == "classification_unpublished_grades"
        for item in blocked["issues"]
    )
    withdrawn = teacher.post(
        "/api/v1/grading/grades/" + pending["id"] + "/withdraw",
        json={
            "command_id": str(uuid4()),
            "expected_revision": pending["revision"],
            "reason": "Neplatný koncept",
        },
    )
    assert withdrawn.status_code == 200, withdrawn.text
    saved = decision(teacher, intent)
    assert saved["evidence"]["summary"]["included_grade_ids"] == [grade["id"]]
    assert saved["evidence"]["excluded_grades"][0]["id"] == pending["id"]
    closer = clients("classification_closer", {"grading.classification.close"})
    valid = closer.post(
        "/api/v1/grading/classification/closure-preview", json=scope(data)
    ).json()
    assert valid["confirmation_available"] is True
    publish(
        teacher, post(teacher, "grading/grades", grade_data(data, student, value="4"))
    )
    blocked = closer.post(
        "/api/v1/grading/classification/closure-preview", json=scope(data)
    ).json()
    assert blocked["confirmation_available"] is False
    assert any(
        item["code"] == "classification_decision_evidence_stale"
        for item in blocked["issues"]
    )
    stale = closer.post(
        "/api/v1/grading/classification/closures",
        json=scope(data)
        | {
            "command_id": str(uuid4()),
            "expected_preview_revision": valid["preview_revision"],
            "reason": "Stará uzávěrka",
        },
    )
    assert stale.status_code == 409


@pytest.mark.postgres
def test_concurrent_approval_and_closure_keep_single_immutable_decision(
    grading_setup, api, clients, engine
):
    from concurrent.futures import ThreadPoolExecutor

    from bod_core.migrations import migrate
    from server.compat.migrations import upgrade_legacy
    from sqlalchemy import text
    from sqlalchemy.exc import IntegrityError

    migrate(engine, legacy_upgrade=upgrade_legacy)
    teacher, student, data = grading_setup
    first, draft, approver = policy(api, clients, data)
    next_draft = post(
        api,
        "grading/policy-drafts",
        {
            "command_id": str(uuid4()),
            "previous_id": draft["id"],
            "expected_previous_revision": draft["revision"],
            "school_year_id": data["year"]["id"],
            "subject_id": data["subject"]["id"],
            "title": "Nová verze",
            "source_document_reference": "Řád 2027",
            "policy_text": "Nové schválení pravidel",
            "effective_from": "2026-09-01",
            "effective_to": "2027-07-01",
        },
    )
    post(
        api,
        "grading/policy-drafts/" + next_draft["id"] + "/constraints",
        {
            "command_id": str(uuid4()),
            "min_weight": "0.1",
            "max_weight": "10",
            "allowed_values": ["1", "2", "3", "4", "5"],
            "severity": "error",
        },
    )
    second_approver = clients("second_approver", {"grading.policy.approve"})
    path = "/api/v1/grading/policies/drafts/" + next_draft["id"]
    preview = approver.get(path + "/approval-preview").json()
    payload = {
        "command_id": str(uuid4()),
        "expected_revision": preview["revision"],
        "reason": "Potvrzená verze",
    }
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(
            pool.map(
                lambda client: client.post(path + "/approve", json=payload),
                [approver, second_approver],
            )
        )
    assert sorted(response.status_code for response in responses) == [201, 409], [
        response.text for response in responses
    ]
    current = next(
        response.json() for response in responses if response.status_code == 201
    )
    assert current["previous_id"] == first["id"]
    publish(teacher, post(teacher, "grading/grades", grade_data(data, student)))
    saved = decision(
        teacher,
        scope(data)
        | {
            "student_id": str(student.actor_id),
            "value": "2",
            "justification": "Pololetní rozhodnutí",
        },
    )
    one = clients("closer_one", {"grading.classification.close"})
    two = clients("closer_two", {"grading.classification.close"})
    preview = one.post(
        "/api/v1/grading/classification/closure-preview", json=scope(data)
    ).json()
    payload = scope(data) | {
        "command_id": str(uuid4()),
        "expected_preview_revision": preview["preview_revision"],
        "reason": "Pololetní uzávěrka",
    }
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(
            pool.map(
                lambda client: client.post(
                    "/api/v1/grading/classification/closures", json=payload
                ),
                [one, two],
            )
        )
    assert sorted(response.status_code for response in responses) == [201, 409], [
        response.text for response in responses
    ]
    closed = next(
        response.json() for response in responses if response.status_code == 201
    )
    for table, identity in [
        ("grading_classification_decisions", saved["id"]),
        ("grading_classification_closures", closed["id"]),
    ]:
        with pytest.raises(IntegrityError), engine.begin() as connection:
            connection.execute(
                text(f"DELETE FROM {table} WHERE id = :id"), {"id": UUID(identity)}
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
