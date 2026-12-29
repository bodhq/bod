from uuid import UUID, uuid4

import pytest
from sqlalchemy import func, select
from sqlmodel import Session, SQLModel

from tests.api.factories.authorization import scoped_client
from tests.api.factories.timetable import publish, setup_plan
from tests.api.support.http import post


def command(row):
    return {"command_id": str(uuid4()), "expected_revision": row["revision"]}


@pytest.fixture
def event_setup(api, clients, student, engine):
    operator = scoped_client(
        clients,
        engine,
        "calendar_operator",
        "teacher",
        {
            "calendar.write",
            "timetable.substitute",
        },
    )
    data = setup_plan(api, operator, student)
    publish(api, data)
    response = api.patch(
        "/api/v1/admin/users/" + str(operator.actor_id),
        json={
            "first_name": "Eva",
            "last_name": "Nová",
        },
    )
    assert response.status_code == 200, response.text
    event = post(
        operator,
        "school-calendar/events",
        {
            "command_id": str(uuid4()),
            "title": "Projektový den",
            "starts_at": "2027-01-05T08:00:00+01:00",
            "ends_at": "2027-01-05T08:45:00+01:00",
            "target_group_ids": [data["group"]["id"]],
        },
    )
    series = post(
        operator,
        "school-calendar/events/" + event["id"] + "/series",
        {
            "command_id": str(uuid4()),
            "starts_at": "2027-01-12T08:00:00+01:00",
            "ends_at": "2027-01-12T08:45:00+01:00",
            "repeat_count": 3,
        },
    )
    occurrences = operator.get(
        "/api/v1/school-calendar/events/" + event["id"] + "/occurrences"
    ).json()
    return operator, data, event, series, occurrences


def impact_path(event):
    return "/api/v1/timetable/calendar-events/" + event["id"] + "/teaching-impact"


def verified_selection(operator, event, occurrence_id=None):
    query = {"occurrence_id": occurrence_id} if occurrence_id else {}
    response = operator.get(impact_path(event), params=query)
    assert response.status_code == 200, response.text
    impact = response.json()
    assert impact["eligibility_available"], impact
    assert not impact["confirmation_available"]
    assert impact["confirmation_blockers"] == [
        "calendar_teaching_impact_selection_required"
    ]
    payload = {
        "occurrence_id": occurrence_id,
        "expected_impact_revision": impact["impact_revision"],
        "reason": "Projektový den",
        "lessons": [
            {key: row[key] for key in ("timetable_entry_id", "scheduled_date")}
            for row in impact["lessons"]
        ],
    }
    response = operator.post(impact_path(event) + "/preview", json=payload)
    assert response.status_code == 200, response.text
    preview = response.json()
    assert preview["selection_checked"]
    assert preview["confirmation_available"], preview
    return preview, payload


def apply_selection(operator, event, preview, selection):
    payload = selection | {
        "command_id": str(uuid4()),
        "expected_selection_revision": preview["selection_revision"],
    }
    response = operator.post(impact_path(event) + "/apply", json=payload)
    assert response.status_code == 201, response.text
    assert (
        operator.post(impact_path(event) + "/apply", json=payload).json()
        == response.json()
    )
    return response.json()


def counts(engine):
    with Session(engine) as db:
        return {
            name: db.scalar(
                select(func.count()).select_from(SQLModel.metadata.tables[name])
            )
            for name in (
                "lesson_occurrences",
                "lesson_changes",
                "timetable_calendar_impacts",
                "audit_events",
            )
        }


