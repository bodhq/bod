from datetime import UTC, datetime
from uuid import UUID, uuid4

import pytest
from bod_reservations.models import ReservationSeries, ResourceReservation
from sqlalchemy import func, select
from sqlmodel import Session

from tests.api.support.http import post


def resource(api, capacity=2):
    return post(
        api,
        "reservations/resources",
        {
            "command_id": str(uuid4()),
            "name": "Notebooky",
            "kind": "equipment",
            "capacity": capacity,
        },
    )


def request(resource, **changes):
    return {
        "resource_id": resource["id"],
        "purpose": "Výuka",
        "starts_at": "2027-01-05T08:00:00+01:00",
        "ends_at": "2027-01-05T09:00:00+01:00",
        "timezone": "Europe/Prague",
        "repeat_count": 3,
        **changes,
    }


def preview(client, data):
    response = client.post("/api/v1/reservations/series-preview", json=data)
    assert response.status_code == 200, response.text
    return response.json()


def confirm(client, data, plan=None):
    plan = plan or preview(client, data)
    payload = data | {
        "command_id": str(uuid4()),
        "expected_preview_revision": plan["preview_revision"],
    }
    response = client.post("/api/v1/reservations/series", json=payload)
    assert response.status_code == 201, response.text
    return response.json(), payload


def counts(engine):
    with Session(engine) as db:
        return tuple(
            db.scalar(select(func.count()).select_from(table))
            for table in (ReservationSeries, ResourceReservation)
        )


def test_confirm_find_retry_exclusions_and_local_dst(api, clients, engine):
    user = clients("reservation_user", {"reservations.use"})
    item = resource(api)
    data = request(
        item,
        starts_at="2027-03-21T08:00:00+01:00",
        ends_at="2027-03-21T09:00:00+01:00",
        excluded_dates=["2027-03-28"],
    )
    plan = preview(user, data)
    assert plan["confirmation_available"] is True
    assert plan["resource_name"] == "Notebooky"
    assert plan["created_count"] == 2
    assert plan["excluded_count"] == 1
    assert plan["entries"][2]["starts_at"] == "2027-04-04T08:00:00+02:00"
    assert counts(engine) == (0, 0)
    saved, payload = confirm(user, data, plan)
    assert counts(engine) == (1, 2)
    assert [row["series_position"] for row in saved["reservations"]] == [0, 2]
    assert all(row["series_id"] == saved["id"] for row in saved["reservations"])
    assert all(
        datetime.fromisoformat(row["starts_at"]).tzinfo for row in saved["reservations"]
    )
    assert user.post("/api/v1/reservations/series", json=payload).json() == saved
    assert (
        user.get("/api/v1/reservations/series/" + saved["id"]).json()["revision"]
        == saved["revision"]
    )
    assert user.get("/api/v1/reservations/series").json()[0]["id"] == saved["id"]
    assert len(user.get("/api/v1/reservations").json()) == 2
    outsider = clients("reservation_other", {"reservations.use"})
    assert outsider.get("/api/v1/reservations/series").json() == []
    assert outsider.get("/api/v1/reservations/series/" + saved["id"]).status_code == 403
    collision = user.post(
        "/api/v1/reservations/series", json=payload | {"purpose": "Jiný účel"}
    )
    assert collision.status_code == 409
    assert collision.json()["error"]["reason"] == "idempotency_key_reused"


