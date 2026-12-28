from uuid import uuid4

from tests.api.factories.timetable import setup_plan
from tests.api.support.http import post


def next_year(api):
    return post(
        api,
        "school/school-years",
        {
            "name": "2027/2028",
            "starts_on": "2027-09-01",
            "ends_on": "2028-07-01",
        },
    )


def request_for(data, target, **overrides):
    return {
        "source_school_year_id": data["year"]["id"],
        "target_school_year_id": target["id"],
        "classes": [{"source_class_id": data["cls"]["id"], "target_name": "2.A"}],
    } | overrides


def confirm(api, preview):
    command = {"command_id": str(uuid4()), "expected_revision": preview["revision"]}
    path = "/api/v1/school/year-rollovers/" + preview["id"] + "/confirm"
    response = api.post(path, json=command)
    assert response.status_code == 200, response.text
    assert api.post(path, json=command).json() == response.json()
    return response.json()


def test_merge_uses_one_stable_target_and_preserves_history(
    api, teacher, student, clients
):
    data = setup_plan(api, teacher, student)
    other = clients("student")
    source = post(
        api,
        "school/classes",
        {
            "school_year_id": data["year"]["id"],
            "name": "1.B",
        },
    )
    post(
        api,
        "school/class-enrollments",
        {
            "class_id": source["id"],
            "student_id": str(other.actor_id),
            "valid_from": "2026-09-01",
        },
    )
    group = post(
        api,
        "school/teaching-groups",
        {
            "school_year_id": data["year"]["id"],
            "name": "1.B",
            "membership_mode": "class_enrollment",
            "source_class_id": source["id"],
        },
    )
    target = next_year(api)
    target_id = str(uuid4())
    request = request_for(
        data,
        target,
        classes=[
            {
                "source_class_id": identity,
                "target_name": "2.A",
                "target_class_id": target_id,
            }
            for identity in (data["cls"]["id"], source["id"])
        ],
    )
    blocked = post(api, "school/year-rollovers/previews", request)
    assert blocked["can_confirm"] is False
    assert {issue["code"] for issue in blocked["blocking_issues"]} == {
        "rollover_group_targets_required"
    }
    request["group_destinations"] = [
        {"source_group_id": identity, "target_class_id": target_id}
        for identity in (data["group"]["id"], group["id"])
    ]
    preview = post(api, "school/year-rollovers/previews", request)
    assert preview["can_confirm"] is True, preview
    assert preview["group_count"] == 1
    assert len(api.get("/api/v1/school/classes").json()) == 2
    result = confirm(api, preview)
    assert result["class_ids"] == [target_id]
    assert result["student_count"] == 2
    assert len(result["group_ids"]) == 1
    enrollments = api.get("/api/v1/school/class-enrollments").json()
    assert len(enrollments) == 4
    assert {r["student_id"] for r in enrollments if r["class_id"] == target_id} == {
        str(student.actor_id),
        str(other.actor_id),
    }


def test_split_copies_teaching_to_all_explicit_targets(api, teacher, student, clients):
    data = setup_plan(api, teacher, student)
    other = clients("student")
    post(
        api,
        "school/class-enrollments",
        {
            "class_id": data["cls"]["id"],
            "student_id": str(other.actor_id),
            "valid_from": "2026-09-01",
        },
    )
    request = request_for(
        data,
        next_year(api),
        classes=[
            {
                "source_class_id": data["cls"]["id"],
                "target_name": name,
                "default_for_source": index == 0,
            }
            for index, name in enumerate(("2.A", "2.B"))
        ],
        student_destinations=[
            {"student_id": str(other.actor_id), "target_class_name": "2.B"}
        ],
    )
    blocked = post(api, "school/year-rollovers/previews", request)
    assert not blocked["can_confirm"]
    assert blocked["blocking_issues"][0]["context"]["target_class_names"] == [
        "2.A",
        "2.B",
    ]
    request["group_destinations"] = [
        {"source_group_id": data["group"]["id"], "target_class_name": name}
        for name in ("2.A", "2.B")
    ]
    preview = post(api, "school/year-rollovers/previews", request)
    assert preview["can_confirm"], preview
    result = confirm(api, preview)
    assert len(result["group_ids"]) == 2
    assignments = api.get("/api/v1/timetable/teaching-assignments").json()
    new = [r for r in assignments if r["group_id"] in result["group_ids"]]
    assert len(new) == 2
    weeks = api.get("/api/v1/timetable/teaching-assignment-weeks").json()
    assert (
        len([r for r in weeks if r["teaching_assignment_id"] in {a["id"] for a in new}])
        == 4
    )