def test_specific_occurrence_preview_and_apply_preserve_base_and_other_dates(
    event_setup, api, engine
):
    operator, data, event, series, occurrences = event_setup
    first, second = occurrences[:2]
    before = counts(engine)
    preview, selection = verified_selection(operator, event, first["id"])
    assert counts(engine) == before
    assert preview["attendance_access"] == "restricted"
    assert preview["target_scope"] == "occurrence"
    assert preview["occurrence_id"] == first["id"]
    assert preview["event_title"] == "Projektový den"
    assert preview["lessons"][0]["group_name"] == "1.A"
    assert preview["lessons"][0]["subject_name"] == "Matematika"
    assert preview["lessons"][0]["teacher_name"] == "Eva Nová"
    assert operator.get("/api/v1/school/classes").status_code == 403
    assert operator.get("/api/v1/admin/users").status_code == 403
    decision = apply_selection(operator, event, preview, selection)
    assert decision["target_scope"] == "occurrence"
    assert decision["occurrence_id"] == first["id"]
    schedule = operator.get(
        "/api/v1/timetable/schedule",
        params={
            "date_from": "2027-01-05",
            "date_to": "2027-01-20",
            "include_cancelled": True,
        },
    ).json()
    by_date = {row["scheduled_date"]: row for row in schedule}
    assert by_date["2027-01-12"]["change_type"] == "cancelled"
    assert by_date["2027-01-05"]["change_type"] != "cancelled"
    assert by_date["2027-01-19"]["change_type"] != "cancelled"
    base, base_selection = verified_selection(operator, event)
    base_decision = apply_selection(operator, event, base, base_selection)
    assert base_decision["target_scope"] == "base_event"
    assert base_decision["occurrence_id"] is None
    path = "/api/v1/school-calendar/events/" + event["id"]
    blocked = operator.patch(
        path + "/occurrences/" + first["id"],
        json=command(first)
        | {
            "starts_at": "2027-01-13T08:00:00+01:00",
            "ends_at": "2027-01-13T08:45:00+01:00",
            "status": "scheduled",
            "reason": "Přesun",
        },
    )
    assert blocked.status_code == 422, blocked.text
    assert blocked.json()["error"]["reason"] == "calendar_teaching_impact_active"
    cancelled = operator.post(
        path + "/series/" + series["id"] + "/cancel",
        json=command(series) | {"reason": "Změna programu"},
    )
    assert cancelled.status_code == 422, cancelled.text
    moved = operator.patch(
        path + "/occurrences/" + second["id"],
        json=command(second)
        | {
            "starts_at": "2027-01-20T08:00:00+01:00",
            "ends_at": "2027-01-20T08:45:00+01:00",
            "status": "scheduled",
            "reason": "Přesun jiného opakování",
        },
    )
    assert moved.status_code == 200, moved.text
    reverted = operator.post(
        impact_path(event) + "/" + decision["id"] + "/revert",
        json={
            "command_id": str(uuid4()),
            "reason": "Návrat původní výuky",
        },
    )
    assert reverted.status_code == 200, reverted.text
    assert reverted.json()["status"] == "reverted"
    decisions = operator.get(impact_path(event) + "/decisions").json()
    assert {row["target_scope"] for row in decisions} == {"base_event", "occurrence"}


@pytest.mark.postgres
def test_enrollment_impact_uses_moved_occurrences_and_excludes_cancelled(
    event_setup, api, student
):
    operator, data, event, _, occurrences = event_setup
    path = "/api/v1/school-calendar/events/" + event["id"] + "/occurrences/"
    original = operator.get(
        impact_path(event), params={"occurrence_id": occurrences[0]["id"]}
    ).json()
    moved = operator.patch(
        path + occurrences[0]["id"],
        json=command(occurrences[0])
        | {
            "starts_at": "2027-01-13T08:00:00+01:00",
            "ends_at": "2027-01-13T08:45:00+01:00",
            "status": "scheduled",
            "reason": "Individuální přesun",
        },
    )
    assert moved.status_code == 200, moved.text
    stale = operator.post(
        impact_path(event) + "/apply",
        json={
            "command_id": str(uuid4()),
            "occurrence_id": occurrences[0]["id"],
            "expected_impact_revision": original["impact_revision"],
            "reason": "Starý termín",
            "lessons": [
                {key: row[key] for key in ("timetable_entry_id", "scheduled_date")}
                for row in original["lessons"]
            ],
        },
    )
    assert stale.status_code == 409, stale.text
    assert stale.json()["error"]["reason"] == "calendar_teaching_impact_stale"
    cancelled = operator.patch(
        path + occurrences[1]["id"],
        json=command(occurrences[1])
        | {
            "starts_at": occurrences[1]["starts_at"],
            "ends_at": occurrences[1]["ends_at"],
            "status": "cancelled",
            "reason": "Zrušený výskyt",
        },
    )
    assert cancelled.status_code == 200, cancelled.text
    unavailable = operator.get(
        impact_path(event), params={"occurrence_id": occurrences[1]["id"]}
    ).json()
    assert not unavailable["confirmation_available"]
    assert "calendar_occurrence_cancelled" in unavailable["confirmation_blockers"]
    target = post(
        api, "school/classes", {"school_year_id": data["year"]["id"], "name": "1.B"}
    )
    post(
        api,
        "school/teaching-groups",
        {
            "school_year_id": data["year"]["id"],
            "name": "1.B",
            "membership_mode": "class_enrollment",
            "source_class_id": target["id"],
        },
    )
    request = {
        "school_year_id": data["year"]["id"],
        "effective_on": "2027-01-11",
        "transfers": [
            {
                "student_id": str(student.actor_id),
                "target_class_id": target["id"],
            }
        ],
    }
    preview = api.post(
        "/api/v1/school/class-enrollments/bulk-preview", json=request
    ).json()
    response = api.post(
        "/api/v1/school-calendar/enrollment-impact",
        json=request | {"expected_preview_revision": preview["preview_revision"]},
    )
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["coverage"] == "base_events_and_stored_scheduled_occurrences"
    assert result["cancelled_occurrences_included"] is False
    assert result["total"] == 2
    assert {row["occurrence_id"] for row in result["events"]} == {
        occurrences[0]["id"],
        occurrences[2]["id"],
    }
    assert {row["target_scope"] for row in result["events"]} == {"occurrence"}
    assert {row["starts_at"][:10] for row in result["events"]} == {
        "2027-01-13",
        "2027-01-26",
    }
    assert next(
        row for row in result["events"] if row["occurrence_id"] == occurrences[0]["id"]
    )["is_exception"]


