"""Planning rules through HTTP, including atomic rollback and temporal rosters."""

from uuid import UUID, uuid4

import pytest
from bod_core.audit.models import AuditEvent
from server.compat.domain.planning_migration import migrate_planning
from server.compat.migrations import migrate
from sqlalchemy import inspect, text
from sqlmodel import Session, select

from tests.api.factories.timetable import (
    diagnostics,
    parallel_plan,
    publish,
    setup_plan,
)
from tests.api.support.http import post

BASE = "/api/v1/timetable"


def preference(api, data, code, parameters=None, weight=2):
    return post(
        api,
        "timetable/timetable-preferences",
        {
            "timetable_version_id": data["version"]["id"],
            "code": code,
            "weight": weight,
            "parameters": parameters,
        },
    )


def slot(api, data, position, start, end):
    return post(
        api,
        "timetable/time-slots",
        {
            "time_grid_id": data["grid"]["id"],
            "position": position,
            "start_time": start,
            "end_time": end,
        },
    )


def place(api, data, day, time_slot, week=0, **extra):
    return post(
        api,
        "timetable/timetable-entries",
        {
            "timetable_version_id": data["version"]["id"],
            "teaching_assignment_id": data["assignment"]["id"],
            "cycle_week_id": data["weeks"][week]["id"],
            "day_of_week": day,
            "time_slot_id": time_slot["id"],
            **extra,
        },
    )


def patch(api, path, values):
    response = api.patch("/api/v1/" + path, json=values)
    assert response.status_code == 200, response.text
    return response.json()


def test_soft_preferences_are_weighted_read_only_and_respect_zero_weight(
    api, teacher, student, engine
):
    data = setup_plan(api, teacher, student)
    patch(
        api,
        "timetable/timetable-versions/" + data["version"]["id"],
        {"valid_to": "2026-09-10"},
    )
    slot(api, data, 2, "08:55", "09:40")
    slot(api, data, 3, "10:00", "10:45")
    late = slot(api, data, 4, "15:00", "15:45")
    place(api, data, 2, late)
    place(api, data, 3, data["slot"])
    patch(
        api,
        f"timetable/teaching-assignment-weeks/{data['assignment']['id']}/{data['weeks'][0]['id']}",
        {"periods": 3},
    )
    gap_preference = preference(api, data, "minimize_gaps", {"scope": "teacher"}, 3)
    preference(
        api, data, "avoid_late_ends", {"scope": "student", "latest_end": "14:00"}
    )
    preference(api, data, "spread_subjects", {"max_periods_per_day": 1})
    preference(
        api,
        data,
        "teacher_time",
        {
            "teacher_id": str(teacher.actor_id),
            "earliest_start": "09:00",
            "latest_end": "14:00",
            "preferred_days": [4],
        },
    )
    ignored = preference(api, data, "minimize_transfers", weight=0)
    with Session(engine) as db:
        before = list(db.exec(select(AuditEvent)).all())
    result = diagnostics(api, data)
    assert result["publication"]["can_publish"]
    codes = {i["code"] for i in result["issues"]}
    assert {"gaps", "late_end", "subject_distribution", "teacher_preference"} <= codes
    gap = next(
        i
        for i in result["issues"]
        if i["code"] == "gaps" and i["preference_id"] == gap_preference["id"]
    )
    assert gap["penalty"] == 2 * 3 * gap["occurrences"]
    assert gap["teacher_id"] == str(teacher.actor_id)
    assert all(i["preference_id"] != ignored["id"] for i in result["issues"])
    assert result["soft_penalty"] == sum(i["penalty"] for i in result["issues"])
    assert all(i["recommendation"] for i in result["issues"] if i["penalty"])
    with Session(engine) as db:
        assert len(db.exec(select(AuditEvent)).all()) == len(before)
    publish(api, data)  # Soft preferences never block deliberate planning choices.