def test_individual_repeater_from_graduating_class_is_enrolled(
    api, teacher, student, clients
):
    data = setup_plan(api, teacher, student)
    repeater = clients("student")
    graduate = clients("student")
    final_class = post(
        api,
        "school/classes",
        {
            "school_year_id": data["year"]["id"],
            "name": "4.A",
        },
    )
    for child in (repeater, graduate):
        post(
            api,
            "school/class-enrollments",
            {
                "class_id": final_class["id"],
                "student_id": str(child.actor_id),
                "valid_from": "2026-09-01",
            },
        )
    target = next_year(api)
    target_id = str(uuid4())
    request = request_for(
        data,
        target,
        classes=[
            {
                "source_class_id": data["cls"]["id"],
                "target_name": "2.A",
                "target_class_id": target_id,
            }
        ],
        graduate_class_ids=[final_class["id"]],
        student_destinations=[
            {
                "student_id": str(repeater.actor_id),
                "target_class_id": target_id,
            }
        ],
        copy_groups=False,
        copy_teaching_assignments=False,
    )
    preview = post(api, "school/year-rollovers/previews", request)
    assert preview["can_confirm"], preview
    result = confirm(api, preview)
    assert result["student_count"] == 2
    assert result["graduated_student_ids"] == [str(graduate.actor_id)]
    rows = api.get("/api/v1/school/class-enrollments").json()
    assert len([r for r in rows if r["student_id"] == str(repeater.actor_id)]) == 2
    assert any(
        r["student_id"] == str(repeater.actor_id) and r["class_id"] == target_id
        for r in rows
    )


def test_merge_reuses_identical_teaching_and_rejects_different_workload(
    api, teacher, student, clients
):
    data = setup_plan(api, teacher, student)
    second_class = post(
        api, "school/classes", {"school_year_id": data["year"]["id"], "name": "1.B"}
    )
    second_group = post(
        api,
        "school/teaching-groups",
        {
            "school_year_id": data["year"]["id"],
            "name": "1.B",
            "membership_mode": "class_enrollment",
            "source_class_id": second_class["id"],
        },
    )
    second_assignment = post(
        api,
        "timetable/teaching-assignments",
        {
            "teaching_plan_id": data["plan"]["id"],
            "group_id": second_group["id"],
            "subject_id": data["subject"]["id"],
            "teacher_id": str(teacher.actor_id),
        },
    )
    for week in data["weeks"]:
        post(
            api,
            "timetable/teaching-assignment-weeks",
            {
                "teaching_assignment_id": second_assignment["id"],
                "cycle_week_id": week["id"],
                "periods": 2,
            },
        )
    request = request_for(
        data,
        next_year(api),
        classes=[
            {"source_class_id": identity, "target_name": "2.A"}
            for identity in (data["cls"]["id"], second_class["id"])
        ],
        group_destinations=[
            {"source_group_id": identity, "target_class_name": "2.A"}
            for identity in (data["group"]["id"], second_group["id"])
        ],
    )
    preview = post(api, "school/year-rollovers/previews", request)
    assert not preview["can_confirm"]
    assert (
        preview["blocking_issues"][0]["code"] == "rollover_assignment_workload_conflict"
    )
    assert len(api.get("/api/v1/school/classes").json()) == 2
    for week in data["weeks"]:
        response = api.patch(
            "/api/v1/timetable/teaching-assignment-weeks/"
            + second_assignment["id"]
            + "/"
            + week["id"],
            json={"periods": 1},
        )
        assert response.status_code == 200, response.text
    preview = post(api, "school/year-rollovers/previews", request)
    assert preview["can_confirm"], preview
    result = confirm(api, preview)
    new = [
        a
        for a in api.get("/api/v1/timetable/teaching-assignments").json()
        if a["group_id"] in result["group_ids"]
    ]
    assert len(new) == 1


