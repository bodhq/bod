"""Run explicitly with pytest -s and a disposable TEST_POSTGRES_URL."""

import json
from collections import Counter
from datetime import date, time
from time import perf_counter
from uuid import NAMESPACE_URL, UUID, uuid4, uuid5

import pytest
from bod_core.people.models import Person
from bod_rooms.models import Rooms, RoomTypes
from bod_school.models import (
    ClassEnrollments,
    Classes,
    SchoolPersonRole,
    SchoolYears,
    Subjects,
    TeachingGroupMemberships,
    TeachingGroups,
)
from bod_timetable.cycles import mondays
from bod_timetable.generation.service import _claim, _execute
from bod_timetable.models import (
    TeachingAssignments,
    TeachingAssignmentWeeks,
    TeachingCycleSteps,
    TeachingCycleWeeks,
    TeachingPlanCalendarWeeks,
    TeachingPlans,
    TimeGrids,
    TimeSlots,
    TimetableEntries,
    TimetablePreferences,
    TimetableVersions,
)
from sqlmodel import Session

from tests.api.factories.timetable import BASE


def uid(key):
    return uuid5(NAMESPACE_URL, f"bod:benchmark:v1:{key}")


def weekly_plan(i, count, expanded):
    """Yield subject, group, teacher, room and (day, slot) pairs."""
    if not expanded:
        for j in range(4):
            yield j, i, (i + j) % count, i, [(day, 2 * j) for day in range(1, 5)]
        return
    # In each trio, two classes have 20 common + 12 split periods,
    # the third has 22 common + 11 split periods. All require 44 teacher hours.
    longer = i % 3 == 2
    for j, slot in enumerate((3, 4, 6, 7)):
        teacher = (i + j) % count + (j % 2) * count
        yield j, i, teacher, i, [(day, slot) for day in range(1, 6)]
    if longer:
        yield 4, i, i, i, [(3, 2), (4, 2)]
    for half in range(2):
        group = count + i * 2 + half
        room = i + count * half
        for slot in (0, 1, 2):
            days = range(1, 6) if slot < 2 else range(1, 2 if longer else 3)
            teacher = (i + slot) % count + half * count
            yield (
                5 + slot + half * 3,
                group,
                teacher,
                room,
                [(day, slot) for day in days],
            )