def test_stale_selection_and_newer_lesson_changes_are_preserved(event_setup, api):
    operator, _, event, _, occurrences = event_setup
    preview, selection = verified_selection(operator, event, occurrences[0]["id"])
    invalid = operator.post(
        impact_path(event) + "/preview", json=selection | {"lessons": []}
    )
    assert invalid.status_code == 200, invalid.text
    assert invalid.json()["selection_checked"]
    assert not invalid.json()["confirmation_available"]
    assert (
        invalid.json()["selection_issues"][0]["reason"]
        == "calendar_teaching_impact_selection_invalid"
    )
    altered = operator.post(
        impact_path(event) + "/apply",
        json=selection
        | {
            "command_id": str(uuid4()),
            "expected_selection_revision": preview["selection_revision"],
            "reason": "Jiný než ověřený plán",
        },
    )
    assert altered.status_code == 409, altered.text
    assert (
        altered.json()["error"]["reason"] == "calendar_teaching_impact_selection_stale"
    )
    decision = apply_selection(operator, event, preview, selection)
    change = api.get("/api/v1/timetable/lesson-changes").json()[0]
    response = api.patch(
        "/api/v1/timetable/lesson-changes/" + change["id"],
        json={"note": "Novější rozhodnutí"},
    )
    assert response.status_code == 200, response.text
    reverted = operator.post(
        impact_path(event) + "/" + decision["id"] + "/revert",
        json={
            "command_id": str(uuid4()),
            "reason": "Návrat",
        },
    )
    assert reverted.status_code == 409, reverted.text
    assert reverted.json()["error"]["reason"] == "calendar_teaching_impact_conflict"
    assert (
        api.get("/api/v1/timetable/lesson-changes").json()[0]["note"]
        == "Novější rozhodnutí"
    )


@pytest.mark.postgres
def test_occurrence_scope_migration_preserves_existing_base_impact(event_setup, engine):
    from bod_timetable.migrations import calendar_impact_occurrence_scope
    from sqlalchemy import text

    operator, _, event, _, _ = event_setup
    preview, selection = verified_selection(operator, event)
    decision = apply_selection(operator, event, preview, selection)
    with engine.begin() as connection:
        connection.execute(
            text(
                "ALTER TABLE timetable_calendar_impacts "
                "DROP COLUMN occurrence_id CASCADE"
            )
        )
        calendar_impact_occurrence_scope(connection)
        calendar_impact_occurrence_scope(connection)
        row = connection.execute(
            text(
                "SELECT occurrence_id, status FROM timetable_calendar_impacts "
                "WHERE id=:id"
            ),
            {"id": UUID(decision["id"])},
        ).one()
        assert row.occurrence_id is None and row.status == "applied"


def test_move_preview_is_read_only(event_setup):
    operator, _, event, _, occurrences = event_setup
    url = impact_path(event)
    before = operator.get(url).json()
    proposal = dict(
        starts_at="2027-01-06T08:00:00+01:00",
        ends_at="2027-01-06T09:00:00+01:00",
        occurrence_id=occurrences[0]["id"],
    )
    response = operator.post(
        url.replace("teaching-impact", "move-preview"), json=proposal
    )
    assert response.status_code == 200, response.text
    assert response.json()["applied"] is False
    assert response.json()["reservation_decision"] == "permission_required"
    assert operator.get(url).json() == before