def test_rollover_rejects_stale_preview_and_conflicting_target_specs(
    api, teacher, student
):
    data = setup_plan(api, teacher, student)
    target = next_year(api)
    request = request_for(
        data, target, copy_groups=False, copy_teaching_assignments=False
    )
    preview = post(api, "school/year-rollovers/previews", request)
    post(api, "school/classes", {"school_year_id": target["id"], "name": "Changed"})
    response = api.post(
        "/api/v1/school/year-rollovers/" + preview["id"] + "/confirm",
        json={
            "command_id": str(uuid4()),
            "expected_revision": preview["revision"],
        },
    )
    assert response.status_code == 409, response.text
    assert response.json()["error"]["reason"] == "stale_rollover_preview"
    conflict = request | {
        "classes": request["classes"]
        + [
            request["classes"][0]
            | {
                "class_teacher_id": str(teacher.actor_id),
            }
        ]
    }
    response = api.post("/api/v1/school/year-rollovers/previews", json=conflict)
    assert response.status_code == 422, response.text
    assert response.json()["error"]["reason"] == "rollover_target_conflict"


def test_rollover_keeps_current_publication_and_next_year_private(
    api, teacher, student
):
    from tests.api.factories.timetable import publish

    data = setup_plan(api, teacher, student)
    publish(api, data)
    schedule = "/api/v1/timetable/schedule"
    dates = dict(date_from="2026-09-01", date_to="2026-09-02")
    before = student.get(schedule, params=dates).json()
    assert len(before) == 1
    target = next_year(api)
    request = request_for(
        data, target, copy_groups=True, copy_teaching_assignments=True
    )
    plan = post(api, "school/year-rollovers/previews", request)
    assert plan["can_confirm"], plan["blocking_issues"]
    result = confirm(api, plan)
    assert result["student_count"] == 1
    enrollments = api.get("/api/v1/school/class-enrollments").json()
    assert {
        (row["class_id"], row["valid_from"], row["valid_to"]) for row in enrollments
    } == {
        (data["cls"]["id"], "2026-09-01", "2027-07-01"),
        (result["class_ids"][0], "2027-09-01", "2028-07-01"),
    }
    assert student.get(schedule, params=dates).json() == before
    future = student.get(
        schedule, params=dict(date_from="2027-09-07", date_to="2027-09-08")
    )
    assert future.status_code == 200 and future.json() == []
    versions = api.get("/api/v1/timetable/timetable-versions").json()
    assert [row["id"] for row in versions if row["status"] == "published"] == [
        data["version"]["id"]
    ]


def test_rollover_uses_final_class_and_keeps_later_correction_in_target_year(
    api, teacher, student, clients
):
    data = setup_plan(api, teacher, student)
    target = next_year(api)
    roster = "/api/v1/school/class-enrollments"
    source_id = data["year"]["id"]
    student_id = str(student.actor_id)
    new_class = post(api, "school/classes", dict(school_year_id=source_id, name="1.B"))
    duplicate = api.post(
        roster,
        json=dict(
            student_id=student_id,
            class_id=new_class["id"],
            valid_from="2027-01-01",
        ),
    )
    assert duplicate.status_code == 409, duplicate.text

    def transfer(year, effective, destination):
        selection = dict(
            school_year_id=year,
            effective_on=effective,
            transfers=[dict(student_id=student_id, target_class_id=destination)],
        )
        preview = api.post(roster + "/bulk-preview", json=selection).json()
        assert preview["confirmation_available"], preview
        result = api.post(
            roster + "/bulk-confirm",
            json=selection
            | dict(
                command_id=str(uuid4()), expected_revision=preview["preview_revision"]
            ),
        )
        assert result.status_code == 200, result.text

    transfer(source_id, "2027-01-01", new_class["id"])
    request = request_for(
        data, target, copy_groups=False, copy_teaching_assignments=False
    )
    request["classes"].append(dict(source_class_id=new_class["id"], target_name="2.B"))
    preview = post(api, "school/year-rollovers/previews", request)
    assert preview["can_confirm"] and preview["total_students"] == 1
    assert preview["students"][0]["target_class_name"] == "2.B"
    confirm(api, preview)
    classes = {
        row["name"]: row["id"] for row in api.get("/api/v1/school/classes").json()
    }
    freshman = clients("student")
    first = post(api, "school/classes", dict(school_year_id=target["id"], name="1.C"))
    post(
        api,
        "school/class-enrollments",
        dict(
            class_id=first["id"],
            student_id=str(freshman.actor_id),
            valid_from="2027-09-01",
        ),
    )
    transfer(target["id"], "2027-10-01", classes["2.A"])
    rows = api.get(roster).json()
    assert [
        row["class_id"] for row in rows if row["student_id"] == str(freshman.actor_id)
    ] == [first["id"]]
    assert sorted(
        (row["valid_from"], row["valid_to"], row["class_id"])
        for row in rows
        if row["student_id"] == student_id
    ) == [
        ("2026-09-01", "2027-01-01", data["cls"]["id"]),
        ("2027-01-01", "2027-07-01", new_class["id"]),
        ("2027-09-01", "2027-10-01", classes["2.B"]),
        ("2027-10-01", "2028-07-01", classes["2.A"]),
    ]


