from uuid import UUID, uuid4

import pytest
from bod_grading.models import (
    ClassificationDecision,
)
from sqlmodel import Session, select

from tests.api.factories.grading import (
    assessment,
    decision,
    grade_data,
    policy,
    publish,
    scope,
)
from tests.api.support.http import post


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
    params = scope(data) | {
        "roster_on": "2027-01-31",
        "grade_limit": 1,
        "include_classification": True,
    }
    roster = teacher.get("/api/v1/grading/gradebook", params=params)
    assert roster.status_code == 200, roster.text
    row = next(
        item
        for item in roster.json()["students"]
        if item["student_id"] == intent["student_id"]
    )
    summary = row["classification_summary"]
    assert summary["average"] == plan["evidence"]["summary"]["average"]
    assert {mark["grade_id"] for mark in summary["contributions"]} == {
        first["id"],
        second["id"],
    }
    assert student.get("/api/v1/grading/gradebook", params=params).status_code == 403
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
