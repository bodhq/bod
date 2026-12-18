from datetime import UTC, datetime
from uuid import uuid4

import pytest
from bod_core.users.models import User
from bod_timetable import invariants
from sqlalchemy import func, select
from sqlmodel import Session, SQLModel

from tests.api.factories.timetable import publish, setup_plan
from tests.api.support.http import post


@pytest.fixture
def capacity_setup(api, teacher, student, clients, monkeypatch):
    monkeypatch.setattr(invariants, "utcnow", lambda: datetime(2026, 9, 1, tzinfo=UTC))
    data = setup_plan(api, teacher, student)
    target = post(
        api, "school/classes", {"school_year_id": data["year"]["id"], "name": "1.B"}
    )
    group = post(
        api,
        "school/teaching-groups",
        {
            "school_year_id": data["year"]["id"],
            "name": "1.B",
            "membership_mode": "class_enrollment",
            "source_class_id": target["id"],
        },
    )
    second = clients("student")
    post(
        api,
        "school/class-enrollments",
        {
            "student_id": str(second.actor_id),
            "class_id": target["id"],
            "valid_from": "2026-09-01",
        },
    )
    post(api, "rooms/room-types", {"code": "CLASS", "name": "Učebna"})
    room = post(
        api,
        "rooms",
        {
            "code": "SMALL",
            "room_type_code": "CLASS",
            "name": "Malá učebna",
            "capacity": 1,
        },
    )
    assignment = post(
        api,
        "timetable/teaching-assignments",
        {
            "teaching_plan_id": data["plan"]["id"],
            "group_id": group["id"],
            "subject_id": data["subject"]["id"],
            "teacher_id": str(teacher.actor_id),
        },
    )
    for week in data["weeks"]:
        post(
            api,
            "timetable/teaching-assignment-weeks",
            {
                "teaching_assignment_id": assignment["id"],
                "cycle_week_id": week["id"],
                "periods": 1,
            },
        )
        post(
            api,
            "timetable/timetable-entries",
            {
                "timetable_version_id": data["version"]["id"],
                "teaching_assignment_id": assignment["id"],
                "cycle_week_id": week["id"],
                "day_of_week": 3,
                "time_slot_id": data["slot"]["id"],
                "room_id": room["id"],
            },
        )
    publish(api, data)
    request = {
        "school_year_id": data["year"]["id"],
        "effective_on": "2026-10-01",
        "transfers": [
            {"student_id": str(student.actor_id), "target_class_id": target["id"]}
        ],
    }
    return data, target, room, request


def count(db, table):
    return db.scalar(select(func.count()).select_from(SQLModel.metadata.tables[table]))


def test_transfer_preview_checks_room_capacity_without_persisting(
    capacity_setup, api, engine
):
    _, _, _, request = capacity_setup
    path = "/api/v1/school/class-enrollments/bulk-"
    before = api.get("/api/v1/school/class-enrollments").json()
    with Session(engine) as db:
        audit_count = count(db, "audit_events")
    response = api.post(path + "preview", json=request)
    assert response.status_code == 200, response.text
    preview = response.json()
    assert preview["confirmation_available"] is False
    assert preview["conflict_count"] == 1
    assert preview["rows"][0]["conflicts"] == ["linked_validation_failed"]
    assert preview["validation_issues"][0]["reason"] == "timetable_room_capacity"
    assert preview["validation_issues"][0]["context"]["student_count"] == 2
    assert api.get("/api/v1/school/class-enrollments").json() == before
    with Session(engine) as db:
        assert count(db, "audit_events") == audit_count
        assert count(db, "retired_class_enrollments") == 0
    confirmation = api.post(
        path + "confirm",
        json=request
        | {
            "command_id": str(uuid4()),
            "expected_revision": preview["preview_revision"],
        },
    )
    assert confirmation.status_code == 409, confirmation.text
    assert confirmation.json()["error"]["reason"] == "school_bulk_enrollment_conflict"