def test_filling_a_gap_can_improve_an_incomplete_plan(api, teacher, student):
    data = setup_plan(api, teacher, student)
    patch(
        api,
        "timetable/timetable-versions/" + data["version"]["id"],
        {"valid_to": "2026-09-10"},
    )
    middle = slot(api, data, 2, "08:55", "09:40")
    late = slot(api, data, 3, "10:00", "10:45")
    patch(
        api,
        f"timetable/teaching-assignment-weeks/{data['assignment']['id']}/{data['weeks'][0]['id']}",
        {"periods": 4},
    )
    preference(api, data, "minimize_gaps", {"scope": "teacher"}, 3)
    place(api, data, 2, late)
    before = diagnostics(api, data)
    assert any(issue["code"] == "gaps" for issue in before["issues"])

    place(api, data, 2, middle)
    after = diagnostics(api, data)
    assert not any(issue["code"] == "gaps" for issue in after["issues"])
    assert any(issue["code"] == "workload_mismatch" for issue in after["issues"])
    assert after["soft_penalty"] < before["soft_penalty"]


def test_normal_break_is_not_a_gap_and_cancelled_lessons_are_not_scored(
    api, teacher, student
):
    data = setup_plan(api, teacher, student)
    second = slot(api, data, 2, "08:55", "09:40")
    place(api, data, 2, second)
    patch(
        api,
        f"timetable/teaching-assignment-weeks/{data['assignment']['id']}/{data['weeks'][0]['id']}",
        {"periods": 2},
    )
    preference(api, data, "minimize_gaps")
    preference(api, data, "avoid_late_ends", {"latest_end": "08:00"})
    assert not any(i["code"] == "gaps" for i in diagnostics(api, data)["issues"])
    publish(api, data)
    occurrence = post(
        api,
        "timetable/lesson-occurrences",
        {
            "timetable_entry_id": data["entries"][0]["id"],
            "scheduled_date": "2026-09-01",
        },
    )
    post(
        api,
        "timetable/lesson-changes",
        {"lesson_occurrence_id": occurrence["id"], "change_type": "cancelled"},
    )
    assert not any(i["code"] == "gaps" for i in diagnostics(api, data)["issues"])


@pytest.mark.parametrize(
    "code,parameters",
    [
        ("minimize_gaps", {"max_gaps": -1}),
        ("minimize_gaps", {"max_gaps": True}),
        ("minimize_gaps", {"scope": "class"}),
        ("avoid_late_ends", {"latest_end": "15:00+02:00"}),
        ("spread_subjects", {"min_day_distance": 0}),
        ("teacher_time", {"teacher_id": "invalid"}),
        ("teacher_time", {"teacher_id": str(uuid4()), "preferred_days": [8]}),
        ("prefer_near_office", {}),
        ("minimize_transfers", {"unknown": True}),
        ("unknown", {}),
    ],
)
def test_preference_parameters_are_validated_without_writes(
    api, teacher, student, code, parameters
):
    data = setup_plan(api, teacher, student)
    before = api.get(BASE + "/timetable-preferences").json()
    response = api.post(
        BASE + "/timetable-preferences",
        json={
            "timetable_version_id": data["version"]["id"],
            "code": code,
            "weight": 1,
            "parameters": parameters,
        },
    )
    assert response.status_code == 422, response.text
    assert api.get(BASE + "/timetable-preferences").json() == before


