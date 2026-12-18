from uuid import UUID, uuid4

from bod_grading.models import (
    GradingPolicyException,
    StudentGrade,
)
from sqlmodel import Session, select

from tests.api.factories.grading import (
    assessment,
    grade_data,
    policy,
)
from tests.api.support.http import post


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
