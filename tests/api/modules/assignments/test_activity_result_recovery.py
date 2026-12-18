from uuid import uuid4

import pytest

from tests.api.support.http import post


def test_results_restore_proposal_and_converted_grade_without_directory(
    completed_activity, clients
):
    author, pupil, data, version, attempt = completed_activity
    path = "/api/v1/activities/versions/" + version["id"] + "/results"
    result = author.get(path).json()[0]
    assert result["student_name"] == "Jan Novák"
    assert result["student_record_code"].startswith("P-")
    assert result["teaching_context"]["group_name"] == "1.A"
    assert result["teaching_context"]["subject_name"] == "Matematika"
    assert result["can_convert_to_grade"] is True
    assert result["grade_proposal_id"] is None
    assert author.get("/api/v1/admin/users").status_code == 403
    payload = {
        "command_id": str(uuid4()),
        "attempt_id": attempt["id"],
        "expected_attempt_revision": result["revision"],
        "scale": ["1", "2", "3"],
        "value": "2",
        "weight": "1.5",
    }
    proposal = post(author, "activities/grade-proposals", payload)
    proposal_path = "/api/v1/activities/grade-proposals/" + proposal["id"]
    read = author.get(proposal_path)
    assert read.status_code == 200, read.text
    assert read.json()["revision"] == proposal["revision"]
    assert read.json()["status"] == "draft"
    assert read.json()["grade_created"] is False
    assert read.json()["weight"] == "1.5000"
    assert read.json()["value"] == "2"
    assert read.json()["scale"] == payload["scale"]
    assert author.get(path).json()[0]["grade_proposal_id"] == proposal["id"]
    repeated = post(
        author, "activities/grade-proposals", payload | {"command_id": str(uuid4())}
    )
    assert repeated["id"] == proposal["id"]
    other = clients("teacher", {"activities.write"})
    assert other.get(proposal_path).status_code == 403
    assert other.get(path).status_code == 403
    assert pupil.get(proposal_path).status_code == 403
    command = {
        "command_id": str(uuid4()),
        "period_from": "2026-09-01",
        "period_to": "2027-07-01",
        "graded_on": "2026-12-01",
    }
    response = author.post(proposal_path + "/convert", json=command)
    assert response.status_code == 200, response.text
    converted = response.json()
    assert author.post(proposal_path + "/convert", json=command).json() == converted
    saved = author.get(proposal_path).json()
    assert saved["grade_created"] is True
    assert saved["status"] == "converted"
    assert saved["grade_id"] == converted["grade_id"]
    result = author.get(path).json()[0]
    assert result["grade_id"] == converted["grade_id"]
    assert result["can_create_grade_proposal"] is False
    assert result["can_convert_to_grade"] is False
    assert result["grade_conversion_blockers"] == ["activity_grade_already_created"]


def test_historical_result_keeps_name_and_uses_membership_at_grade_date(
    completed_activity, api
):
    author, pupil, data, version, attempt = completed_activity
    enrollment = api.get("/api/v1/school/class-enrollments").json()[0]
    response = api.patch(
        "/api/v1/school/class-enrollments/" + enrollment["id"],
        json={"valid_to": "2026-10-01"},
    )
    assert response.status_code == 200, response.text
    path = "/api/v1/activities/versions/" + version["id"] + "/results"
    result = author.get(path).json()[0]
    assert result["student_name"] == "Jan Novák"
    assert result["can_convert_to_grade"] is False
    assert result["grade_conversion_blockers"] == ["grade_student_not_in_group"]
    historical = author.get(path, params={"graded_on": "2026-09-01"}).json()[0]
    assert historical["can_convert_to_grade"] is True


def test_activity_only_author_can_restore_proposal_but_cannot_write_grade(
    completed_activity, engine
):
    from bod_core.access.models import RolePermission
    from sqlalchemy import delete
    from sqlmodel import Session

    author, _, _, version, attempt = completed_activity
    with Session(engine) as db:
        db.execute(
            delete(RolePermission).where(
                RolePermission.role_code == "teacher",
                RolePermission.permission_code == "grading.write",
            )
        )
        db.commit()
    result = author.get(
        "/api/v1/activities/versions/" + version["id"] + "/results"
    ).json()[0]
    assert result["can_create_grade_proposal"] is True
    assert result["can_convert_to_grade"] is False
    assert result["grade_conversion_blockers"]
    proposal = post(
        author,
        "activities/grade-proposals",
        {
            "command_id": str(uuid4()),
            "attempt_id": attempt["id"],
            "expected_attempt_revision": result["revision"],
            "scale": ["1", "2"],
            "value": "1",
            "weight": "1",
        },
    )
    path = "/api/v1/activities/grade-proposals/" + proposal["id"]
    assert author.get(path).status_code == 200
    response = author.post(
        path + "/convert",
        json={
            "command_id": str(uuid4()),
            "period_from": "2026-09-01",
            "period_to": "2027-07-01",
            "graded_on": "2026-12-01",
        },
    )
    assert response.status_code == 403
    assert author.get(path).json()["grade_created"] is False


@pytest.mark.postgres
def test_concurrent_proposal_creation_uses_one_attempt_identity(completed_activity):
    from concurrent.futures import ThreadPoolExecutor

    author, _, _, _, attempt = completed_activity
    payload = {
        "attempt_id": attempt["id"],
        "expected_attempt_revision": attempt["revision"],
        "scale": ["1", "2"],
        "value": "1",
        "weight": "1",
    }

    def create():
        return author.post(
            "/api/v1/activities/grade-proposals",
            json=payload | {"command_id": str(uuid4())},
        )

    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(lambda _: create(), range(2)))
    assert [r.status_code for r in responses] == [201, 201]
    assert responses[0].json()["id"] == responses[1].json()["id"]