def test_office_home_room_and_transfers_use_physical_layout(api, teacher, student):
    data = setup_plan(api, teacher, student)
    building = post(api, "rooms/buildings", {"code": "A", "name": "A"})
    floor = post(
        api, "rooms/building-floors", {"building_id": building["id"], "number": 0}
    )
    post(api, "rooms/room-types", {"code": "ROOM", "name": "Učebna"})
    rooms = [
        post(
            api,
            "rooms",
            {
                "code": code,
                "capacity": 10,
                "room_type_code": "ROOM",
                "floor_id": floor["id"],
                "x": x,
                "y": 0,
                "width": 20,
                "height": 20,
            },
        )
        for code, x in [("OFFICE", 0), ("NEAR", 30), ("FAR", 600)]
    ]
    office, near, far = rooms
    entry = data["entries"][0]
    patch(
        api,
        "timetable/timetable-entries/" + entry["id"],
        {"expected_state": entry, "room_id": far["id"]},
    )
    second = slot(api, data, 2, "08:55", "09:40")
    place(api, data, 2, second, room_id=near["id"])
    post(
        api,
        "rooms/group-home-rooms",
        {"group_id": data["group"]["id"], "room_id": near["id"]},
    )
    preference(api, data, "prefer_home_room")
    preference(api, data, "minimize_transfers", {"scope": "teacher"})
    preference(
        api,
        data,
        "prefer_near_office",
        {
            "teacher_id": str(teacher.actor_id),
            "office_room_id": office["id"],
            "max_distance": 100,
        },
    )
    result = diagnostics(api, data)
    issues = [i for i in result["issues"] if i["code"] == "office_distance"]
    assert len(issues) == 1 and issues[0]["room_id"] == far["id"]
    assert {"home_room", "room_transfer"} <= {i["code"] for i in result["issues"]}
    patch(api, "rooms/" + far["id"], {"x": 60})
    assert not any(
        i["code"] == "office_distance" for i in diagnostics(api, data)["issues"]
    )
    patch(
        api,
        "rooms/" + office["id"],
        {"floor_id": None, "x": None, "y": None, "width": None, "height": None},
    )
    assert all(
        i["penalty"] == 0
        for i in diagnostics(api, data)["issues"]
        if i["code"] == "office_distance"
    )


def test_vocational_length_blocks_publication_and_priorities_use_explicit_grade(
    api, teacher, student, clients
):
    data = setup_plan(api, teacher, student)
    patch(api, "school/classes/" + data["cls"]["id"], {"grade_level": 4})
    patch(api, "school/subjects/" + data["subject"]["id"], {"is_vocational": True})
    patch(
        api,
        "timetable/teaching-assignments/" + data["assignment"]["id"],
        {"consecutive_periods": 2, "preferred_start_position": 3},
    )
    result = diagnostics(api, data)
    assert not result["publication"]["can_publish"]
    assert {"consecutive_periods", "preferred_start"} <= {
        i["code"] for i in result["issues"]
    }
    second = slot(api, data, 2, "08:55", "09:40")
    for i, week in enumerate(data["weeks"]):
        place(api, data, 2, second, week=i)
        patch(
            api,
            f"timetable/teaching-assignment-weeks/{data['assignment']['id']}/{week['id']}",
            {"periods": 2},
        )
    assert diagnostics(api, data)["publication"]["can_publish"]
    other = post(
        api,
        "school/classes",
        {"school_year_id": data["year"]["id"], "name": "9.Z", "grade_level": 1},
    )
    group = post(
        api,
        "school/teaching-groups",
        {
            "school_year_id": data["year"]["id"],
            "name": "Other",
            "membership_mode": "class_enrollment",
            "source_class_id": other["id"],
        },
    )
    post(
        api,
        "timetable/teaching-assignments",
        {
            "teaching_plan_id": data["plan"]["id"],
            "group_id": group["id"],
            "subject_id": data["subject"]["id"],
            "teacher_id": str(teacher.actor_id),
        },
    )
    response = api.get(
        f"{BASE}/timetable-versions/{data['version']['id']}/planning-priorities"
    )
    assert response.status_code == 200, response.text
    rows = response.json()
    assert [r["grade_level"] for r in rows] == [4, 1]
    assert rows[0]["is_vocational"] and rows[0]["consecutive_periods"] == 2
    assert rows[0]["rank"] == 1 and rows[0]["reasons"]
    reader = clients("reader", {"timetable.read"})
    assert (
        reader.get(
            f"{BASE}/timetable-versions/{data['version']['id']}/planning-priorities"
        ).status_code
        == 403
    )


def manual_division(api, data):
    division = post(
        api,
        "school/group-divisions",
        {
            "class_id": data["cls"]["id"],
            "name": "Ruční",
            "method": "manual",
            "effective_from": "2026-09-01",
        },
    )
    groups = [
        post(
            api,
            "school/teaching-groups",
            {
                "school_year_id": data["year"]["id"],
                "name": f"D{i}",
                "membership_mode": "explicit",
                "division_id": division["id"],
                "position": i,
            },
        )
        for i in (1, 2)
    ]
    return division, groups