def test_conflicting_occurrence_is_atomic_and_invalid_coverage_is_explicit(
    api, clients, engine, monkeypatch
):
    user = clients("reservation_user", {"reservations.use"})
    item = resource(api, 1)
    data = request(item)
    plan = preview(user, data)
    post(
        user,
        "reservations",
        {
            "command_id": str(uuid4()),
            "resource_id": item["id"],
            "starts_at": "2027-01-12T08:00:00+01:00",
            "ends_at": "2027-01-12T09:00:00+01:00",
            "purpose": "Kolize",
        },
    )
    stale = user.post(
        "/api/v1/reservations/series",
        json=data
        | {
            "command_id": str(uuid4()),
            "expected_preview_revision": plan["preview_revision"],
        },
    )
    assert stale.status_code == 409, stale.text
    assert stale.json()["error"]["reason"] == "reservation_series_stale"
    blocked = preview(user, data)
    assert blocked["confirmation_available"] is False
    assert blocked["entries"][1]["status"] == "unavailable"
    invalid = user.post(
        "/api/v1/reservations/series",
        json=data
        | {
            "command_id": str(uuid4()),
            "expected_preview_revision": blocked["preview_revision"],
        },
    )
    assert invalid.status_code == 422
    assert counts(engine) == (0, 1)
    from bod_reservations import series

    monkeypatch.setattr(
        series, "availability_details", lambda *a: (1, False, ["occupancy_unverified"])
    )
    incomplete = preview(
        user,
        request(
            item,
            starts_at="2027-02-02T08:00:00+01:00",
            ends_at="2027-02-02T09:00:00+01:00",
        ),
    )
    assert incomplete["confirmation_available"] is False
    assert "reservation_series_coverage_unverified" in incomplete["blockers"]


@pytest.mark.parametrize(
    "starts_at,ends_at,excluded",
    [
        ("2027-03-21T02:15:00+01:00", "2027-03-21T02:45:00+01:00", "2027-03-28"),
        ("2027-10-24T02:15:00+02:00", "2027-10-24T02:45:00+02:00", "2027-10-31"),
    ],
)
def test_dst_unresolved_occurrence_requires_explicit_exclusion(
    api, clients, starts_at, ends_at, excluded
):
    user = clients("reservation_user", {"reservations.use"})
    data = request(resource(api), starts_at=starts_at, ends_at=ends_at, repeat_count=2)
    plan = preview(user, data)
    assert plan["confirmation_available"] is False
    assert plan["entries"][1]["status"] == "time_unresolved"
    assert plan["entries"][1]["starts_at"] is None
    plan = preview(user, data | {"excluded_dates": [excluded]})
    assert plan["confirmation_available"] is True
    saved, _ = confirm(user, data | {"excluded_dates": [excluded]}, plan)
    assert len(saved["reservations"]) == 1


def change_preview(user, identity, data):
    response = user.post(
        "/api/v1/reservations/series/" + identity + "/change-preview", json=data
    )
    assert response.status_code == 200, response.text
    return response.json()


def test_following_change_single_cancellation_and_stale_individual_edit(
    api, clients, engine
):
    user = clients("reservation_user", {"reservations.use"})
    saved, _ = confirm(user, request(resource(api, 1)))
    initial = saved["reservations"]
    path = "/api/v1/reservations/series/" + saved["id"]
    data = {
        "anchor_reservation_id": initial[1]["id"],
        "scope": "following",
        "decision": "reschedule",
        "starts_at": "2027-01-12T10:00:00+01:00",
        "ends_at": "2027-01-12T11:00:00+01:00",
        "purpose": "Nový čas",
    }
    plan = change_preview(user, saved["id"], data)
    assert plan["confirmation_available"] is True
    assert len(plan["entries"]) == 2
    assert user.get(path).json()["revision"] == saved["revision"]
    edit = user.patch(
        "/api/v1/reservations/" + initial[0]["id"],
        json={
            "command_id": str(uuid4()),
            "expected_revision": initial[0]["revision"],
            "starts_at": initial[0]["starts_at"],
            "ends_at": initial[0]["ends_at"],
            "quantity": 1,
            "purpose": "Oprava jednotlivce",
        },
    )
    assert edit.status_code == 200, edit.text
    stale = user.post(
        path + "/change",
        json=data
        | {
            "command_id": str(uuid4()),
            "expected_preview_revision": plan["preview_revision"],
        },
    )
    assert stale.status_code == 409, stale.text
    assert stale.json()["error"]["reason"] == "reservation_series_stale"
    plan = change_preview(user, saved["id"], data)
    payload = data | {
        "command_id": str(uuid4()),
        "expected_preview_revision": plan["preview_revision"],
    }
    changed = user.post(path + "/change", json=payload)
    assert changed.status_code == 200, changed.text
    assert user.post(path + "/change", json=payload).json() == changed.json()
    current = changed.json()["reservations"]
    assert current[0]["purpose"] == "Oprava jednotlivce"
    assert datetime.fromisoformat(current[1]["starts_at"]).astimezone(UTC).hour == 9
    assert datetime.fromisoformat(current[2]["starts_at"]).astimezone(UTC).hour == 9
    assert current[1]["id"] == initial[1]["id"]
    cancel = {
        "anchor_reservation_id": initial[1]["id"],
        "scope": "single",
        "decision": "cancel",
    }
    plan = change_preview(user, saved["id"], cancel)
    result = user.post(
        path + "/change",
        json=cancel
        | {
            "command_id": str(uuid4()),
            "expected_preview_revision": plan["preview_revision"],
        },
    )
    assert result.status_code == 200, result.text
    assert [row["status"] for row in result.json()["reservations"]] == [
        "active",
        "cancelled",
        "active",
    ]
    cancel = {
        "anchor_reservation_id": initial[0]["id"],
        "scope": "following",
        "decision": "cancel",
    }
    plan = change_preview(user, saved["id"], cancel)
    assert plan["skipped_cancelled_count"] == 1
    assert len(plan["entries"]) == 2
    result = user.post(
        path + "/change",
        json=cancel
        | {
            "command_id": str(uuid4()),
            "expected_preview_revision": plan["preview_revision"],
        },
    )
    assert result.status_code == 200
    assert result.json()["status"] == "cancelled"
    assert counts(engine) == (1, 3)