def test_transfer_detects_changed_capacity_then_confirms_once(capacity_setup, api):
    _, _, room, request = capacity_setup
    room_path = "/api/v1/rooms/" + room["id"]
    path = "/api/v1/school/class-enrollments/bulk-"
    assert api.patch(room_path, json={"capacity": 2}).status_code == 200
    preview = api.post(path + "preview", json=request).json()
    assert preview["confirmation_available"] is True
    command = request | {
        "command_id": str(uuid4()),
        "expected_revision": preview["preview_revision"],
    }
    assert api.patch(room_path, json={"capacity": 1}).status_code == 200
    stale = api.post(path + "confirm", json=command)
    assert stale.status_code == 409, stale.text
    assert stale.json()["error"]["reason"] == "stale_preview"
    assert api.patch(room_path, json={"capacity": 2}).status_code == 200
    preview = api.post(path + "preview", json=request).json()
    command["expected_revision"] = preview["preview_revision"]
    response = api.post(path + "confirm", json=command)
    assert response.status_code == 200, response.text
    assert api.post(path + "confirm", json=command).json() == response.json()
    assert len(api.get("/api/v1/school/class-enrollments").json()) == 3


def test_import_preview_checks_full_roster_and_leaves_no_accounts(
    capacity_setup, api, engine, monkeypatch
):
    _, target, room, _ = capacity_setup
    path = "/api/v1/school/imports"
    request = {
        "source": "capacity-regression",
        "rows": [
            {
                "external_id": "new-student",
                "username": "new-student",
                "first_name": "Nový",
                "last_name": "Žák",
                "class_id": target["id"],
                "valid_from": "2026-10-01",
            }
        ],
    }
    with Session(engine) as db:
        before_users = count(db, "users")
        before_audit = count(db, "audit_events")

    def unexpected_avatar(*args, **kwargs):
        raise AssertionError("preview must not create avatar files")

    with monkeypatch.context() as context:
        context.setattr(
            "bod_core.users.generated_avatar.materialize_avatar", unexpected_avatar
        )
        preview = post(api, "school/imports/previews", request)
    assert preview["can_confirm"] is False
    assert preview["validation_issues"][0]["reason"] == "timetable_room_capacity"
    status = api.get(path + "/" + preview["id"])
    assert status.json()["can_confirm"] is False
    assert status.json()["validation_issues"] == preview["validation_issues"]
    blocked = api.post(
        path + "/" + preview["id"] + "/confirm",
        json={
            "command_id": str(uuid4()),
            "expected_revision": preview["revision"],
        },
    )
    assert blocked.status_code == 409, blocked.text
    assert blocked.json()["error"]["reason"] == "school_import_conflict"
    assert (
        blocked.json()["error"]["context"]["validation_issues"][0]["reason"]
        == "timetable_room_capacity"
    )
    with Session(engine) as db:
        assert count(db, "users") == before_users
        assert count(db, "audit_events") == before_audit
        assert count(db, "school_import_identities") == 0
    assert (
        api.patch("/api/v1/rooms/" + room["id"], json={"capacity": 2}).status_code
        == 200
    )
    preview = post(api, "school/imports/previews", request)
    assert preview["can_confirm"] is True
    command = {"command_id": str(uuid4()), "expected_revision": preview["revision"]}
    response = api.post(path + "/" + preview["id"] + "/confirm", json=command)
    assert response.status_code == 200, response.text
    assert response.json()["rows"][0]["created_account"] is True
    assert (
        api.post(path + "/" + preview["id"] + "/confirm", json=command).json()
        == response.json()
    )
    with Session(engine) as db:
        assert count(db, "users") == before_users + 1
        assert db.scalar(select(User).where(User.username == "new-student")) is not None


@pytest.mark.parametrize(
    "path,extra",
    [
        ("assignments/enrollment-impact", {}),
        pytest.param("forms/enrollment-impact", {}, marks=pytest.mark.postgres),
        pytest.param(
            "school-calendar/enrollment-impact", {}, marks=pytest.mark.postgres
        ),
        (
            "timetable/enrollment-teaching-impact",
            {
                "date_from": "2026-10-01",
                "date_to": "2026-10-08",
            },
        ),
    ],
)
def test_related_impact_reads_use_the_same_preview(capacity_setup, api, path, extra):
    _, _, room, request = capacity_setup
    assert (
        api.patch("/api/v1/rooms/" + room["id"], json={"capacity": 2}).status_code
        == 200
    )
    before = api.get("/api/v1/school/class-enrollments").json()
    preview = api.post(
        "/api/v1/school/class-enrollments/bulk-preview", json=request
    ).json()
    response = api.post(
        "/api/v1/" + path,
        json=request
        | extra
        | {
            "expected_preview_revision": preview["preview_revision"],
        },
    )
    assert response.status_code == 200, response.text
    assert response.json()["preview_revision"] == preview["preview_revision"]
    assert response.json()["preview_confirmation_available"] is True
    assert api.get("/api/v1/school/class-enrollments").json() == before