def school(engine, actor, count, *, expanded=False):
    """Same teacher rotation, timetable and room identifiers on every run."""
    pupils = 24 if expanded else 1
    staff = 2 * count if expanded else count
    with Session(engine) as db:

        def save(rows):
            db.add_all(rows)
            db.flush()

        start, end = date(2026, 9, 1), date(2027, 7, 1)
        year = SchoolYears(id=uid("year"), name="2026/27", starts_on=start, ends_on=end)
        grid = TimeGrids(id=uid("grid"), name="Grid")
        save([year, grid, RoomTypes(code="STD", name="Standard")])
        plan = TeachingPlans(
            id=uid("plan"),
            school_year_id=year.id,
            name="Plan",
            cycle_anchor_monday=mondays(start, end)[0],
            created_by=actor,
        )
        save([plan])
        week = TeachingCycleWeeks(
            id=uid("week"), teaching_plan_id=plan.id, position=1, code="A"
        )
        version = TimetableVersions(
            id=uid("version"),
            teaching_plan_id=plan.id,
            time_grid_id=grid.id,
            name="Draft",
            valid_from=start,
            created_by=actor,
        )
        save([week, version])
        save(
            [
                TimetablePreferences(
                    id=uid(code),
                    timetable_version_id=version.id,
                    code=code,
                    weight=weight,
                    parameters=params,
                )
                for code, weight, params in [
                    ("minimize_gaps", 3, {"scope": "both", "max_gaps": 0}),
                    ("avoid_late_ends", 2, {"scope": "both", "latest_end": "13:00"}),
                    ("minimize_transfers", 1, {"scope": "both"}),
                ]
            ]
        )
        save(
            [
                TeachingCycleSteps(
                    id=uid("step"),
                    teaching_plan_id=plan.id,
                    cycle_week_id=week.id,
                    position=1,
                    duration_weeks=1,
                )
            ]
        )
        save(
            [
                TeachingPlanCalendarWeeks(
                    teaching_plan_id=plan.id, cycle_week_id=week.id, week_starts_on=m
                )
                for m in mondays(start, end)
            ]
        )
        save(
            [
                TimeSlots(
                    id=uid(f"slot{i}"),
                    time_grid_id=grid.id,
                    position=i + 1,
                    start_time=time(8 + i),
                    end_time=time(8 + i, 45),
                )
                for i in range(8 if expanded else 7)
            ]
        )
        roles = [
            (uid(f"{role}{i}"), role)
            for role, size in (("teacher", staff), ("student", pupils * count))
            for i in range(size)
        ]
        save(
            [
                Person(
                    id=identity,
                    record_code=f"P-{identity.hex}",
                    first_name=role,
                    last_name="Test",
                )
                for identity, role in roles
            ]
        )
        save(
            [
                SchoolPersonRole(person_id=identity, role=role)
                for identity, role in roles
            ]
        )
        save(
            [
                Classes(id=uid(f"class{i}"), school_year_id=year.id, name=f"C{i}")
                for i in range(count)
            ]
        )
        save(
            [
                ClassEnrollments(
                    id=uid(f"enrollment{i}"),
                    class_id=uid(f"class{i // pupils}"),
                    student_id=uid(f"student{i}"),
                    valid_from=start,
                    valid_to=end,
                )
                for i in range(count * pupils)
            ]
        )
        save(
            [
                TeachingGroups(
                    id=uid(f"group{i}"),
                    school_year_id=year.id,
                    name=f"G{i}",
                    membership_mode="class_enrollment",
                    source_class_id=uid(f"class{i}"),
                )
                for i in range(count)
            ]
        )
        if expanded:
            save(
                [
                    TeachingGroups(
                        id=uid(f"group{j}"),
                        school_year_id=year.id,
                        name=f"G{j}",
                        membership_mode="explicit",
                    )
                    for j in range(count, count * 3)
                ]
            )
            save(
                [
                    TeachingGroupMemberships(
                        id=uid(f"member{i}"),
                        group_id=uid(f"group{count + i // 12}"),
                        student_id=uid(f"student{i}"),
                        valid_from=start,
                        valid_to=end,
                        origin="manual",
                    )
                    for i in range(count * pupils)
                ]
            )
        save(
            [
                Rooms(
                    id=uid(f"room{i}"), code=f"R{i}", capacity=30, room_type_code="STD"
                )
                for i in range(staff)
            ]
        )
        save(
            [
                Subjects(id=uid(f"subject{j}"), code=f"S{j}", name=f"Subject {j}")
                for j in range(11 if expanded else 4)
            ]
        )
        assignments, loads, entries = [], [], []
        for i in range(count):
            for j, group, teacher, room, terms in weekly_plan(i, count, expanded):
                assignment = uid(f"a{i}-{j}")
                assignments.append(
                    TeachingAssignments(
                        id=assignment,
                        teaching_plan_id=plan.id,
                        group_id=uid(f"group{group}"),
                        subject_id=uid(f"subject{j}"),
                        teacher_id=uid(f"teacher{teacher}"),
                    )
                )
                loads.append(
                    TeachingAssignmentWeeks(
                        teaching_assignment_id=assignment,
                        cycle_week_id=week.id,
                        periods=len(terms),
                    )
                )
                for day, slot in terms:
                    entries.append(
                        TimetableEntries(
                            id=uid(f"e{i}-{j}-{day}"),
                            timetable_version_id=version.id,
                            teaching_assignment_id=assignment,
                            cycle_week_id=week.id,
                            day_of_week=day,
                            time_slot_id=uid(f"slot{slot}"),
                            room_id=uid(f"room{room}"),
                        )
                    )
        save(assignments)
        save(loads)
        save(entries)
        db.commit()
    schema = engine.get_execution_options().get("schema_translate_map", {}).get(None)
    if schema:
        engine.url = engine.url.update_query_dict(
            {"options": f"-csearch_path={schema}"}
        )
    return f"{BASE}/timetable-versions/{uid('version')}"