def test_manual_division_checks_future_arrivals_before_publication(
    api, teacher, student, clients
):
    data = setup_plan(api, teacher, student)
    division, groups = manual_division(api, data)
    post(
        api,
        "school/teaching-group-memberships",
        {
            "group_id": groups[0]["id"],
            "student_id": str(student.actor_id),
            "valid_from": "2026-09-01",
        },
    )
    patch(
        api,
        "timetable/teaching-assignments/" + data["assignment"]["id"],
        {"group_id": groups[0]["id"]},
    )
    newcomer = clients("student")
    post(
        api,
        "school/class-enrollments",
        {
            "student_id": str(newcomer.actor_id),
            "class_id": data["cls"]["id"],
            "valid_from": "2027-01-01",
        },
    )
    path = f"/api/v1/school/group-divisions/{division['id']}/completeness"
    result = api.get(path).json()
    assert not result["complete"]
    assert result["issues"] == [
        {
            "valid_from": "2027-01-01",
            "valid_to": "2027-07-01",
            "missing_student_ids": [str(newcomer.actor_id)],
            "extra_student_ids": [],
            "duplicate_student_ids": [],
            "group_count": 2,
        }
    ]
    assert not diagnostics(api, data)["publication"]["can_publish"]
    assert any(
        i["code"] == "division_incomplete" for i in diagnostics(api, data)["issues"]
    )
    assert (
        api.post(
            f"{BASE}/timetable-versions/{data['version']['id']}/publish"
        ).status_code
        == 422
    )
    post(
        api,
        "school/teaching-group-memberships",
        {
            "group_id": groups[1]["id"],
            "student_id": str(newcomer.actor_id),
            "valid_from": "2027-01-01",
        },
    )
    assert api.get(path).json()["complete"]
    publish(api, data)
    assert student.get(path).status_code == 403


def test_candidates_filter_before_pagination_with_accents_dates_and_division_source(
    api, teacher, student, clients
):
    data = setup_plan(api, teacher, student)
    division, groups = manual_division(api, data)
    post(
        api,
        "school/teaching-group-memberships",
        {
            "group_id": groups[0]["id"],
            "student_id": str(student.actor_id),
            "valid_from": "2026-09-01",
        },
    )
    field = post(api, "school/study-fields", {"code": "IT", "name": "IT"})
    specialization = post(
        api,
        "school/specializations",
        {"code": "WEB", "name": "Web", "study_field_id": field["id"]},
    )
    pupils = [clients("student") for _ in range(3)]
    for index, pupil in enumerate(pupils):
        patch(
            api,
            "admin/users/" + str(pupil.actor_id),
            {"first_name": "Žaneta", "last_name": f"Novák{index}"},
        )
        post(
            api,
            "school/class-enrollments",
            {
                "student_id": str(pupil.actor_id),
                "class_id": data["cls"]["id"],
                "study_field_id": field["id"],
                "specialization_id": specialization["id"],
                "valid_from": "2027-01-01" if index == 2 else "2026-09-01",
            },
        )
    path = f"/api/v1/school/teaching-groups/{groups[0]['id']}/candidates"
    filters = {
        "on_date": "2026-10-01",
        "q": "zaneta novak",
        "class_id": data["cls"]["id"],
        "study_field_id": field["id"],
        "specialization_id": specialization["id"],
        "limit": 1,
        "offset": 1,
    }
    response = api.get(path, params=filters)
    assert response.status_code == 200, response.text
    assert [r["student_id"] for r in response.json()] == [str(pupils[1].actor_id)]
    assert api.get(
        path, params=filters | {"on_date": "2027-02-01", "offset": 2}
    ).json()[0]["student_id"] == str(pupils[2].actor_id)
    assert str(student.actor_id) not in [
        r["student_id"]
        for r in api.get(
            path, params={"on_date": "2026-10-01", "exclude_members": True}
        ).json()
    ]
    other = post(
        api, "school/classes", {"school_year_id": data["year"]["id"], "name": "B"}
    )
    assert api.get(path, params=filters | {"class_id": other["id"]}).json() == []
    assert api.get(path, params={"on_date": "2027-07-01"}).status_code == 422
    assert student.get(path, params={"on_date": "2026-10-01"}).status_code == 403


