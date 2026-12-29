import sqlite3
from contextlib import closing

import pytest
from server.scripts.export_school import export_school
from sqlmodel import Session

from tests.api.factories.timetable import setup_plan
from tests.api.modules.school.test_rollover_destinations import (
    confirm,
    next_year,
    request_for,
)
from tests.api.support.http import post


@pytest.mark.parametrize(
    "engine",
    [
        "sqlite",
        pytest.param("fresh", marks=pytest.mark.postgres),
        pytest.param("upgrade", marks=pytest.mark.postgres),
    ],
    indirect=True,
)
def test_independent_studies_survive_rollover_and_export(
    api, teacher, student, engine, tmp_path
):
    data = setup_plan(api, teacher, student)
    first, second = [
        post(api, "school/study-fields", dict(code=code, name=code))["id"]
        for code in ("IT", "ELE")
    ]
    year = data["year"]["id"]
    source = post(api, "school/classes", dict(school_year_id=year, name="1.B"))
    path = "/api/v1/school/class-enrollments"
    original = api.get(path).json()[0]
    pupil = str(student.actor_id)
    enrollment = dict(
        student_id=pupil,
        class_id=source["id"],
        valid_from="2026-09-01",
        study_field_id=second,
    )
    assert api.post(path, json=enrollment).status_code == 409
    updated = api.patch(path + "/" + original["id"], json=dict(study_field_id=first))
    assert updated.status_code == 200, updated.text
    for changes in (
        dict(study_field_id=first),
        dict(study_field_id=None),
        dict(class_id=data["cls"]["id"], valid_from="2026-09-02"),
    ):
        conflict = api.post(path, json=enrollment | changes)
        assert conflict.status_code == 409, conflict.text
    post(api, "school/class-enrollments", enrollment)
    post(
        api,
        "school/teaching-groups",
        dict(
            school_year_id=year,
            name="1.B",
            membership_mode="class_enrollment",
            source_class_id=source["id"],
        ),
    )
    target = next_year(api)
    request = request_for(data, target)
    request["classes"].append(dict(source_class_id=source["id"], target_name="2.B"))
    previews = "/api/v1/school/year-rollovers/previews"
    exception = dict(student_id=pupil, target_class_name=None)

    def override(**changes):
        return api.post(
            previews, json=request | dict(student_destinations=[exception | changes])
        )

    assert override().status_code == 422
    assert (
        override(source_class_id=source["id"], target_class_name="2.A").status_code
        == 422
    )
    individual = override(source_class_id=source["id"])
    assert individual.status_code == 201, individual.text
    assert {
        s["study_field_id"] for s in individual.json()["students"] if s["graduated"]
    } == {second}
    preview = post(api, "school/year-rollovers/previews", request)
    assert preview["can_confirm"], preview
    assert {
        s["study_field_id"]: s["target_class_name"] for s in preview["students"]
    } == {first: "2.A", second: "2.B"}
    result = confirm(api, preview)
    assert result["student_count"] == 1 and len(result["group_ids"]) == 2
    assert result["graduated_student_ids"] == []
    classes = {c["id"]: c["name"] for c in api.get("/api/v1/school/classes").json()}
    expected = {("1.A", first), ("2.A", first), ("1.B", second), ("2.B", second)}
    rows = api.get(path).json()
    assert len(rows) == 4
    assert {
        (classes[row["class_id"]], row["study_field_id"]) for row in rows
    } == expected
    for school_year, day, names in [
        (year, "2026-09-01", ["1.A", "1.B"]),
        (target["id"], "2027-09-01", ["2.A", "2.B"]),
    ]:
        context = api.get(
            f"/api/v1/school/students/{pupil}/context",
            params={"school_year_id": school_year, "on_date": day},
        )
        assert context.status_code == 200, context.text
        assert context.json()["enrollment"] is None
        assert [row["class_name"] for row in context.json()["enrollments"]] == names
        assert len(context.json()["groups"]) == 2
    if engine.dialect.name == "postgresql":
        target_file = tmp_path / "studies.sqlite3"
        with Session(engine) as db:
            export_school(db, target_file)
        with closing(
            sqlite3.connect(target_file.as_uri() + "?mode=ro", uri=True)
        ) as copy:
            assert (
                set(
                    copy.execute(
                        """SELECT c.name, e.study_field_id FROM class_enrollments e
                JOIN classes c ON c.id=e.class_id WHERE e.student_id=?""",
                        (pupil,),
                    )
                )
                == expected
            )