def generate(api, engine, base, limit):
    revision = api.get(base + "/overview").json()["revision"]
    queued = api.post(
        base + "/generation-runs",
        json=dict(
            expected_revision=revision,
            command_id=str(uuid4()),
            mode="improve",
            time_limit_seconds=limit,
        ),
    )
    assert queued.status_code == 202, queued.text
    run_id = UUID(queued.json()["id"])
    worker = uuid4()
    assert _claim(engine, worker) == run_id
    started = perf_counter()
    _execute(engine, worker, run_id)
    duration = round(perf_counter() - started, 2)
    url = f"{BASE}/generation-runs/{run_id}"
    row = api.get(url).json()
    run = row["run"]
    assert run["revision"] == revision
    assert run["status"] in {"succeeded", "timed_out"}, (
        run["status"],
        run["error_reason"],
    )
    return url, row, duration


@pytest.mark.postgres
@pytest.mark.usefixtures("manual_generation_worker")
@pytest.mark.parametrize("engine", ["fresh"], indirect=True)
@pytest.mark.parametrize(("count", "limit"), [(3, 20), (12, 20), (42, 60)])
@pytest.mark.parametrize("expanded", [False, True], ids=["compact", "expanded"])
def test_generation_quality(api, engine, count, limit, expanded):
    base = school(engine, api.actor_id, count, expanded=expanded)
    url, row, duration = generate(api, engine, base, limit)
    run = row["run"]
    summary = dict(
        classes=count,
        students=count * (24 if expanded else 1),
        teachers=count * (2 if expanded else 1),
        seconds=duration,
        limit=limit,
        status=run["status"],
        end=run["termination_reason"],
    )
    if row["result"]:
        response = api.get(url + "/preview")
        assert response.status_code == 200, response.text[:150]
        preview = response.json()
        assert preview["input_revision"] == preview["current_revision"]
        summary.update(
            before=preview["before_quality"],
            after=preview["after_quality"],
            errors=sum(x["severity"] == "error" for x in preview["issues"]),
            issues=Counter(x["code"] for x in preview["issues"]),
            placed=row["result"]["placed_periods"],
        )
    print(json.dumps(summary), flush=True)
    assert row["result"] and row["result"]["complete"]
    assert summary["before"]["soft_penalty"] > 0
    assert summary["after"]["soft_penalty"] <= summary["before"]["soft_penalty"]
    assert (
        summary["errors"] == 0 and summary["placed"] == (44 if expanded else 16) * count
    )


@pytest.mark.postgres
@pytest.mark.usefixtures("manual_generation_worker")
@pytest.mark.parametrize("engine", ["fresh"], indirect=True)
def test_budget_restart_and_stale_acceptance(api, engine):
    base = school(engine, api.actor_id, 12)
    path, row, duration = generate(api, engine, base, 1)
    run = row["run"]
    assert run["termination_reason"] == "time_limit", run["termination_reason"]
    assert row["result_revision"]
    print(
        json.dumps(dict(limit=1, seconds=duration, end=run["termination_reason"])),
        flush=True,
    )
    command = dict(command_id=str(uuid4()), expected_revision=run["revision"])
    assert api.post(path + "/restart", json=command).status_code == 200
    worker = uuid4()
    assert _claim(engine, worker) == UUID(run["id"])
    _execute(engine, worker, UUID(run["id"]))
    updated = api.get(path).json()
    assert updated["run"]["attempt"] == 2
    assert updated["result"]["complete"]
    old = api.get(base + "/overview").json()
    with Session(engine) as db:
        state = db.get(TimetableEntries, uid("e0-0-1")).model_dump(mode="json")
    change = api.patch(
        f"{BASE}/timetable-entries/{uid('e0-0-1')}",
        json=dict(is_locked=True, expected_state=state),
    )
    assert change.status_code == 200, change.text[:180]
    fresh = api.get(base + "/overview").json()
    assert fresh["revision"] != old["revision"]
    for revision in [old["revision"], fresh["revision"]]:
        response = api.post(
            path + "/accept",
            json=dict(
                command_id=str(uuid4()),
                expected_revision=revision,
                result_revision=updated["result_revision"],
                confirm_warnings=True,
            ),
        )
        assert (
            response.status_code == 409
            and response.json()["error"]["reason"] == "stale_revision"
        )
    assert api.get(base + "/overview").json()["entries"] == fresh["entries"]