@pytest.mark.parametrize("kind", ["moved", "cancelled"])
def test_synchronized_substitutions_require_atomic_batch_and_roll_back(
    api, teacher, student, clients, engine, kind
):
    data = parallel_plan(api, teacher, student, clients)
    publish(api, data)
    occurrences = [
        post(
            api,
            "timetable/lesson-occurrences",
            {"timetable_entry_id": entry["id"], "scheduled_date": "2026-09-01"},
        )
        for entry in data["parallel_entries"]
        if entry["time_slot_id"] == data["slot"]["id"]
    ]
    changes = [
        {
            "lesson_occurrence_id": o["id"],
            "change_type": "cancelled" if kind == "cancelled" else "modified",
            **({"replacement_date": "2026-09-03"} if kind == "moved" else {}),
        }
        for o in occurrences
    ]
    with Session(engine) as db:
        before = len(db.exec(select(AuditEvent)).all())
    response = api.post(BASE + "/lesson-changes", json=changes[0])
    assert response.status_code == 409, response.text
    assert api.get(BASE + "/lesson-changes").json() == []
    with Session(engine) as db:
        assert len(db.exec(select(AuditEvent)).all()) == before
    response = api.post(BASE + "/lesson-changes/batch", json={"changes": changes[:2]})
    assert response.status_code == 409, response.text
    assert api.get(BASE + "/lesson-changes").json() == []
    response = api.post(BASE + "/lesson-changes/batch", json={"changes": changes})
    assert response.status_code == 200, response.text
    assert len(response.json()) == 3
    assert not any(
        i["code"] == "block_substitution" for i in diagnostics(api, data)["issues"]
    )
    first = response.json()[0]
    assert api.delete(BASE + "/lesson-changes/" + first["id"]).status_code == 409
    assert len(api.get(BASE + "/lesson-changes").json()) == 3


def test_batch_substitution_collision_rolls_back_every_change(
    api, teacher, student, clients
):
    data = parallel_plan(api, teacher, student, clients)
    publish(api, data)
    occurrences = [
        post(
            api,
            "timetable/lesson-occurrences",
            {"timetable_entry_id": entry["id"], "scheduled_date": "2026-09-01"},
        )
        for entry in data["parallel_entries"]
        if entry["time_slot_id"] == data["slot"]["id"]
    ]
    changes = [
        {
            "lesson_occurrence_id": o["id"],
            "change_type": "modified",
            "replacement_teacher_id": str(teacher.actor_id),
        }
        for o in occurrences
    ]
    response = api.post(BASE + "/lesson-changes/batch", json={"changes": changes})
    assert response.status_code == 409, response.text
    assert api.get(BASE + "/lesson-changes").json() == []
    assert (
        student.post(
            BASE + "/lesson-changes/batch", json={"changes": changes}
        ).status_code
        == 403
    )


@pytest.mark.postgres
def test_planning_migration_preserves_data_and_is_repeatable(
    engine, api, teacher, student
):
    data = setup_plan(api, teacher, student)
    with engine.begin() as connection:
        connection.execute(text("ALTER TABLE classes DROP COLUMN grade_level"))
        connection.execute(text("ALTER TABLE subjects DROP COLUMN is_vocational"))
        # Frozen-table triggers protect DML, not this isolated migration fixture.
        connection.execute(
            text("ALTER TABLE teaching_assignments DROP COLUMN consecutive_periods")
        )
        connection.execute(
            text(
                "ALTER TABLE teaching_assignments DROP COLUMN preferred_start_position"
            )
        )
        connection.execute(
            text(
                "DELETE FROM schema_migrations "
                "WHERE version = '20261203_11_timetable_planning'"
            )
        )
    migrate(engine)
    migrate(engine)
    with engine.begin() as connection:
        migrate_planning(connection)
        assert "grade_level" in {
            c["name"] for c in inspect(connection).get_columns("classes")
        }
        assert (
            connection.execute(
                text("SELECT grade_level FROM classes WHERE id = :id"),
                {"id": UUID(data["cls"]["id"])},
            ).scalar()
            is None
        )
        assert (
            connection.execute(text("SELECT is_vocational FROM subjects")).scalar()
            is False
        )
        assert (
            connection.execute(
                text("SELECT consecutive_periods FROM teaching_assignments")
            ).scalar()
            == 1
        )
    assert diagnostics(api, data)["publication"]["can_publish"]