def test_change_conflict_in_one_occurrence_preserves_entire_series(api, clients):
    user = clients("reservation_user", {"reservations.use"})
    item = resource(api, 1)
    saved, _ = confirm(user, request(item))
    post(
        user,
        "reservations",
        {
            "command_id": str(uuid4()),
            "resource_id": item["id"],
            "starts_at": "2027-01-19T10:00:00+01:00",
            "ends_at": "2027-01-19T11:00:00+01:00",
            "purpose": "Kolize",
        },
    )
    data = {
        "anchor_reservation_id": saved["reservations"][1]["id"],
        "scope": "following",
        "decision": "reschedule",
        "starts_at": "2027-01-12T10:00:00+01:00",
        "ends_at": "2027-01-12T11:00:00+01:00",
    }
    plan = change_preview(user, saved["id"], data)
    assert plan["confirmation_available"] is False
    assert plan["issues"][0]["reason"] == "reservation_capacity_exceeded"
    path = "/api/v1/reservations/series/" + saved["id"]
    invalid = user.post(
        path + "/change",
        json=data
        | {
            "command_id": str(uuid4()),
            "expected_preview_revision": plan["preview_revision"],
        },
    )
    assert invalid.status_code == 422, invalid.text
    assert user.get(path).json()["revision"] == saved["revision"]


@pytest.mark.postgres
def test_concurrent_confirmation_and_legacy_migration(api, clients, engine):
    from concurrent.futures import ThreadPoolExecutor

    from bod_reservations.migrations import reservation_series
    from sqlalchemy import text

    user = clients("reservation_user", {"reservations.use"})
    other = clients("reservation_other", {"reservations.use"})
    item = resource(api, 1)
    legacy = post(
        user,
        "reservations",
        {
            "command_id": str(uuid4()),
            "resource_id": item["id"],
            "starts_at": "2027-02-01T10:00:00+01:00",
            "ends_at": "2027-02-01T11:00:00+01:00",
            "purpose": "Stará rezervace",
        },
    )
    with engine.begin() as connection:
        connection.execute(
            text("ALTER TABLE resource_reservations DROP COLUMN series_id CASCADE")
        )
        connection.execute(
            text(
                "ALTER TABLE resource_reservations DROP COLUMN series_position CASCADE"
            )
        )
        reservation_series(connection)
        reservation_series(connection)
    with Session(engine) as db:
        row = db.get(ResourceReservation, UUID(legacy["id"]))
        assert row.series_id is None and row.series_position is None
        assert row.status == "active"
    data = request(item)
    plan = preview(user, data)
    payload = data | {
        "command_id": str(uuid4()),
        "expected_preview_revision": plan["preview_revision"],
    }

    def run(client):
        return client.post("/api/v1/reservations/series", json=payload)

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(run, [user, other]))
    assert sorted(result.status_code for result in results) == [201, 409], [
        result.text for result in results
    ]
    assert counts(engine) == (1, 4)


