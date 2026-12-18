from uuid import uuid4

from tests.api.support.http import post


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