@pytest.mark.postgres
def test_concurrent_transfers_revalidate_under_the_school_lock(capacity_setup, api):
    from concurrent.futures import ThreadPoolExecutor

    _, _, room, request = capacity_setup
    assert (
        api.patch("/api/v1/rooms/" + room["id"], json={"capacity": 2}).status_code
        == 200
    )
    path = "/api/v1/school/class-enrollments/bulk-"
    preview = api.post(path + "preview", json=request).json()
    commands = [
        request
        | {
            "command_id": str(uuid4()),
            "expected_revision": preview["preview_revision"],
        }
        for _ in range(2)
    ]
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(
            pool.map(lambda body: api.post(path + "confirm", json=body), commands)
        )
    assert sorted(response.status_code for response in responses) == [200, 409]
    loser = next(response for response in responses if response.status_code == 409)
    assert loser.json()["error"]["reason"] == "stale_preview"
    winner_index = next(
        index for index, response in enumerate(responses) if response.status_code == 200
    )
    retry = api.post(path + "confirm", json=commands[winner_index])
    assert retry.json() == responses[winner_index].json()
    assert len(api.get("/api/v1/school/class-enrollments").json()) == 3


def test_import_preserves_one_parent_for_two_children(api, engine):
    request = {
        "source": "family-regression",
        "rows": [
            {
                "external_id": external_id,
                "username": username,
                "first_name": "Žák",
                "last_name": "Novák",
            }
            for external_id, username in [
                ("child-a", "child-a"),
                ("child-b", "child-b"),
            ]
        ],
        "parents": [
            {
                "external_id": "parent",
                "username": "one-parent",
                "first_name": "Rodič",
                "last_name": "Novák",
            }
        ],
        "parent_links": [
            {
                "parent_external_id": "parent",
                "student_external_id": child,
                "relationship": "parent",
                "access_from": "2026-09-01",
                "can_read": True,
                "can_request_excuse": can_excuse,
                "adult_consent": False,
                "grant_source": "family-regression",
            }
            for child, can_excuse in [("child-a", True), ("child-b", False)]
        ],
    }
    preview = post(api, "school/imports/previews", request)
    assert preview["can_confirm"] is True, preview
    with Session(engine) as db:
        assert count(db, "parent_access_grants") == 0
    path = "/api/v1/school/imports/" + preview["id"] + "/confirm"
    command = {"command_id": str(uuid4()), "expected_revision": preview["revision"]}
    response = api.post(path, json=command)
    assert response.status_code == 200, response.text
    result = response.json()
    assert len(result["parents"]) == 1
    assert len(result["parent_links"]) == 2
    assert {row["parent_id"] for row in result["parent_links"]} == {
        result["parents"][0]["user_id"]
    }
    assert api.post(path, json=command).json() == result
    with Session(engine) as db:
        grants = (
            db.execute(select(SQLModel.metadata.tables["parent_access_grants"]))
            .mappings()
            .all()
        )
        assert sorted(row["can_request_excuse"] for row in grants) == [False, True]


def test_bulk_exclusive_end(capacity_setup, api):
    _, _, room, request = capacity_setup
    assert (
        api.patch("/api/v1/rooms/" + room["id"], json={"capacity": 2}).status_code
        == 200
    )
    path = "/api/v1/school/class-enrollments/bulk-"
    request["valid_to"] = "2026-11-01"
    preview = api.post(path + "preview", json=request).json()
    assert preview["planned_until"] == request["valid_to"]
    assert preview["confirmation_available"]
    command = request | dict(
        command_id=str(uuid4()), expected_revision=preview["preview_revision"]
    )
    assert (
        api.post(
            path + "confirm", json=command | dict(valid_to="2026-11-02")
        ).status_code
        == 409
    )
    result = api.post(path + "confirm", json=command)
    assert result.status_code == 200, result.text
    assert api.post(path + "confirm", json=command).json() == result.json()
    enrollment = result.json()["rows"][0]["new_enrollment_id"]
    assert (
        api.get("/api/v1/school/class-enrollments/" + enrollment).json()["valid_to"]
        == request["valid_to"]
    )