@pytest.mark.parametrize(
    "changes,reason,path",
    [
        (
            {"ends_at": "2027-01-05T07:00:00+01:00"},
            "reservation_series_interval_invalid",
            ["ends_at"],
        ),
        (
            {"starts_at": "2027-01-05T08:00:00"},
            "reservation_series_timezone_required",
            ["starts_at"],
        ),
        (
            {"ends_at": "2027-01-05T09:00:00"},
            "reservation_series_timezone_required",
            ["ends_at"],
        ),
        (
            {"ends_at": "2027-01-13T09:00:00+01:00"},
            "reservation_series_interval_invalid",
            ["ends_at"],
        ),
        (
            {"timezone": "missing/zone"},
            "reservation_series_timezone_invalid",
            ["timezone"],
        ),
        (
            {"excluded_dates": ["2027-01-05", "2027-01-05"]},
            "reservation_series_exclusion_duplicate",
            ["excluded_dates", 1],
        ),
        (
            {"excluded_dates": ["2027-01-06"]},
            "reservation_series_exclusion_invalid",
            ["excluded_dates", 0],
        ),
        (
            {
                "starts_at": "9999-12-01T08:00:00+01:00",
                "ends_at": "9999-12-01T09:00:00+01:00",
                "repeat_count": 52,
            },
            "reservation_series_date_out_of_range",
            ["repeat_count"],
        ),
    ],
)
def test_series_invalid_fields_return_stable_reasons_and_paths(
    api, clients, engine, changes, reason, path
):
    user = clients("reservation_user", {"reservations.use"})
    data = request(resource(api), **changes)
    for endpoint in ("series-preview", "series"):
        body = (
            data
            if endpoint == "series-preview"
            else data
            | {"command_id": str(uuid4()), "expected_preview_revision": "0" * 64}
        )
        response = user.post("/api/v1/reservations/" + endpoint, json=body)
        assert response.status_code == 422, response.text
        error = response.json()["error"]
        assert error["code"] == "VALIDATION_ERROR"
        assert error["reason"] == reason
        assert error["context"]["path"] == path
    assert counts(engine) == (0, 0)


@pytest.mark.parametrize(
    "changes,reason,path",
    [
        ({"starts_at": None}, "reservation_series_interval_required", ["starts_at"]),
        ({"ends_at": None}, "reservation_series_interval_required", ["ends_at"]),
        (
            {"starts_at": "2027-01-05T10:00:00"},
            "reservation_series_timezone_required",
            ["starts_at"],
        ),
        (
            {"ends_at": "2027-01-05T11:00:00"},
            "reservation_series_timezone_required",
            ["ends_at"],
        ),
        (
            {"ends_at": "2027-01-05T09:00:00+01:00"},
            "reservation_series_interval_invalid",
            ["ends_at"],
        ),
        (
            {"decision": "cancel"},
            "reservation_series_cancel_payload_invalid",
            ["starts_at"],
        ),
    ],
)
def test_series_change_invalid_fields_do_not_mutate_reservations(
    api, clients, changes, reason, path
):
    user = clients("reservation_user", {"reservations.use"})
    saved, _ = confirm(user, request(resource(api)))
    base_path = "/api/v1/reservations/series/" + saved["id"]
    data = {
        "anchor_reservation_id": saved["reservations"][0]["id"],
        "scope": "following",
        "decision": "reschedule",
        "starts_at": "2027-01-05T10:00:00+01:00",
        "ends_at": "2027-01-05T11:00:00+01:00",
        **changes,
    }
    for suffix in ("/change-preview", "/change"):
        body = (
            data
            if suffix == "/change-preview"
            else data
            | {"command_id": str(uuid4()), "expected_preview_revision": "0" * 64}
        )
        response = user.post(base_path + suffix, json=body)
        assert response.status_code == 422, response.text
        error = response.json()["error"]
        assert error["reason"] == reason
        assert error["context"]["path"] == path
    assert user.get(base_path).json() == saved