def test_required_practical_length_is_protected_during_substitution(
    api, teacher, student
):
    data = setup_plan(api, teacher, student)
    second = slot(api, data, 2, "08:55", "09:40")
    added = place(api, data, 2, second)
    for i, week in enumerate(data["weeks"]):
        if i:
            place(api, data, 2, second, week=i)
        patch(
            api,
            f"timetable/teaching-assignment-weeks/{data['assignment']['id']}/{week['id']}",
            {"periods": 2},
        )
    patch(
        api,
        "timetable/teaching-assignments/" + data["assignment"]["id"],
        {"consecutive_periods": 2},
    )
    publish(api, data)
    occurrences = [
        post(
            api,
            "timetable/lesson-occurrences",
            {"timetable_entry_id": entry["id"], "scheduled_date": "2026-09-01"},
        )
        for entry in [data["entries"][0], added]
    ]
    changes = [
        {
            "lesson_occurrence_id": row["id"],
            "change_type": "modified",
            "replacement_date": "2026-09-03",
        }
        for row in occurrences
    ]
    response = api.post(BASE + "/lesson-changes", json=changes[0])
    assert response.status_code == 409, response.text
    assert api.get(BASE + "/lesson-changes").json() == []
    response = api.post(BASE + "/lesson-changes/batch", json={"changes": changes})
    assert response.status_code == 200, response.text
    assert not any(
        i["code"] == "consecutive_substitution"
        for i in diagnostics(api, data)["issues"]
    )
    # Batch upserts replace previous changes and restore the whole practical.
    response = api.post(
        BASE + "/lesson-changes/batch",
        json={"changes": [c | {"replacement_date": "2026-09-01"} for c in changes]},
    )
    assert response.status_code == 200, response.text
    assert len(api.get(BASE + "/lesson-changes").json()) == 2


def test_preference_patch_revalidates_merged_state_and_clone_preserves_metadata(
    api, teacher, student
):
    data = setup_plan(api, teacher, student)
    pref = preference(
        api,
        data,
        "teacher_time",
        {"teacher_id": str(teacher.actor_id), "latest_end": "14:00"},
    )
    path = BASE + "/timetable-preferences/" + pref["id"]
    response = api.patch(
        path, json={"parameters": {"teacher_id": str(student.actor_id)}}
    )
    assert response.status_code == 422, response.text
    assert api.get(path).json() == pref
    response = api.patch(
        path,
        json={
            "parameters": {"teacher_id": str(teacher.actor_id), "latest_end": "13:00"}
        },
    )
    assert response.status_code == 200, response.text
    patch(
        api,
        "timetable/teaching-assignments/" + data["assignment"]["id"],
        {"preferred_start_position": 3},
    )
    original = api.get(BASE + "/timetable-preferences").json()
    response = api.post(
        f"{BASE}/timetable-versions/{data['version']['id']}/clone",
        json={"name": "Kopie", "plan_name": "Kopie plánu"},
    )
    assert response.status_code == 201, response.text
    version = response.json()
    copied = [
        p
        for p in api.get(BASE + "/timetable-preferences").json()
        if p["timetable_version_id"] == version["id"]
    ]

    def content(rows):
        return sorted(
            [(row["code"], row["weight"], row["parameters"]) for row in rows],
            key=lambda row: row[0],
        )

    assert content(copied) == content(original)
    assert (
        next(row for row in copied if row["code"] == "teacher_time")["parameters"][
            "latest_end"
        ]
        == "13:00:00"
    )
    assignments = api.get(
        BASE + "/teaching-assignments",
        params={"teaching_plan_id": version["teaching_plan_id"]},
    ).json()
    assert assignments[0]["preferred_start_position"] == 3