def test_rollover_preserves_complete_parallel_block_and_memberships(
    api, teacher, student, clients
):
    from tests.api.factories.timetable import BASE, parallel_plan, publish

    data = parallel_plan(api, teacher, student, clients)
    publish(api, data)
    schedule = BASE + "/schedule?date_from=2026-09-01&date_to=2026-09-02"
    before = api.get(schedule).json()
    assert len(before) == 6
    target = next_year(api)
    classes = api.get("/api/v1/school/classes").json()
    request = request_for(
        data,
        target,
        classes=[
            dict(source_class_id=row["id"], target_name=row["name"].replace("1.", "2."))
            for row in classes
        ],
    )
    ids = {row["id"] for row in data["assignments"]}
    url = "/api/v1/school/year-rollovers/previews"
    incomplete = api.post(
        url, json=request | dict(teaching_assignment_ids=sorted(ids)[:2])
    )
    assert incomplete.status_code == 409, incomplete.text
    assert incomplete.json()["error"]["reason"] == "rollover_block_incomplete"
    assert len(api.get(BASE + "/teaching-plans").json()) == 1
    preview = post(api, "school/year-rollovers/previews", request)
    assert preview["can_confirm"], preview["blocking_issues"]
    assert set(preview["copied_assignment_ids"]) == ids
    assert confirm(api, preview)["student_count"] == 6
    plans = api.get(BASE + "/teaching-plans").json()
    (copied,) = [plan for plan in plans if plan["school_year_id"] == target["id"]]
    groups = {
        row["id"]: row["name"]
        for row in api.get("/api/v1/school/teaching-groups").json()
    }
    pupils = api.get("/api/v1/school/teaching-group-memberships").json()
    assignments = api.get(BASE + "/teaching-assignments").json()
    workloads = api.get(BASE + "/teaching-assignment-weeks").json()
    weeks = api.get(BASE + "/teaching-cycle-weeks").json()
    blocks = api.get(BASE + "/teaching-blocks").json()
    members = api.get(BASE + "/teaching-block-members").json()

    def plan_details(plan_id):
        cycle = {w["id"]: w["code"] for w in weeks if w["teaching_plan_id"] == plan_id}
        (block,) = [b for b in blocks if b["cycle_week_id"] in cycle]
        linked = {
            m["teaching_assignment_id"] for m in members if m["block_id"] == block["id"]
        }
        rows = [a for a in assignments if a["teaching_plan_id"] == plan_id]
        assert len(rows) == 3 and linked == {a["id"] for a in rows}
        details = {}
        for row in rows:
            group = row["group_id"]
            students = {p["student_id"] for p in pupils if p["group_id"] == group}
            assert len(students) == 2
            periods = {
                cycle[w["cycle_week_id"]]: w["periods"]
                for w in workloads
                if w["teaching_assignment_id"] == row["id"]
            }
            assert len(periods) == 2
            details[groups[group]] = (
                students,
                row["teacher_id"],
                row["subject_id"],
                periods,
            )
        return block["name"], cycle[block["cycle_week_id"]], details

    assert plan_details(data["plan"]["id"]) == plan_details(copied["id"])
    assert api.get(schedule).json() == before
    assert (
        api.get(BASE + "/schedule?date_from=2027-09-07&date_to=2027-09-08").json() == []
    )