@pytest.mark.parametrize(
    "engine",
    ["sqlite", pytest.param("fresh", marks=pytest.mark.postgres)],
    indirect=True,
)
def test_room_capacity_and_outage_invalidate_series(
    api, teacher, student, clients, engine, monkeypatch
):
    from bod_reservations import series_changes
    from bod_rooms import service as room_service
    from bod_rooms.routes import search as room_search

    from tests.api.factories.timetable import publish, setup_plan

    monkeypatch.setattr(
        series_changes, "utcnow", lambda: datetime(2026, 12, 1, tzinfo=UTC)
    )
    monkeypatch.setattr(room_search, "utcnow", series_changes.utcnow)
    monkeypatch.setattr(room_service, "utcnow", series_changes.utcnow)
    publish(api, setup_plan(api, teacher, student))
    user = clients("booking", {"reservations.use"})
    post(api, "rooms/room-types", dict(code="STD", name="Třída"))
    room = post(api, "rooms", dict(code="B12", room_type_code="STD", capacity=30))
    path = "/api/v1/rooms/" + room["id"]
    item = post(
        api,
        "reservations/resources",
        dict(command_id=str(uuid4()), name="B12", kind="room", room_id=room["id"]),
    )
    data = request(item)
    initial = preview(user, data)
    assert initial["confirmation_available"], initial

    def stale(url, values, plan):
        result = user.post(
            url,
            json=values
            | dict(
                command_id=str(uuid4()),
                expected_preview_revision=plan["preview_revision"],
            ),
        )
        assert result.status_code == 409, result.text
        assert result.json()["error"]["reason"] == "reservation_series_stale"

    assert api.patch(path, json={"capacity": 24}).status_code == 200
    series = "/api/v1/reservations/series"
    stale(series, data, initial)
    assert counts(engine) == (0, 0)
    saved, _ = confirm(user, data)
    rows = saved["reservations"]
    move = dict(
        anchor_reservation_id=rows[0]["id"],
        scope="following",
        decision="reschedule",
        starts_at="2027-01-05T10:00:00+01:00",
        ends_at="2027-01-05T11:00:00+01:00",
    )
    proposal = change_preview(user, saved["id"], move)
    assert proposal["confirmation_available"], proposal
    impact = api.post(
        path + "/impact-preview",
        json=dict(
            starts_at=data["starts_at"],
            ends_at="2027-01-19T10:00:00+01:00",
            changes={"capacity": 20},
        ),
    )
    assert impact.status_code == 200, impact.text
    assert [(r["object_id"], r["reasons"]) for r in impact.json()["impacts"]] == [
        (r["id"], ["capacity_review"]) for r in rows
    ]
    blocked = api.patch(path, json={"capacity": 20})
    assert (
        blocked.status_code == 409
        and blocked.json()["error"]["reason"] == "room_impact_required"
    )
    confirmation = {
        k: impact.json()[k] for k in ("starts_at", "ends_at", "preview_revision")
    }
    changed = api.patch(
        path, json={"capacity": 20, "impact_confirmation": confirmation}
    )
    assert changed.status_code == 200, changed.text
    url = series + "/" + saved["id"]
    stale(url + "/change", move, proposal)
    renewed = change_preview(user, saved["id"], move)
    assert renewed["confirmation_available"]
    post(
        api,
        "rooms/room-unavailability",
        dict(
            room_id=room["id"],
            starts_at="2027-01-12T10:00:00+01:00",
            ends_at="2027-01-12T11:00:00+01:00",
            reason="Oprava",
        ),
    )
    stale(url + "/change", move, renewed)
    check = preview(
        user, request(item, starts_at=move["starts_at"], ends_at=move["ends_at"])
    )
    assert [
        r["local_date"] for r in check["entries"] if "room_unavailable" in r["reasons"]
    ] == ["2027-01-12"]
    assert not change_preview(user, saved["id"], move)["confirmation_available"]
    assert user.get(url).json()["revision"] == saved["revision"]
    assert counts(engine) == (1, 3)
