from uuid import uuid4

import pytest

from tests.api.factories.grading import assessment, grade_data, publish
from tests.api.support.http import post


def test_teacher_and_student_can_trace_weighted_average(grading_setup):
    teacher, student, data = grading_setup
    path = "grading/grades"
    seed = grade_data(data, student)
    params = {
        key: seed[key]
        for key in ("student_id", "subject_id", "period_from", "period_to")
    }
    url = f"/api/v1/{path}/average"
    assert student.get(url, params=params).json()["average"] is None
    ids = set()
    for value, weight in [("1", "3"), ("2", "1"), ("3", "2")]:
        mark = post(
            teacher, path, grade_data(data, student, value=value, weight=weight)
        )
        ids.add(publish(teacher, mark)["id"])
    other = publish(
        teacher, post(teacher, path, grade_data(data, student, scale_values={}))
    )
    post(teacher, path, grade_data(data, student, value="5", weight="9"))
    for actor in (teacher, student):
        response = actor.get(url, params=params)
        assert response.status_code == 200
        result = response.json()
        assert result["average"] == "1.83"
        assert set(result["included_grade_ids"]) == ids
        assert {item["grade_id"] for item in result["contributions"]} == ids
        assert result["exclusions"] == {other["id"]: "non_numeric"}


@pytest.mark.parametrize("change", [{"weight": "3"}, {"scale_values": {"2": 1.0}}])
def test_shared_assessment_cannot_change_scoring_for_one_recipient(
    grading_setup, change
):
    teacher, student, data = grading_setup
    task = assessment(teacher, data)
    intended = grade_data(data, student, assessment_id=task["id"])
    url = "/api/v1/grading/grades"
    assert teacher.post(url, json=intended | change).status_code == 422
    saved = post(teacher, "grading/grades", intended | {"command_id": str(uuid4())})
    result = teacher.patch(
        f"{url}/{saved['id']}",
        json={
            "command_id": str(uuid4()),
            "expected_revision": saved["revision"],
            "reason": "Oprava",
            "value": saved["value"],
            "comment": None,
            **change,
        },
    )
    assert result.status_code == 422
    assert "grade_assessment_mismatch" in result.text
