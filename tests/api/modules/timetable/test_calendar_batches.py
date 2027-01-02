from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest
from bod_core.access.models import RolePermission
from bod_core.access.repository import AccessError
from bod_timetable.service import TimetableService
from fastapi.testclient import TestClient
from server.main import app
from sqlmodel import Session

from tests.api.factories.timetable import BASE, publish, setup_plan
from tests.api.support.http import HEADERS, post

DAYS = BASE + "/teaching-plan-calendar-days"
PERIOD = dict(
    starts_on="2026-08-31",
    ends_on="2026-09-07",
    kind="vacation",
    source="fixture",
    version="2026/27",
    proposal_id="region-1",
    region="Praha 1",
    reason="Prázdniny",
)
SELECTION = dict(
    periods=[
        PERIOD,
        PERIOD
        | dict(
            starts_on="2026-09-02",
            ends_on="2026-09-03",
            kind="holiday",
            reason="Svátek",
            proposal_id="holiday-1",
        ),
        PERIOD | dict(starts_on="2027-07-01", ends_on="2027-07-02"),
    ]
)


def batches(plan_id):
    return BASE + "/teaching-plans/" + plan_id + "/calendar-batches"


def confirm(preview):
    return dict(command_id=str(uuid4()), expected_revision=preview["revision"])


@pytest.fixture
def plan_id(api):
    year = post(
        api,
        "school/school-years",
        dict(name="2026/2027", starts_on="2026-09-01", ends_on="2027-07-01"),
    )
    return post(
        api,
        "timetable/teaching-plans",
        dict(name="Návrh", school_year_id=year["id"], cycle_anchor_monday="2026-08-31"),
    )["id"]


@pytest.mark.parametrize(
    "engine",
    ["sqlite", pytest.param("fresh", marks=pytest.mark.postgres)],
    indirect=True,
)
def test_days_off_atomic_preview_replay_and_undo(api, plan_id, monkeypatch):
    url = batches(plan_id)
    for day, teaching in (
        ("2026-09-05", True),
        ("2026-09-03", False),
        ("2026-09-04", True),
    ):
        post(
            api,
            "timetable/teaching-plan-calendar-days",
            dict(
                teaching_plan_id=plan_id,
                calendar_date=day,
                is_teaching_day=teaching,
                reason="Ručně",
            ),
        )
    before = api.get(DAYS).json()
    response = api.post(url + "/preview", json=SELECTION)
    assert response.status_code == 200, response.text
    full = response.json()
    assert full["counts"] == {"skip": 4, "add": 2, "match": 1, "conflict": 1}
    assert not full["confirmation_available"]
    assert api.post(url, json=SELECTION | confirm(full)).status_code == 409
    body = SELECTION | dict(selected_days=["2026-09-01", "2026-09-02", "2026-09-03"])
    plan = api.post(url + "/preview", json=body).json()
    assert plan["confirmation_available"]
    assert api.get(DAYS).json() == before and api.get(url).json() == []
    request = body | confirm(plan)
    original = TimetableService.apply_create
    calls = 0

    def fail_second(self, actor, payload):
        nonlocal calls
        calls += 1
        if calls == 2:
            raise AccessError("conflict", "Test rollback")
        return original(self, actor, payload)

    with monkeypatch.context() as patch:
        patch.setattr(TimetableService, "apply_create", fail_second)
        assert api.post(url, json=request).status_code == 409
    assert calls == 2 and api.get(DAYS).json() == before and api.get(url).json() == []
    saved = api.post(url, json=request)
    assert saved.status_code == 200, saved.text
    result = saved.json()
    assert api.post(url, json=request).json() == result
    assert api.get(url).json() == [result]
    assert [row["period"]["kind"] for row in result["days"]] == ["vacation", "holiday"]
    assert result["days"][0]["period"]["region"] == "Praha 1"
    assert result["actor_id"] == str(api.actor_id)
    assert len(api.get(DAYS).json()) == len(before) + 2
    revert = url + "/" + result["batch_id"] + "/undo"
    check = api.post(revert + "-preview").json()
    assert check["counts"] == {"remove": 2}
    undo = dict(teaching_plan_id=plan_id, **confirm(check))
    reverted = api.post(revert, json=undo)
    assert reverted.status_code == 200, reverted.text
    assert api.post(revert, json=undo).json() == reverted.json()
    assert api.get(DAYS).json() == before
    assert api.get(url).json() == [reverted.json(), result]


@pytest.mark.parametrize("engine", ["sqlite"], indirect=True)
def test_batch_cannot_cross_school_or_plan(api, plan_id, sqlite_copy, monkeypatch):
    from bod_core import database
    from sqlmodel import create_engine

    url = batches(plan_id)
    preview = api.post(url + "/preview", json=SELECTION).json()
    request = SELECTION | confirm(preview)

    # Each school authenticates sessions against its own database.
    second = create_engine(f"sqlite:///{sqlite_copy('other-school.sqlite3')}")
    try:
        with monkeypatch.context() as patch:
            patch.setattr(database, "engine", second)
            assert api.post(url, json=request).status_code == 401
            assert api.get(url).status_code == 401
    finally:
        second.dispose()

    year = api.get(BASE + "/teaching-plans/" + plan_id).json()["school_year_id"]
    other = post(
        api,
        "timetable/teaching-plans",
        dict(name="Druhý plán", school_year_id=year, cycle_anchor_monday="2026-08-31"),
    )
    target = batches(other["id"])
    assert api.post(target, json=request).status_code == 409
    saved = api.post(url, json=request).json()
    assert api.post(target, json=request).status_code == 409
    revert = target + "/" + saved["batch_id"] + "/undo"
    assert api.post(revert + "-preview").status_code == 404
    assert api.get(target).json() == []
    assert api.get(url).json() == [saved]


def test_batch_revision_and_undo_protect_manual_edits(api, plan_id, clients):
    other = clients("second_editor", {"timetable.edit"})
    url = batches(plan_id)
    plan = api.post(url + "/preview", json=SELECTION).json()
    request = SELECTION | confirm(plan)
    assert other.post(url, json=request).status_code == 409
    assert (
        api.post(url, json=request | dict(selected_days=["2026-09-01"])).status_code
        == 409
    )
    assert api.post(batches(str(uuid4())), json=request).status_code == 404
    saved = api.post(url, json=request).json()
    revert = url + "/" + saved["batch_id"] + "/undo"
    check = api.post(revert + "-preview").json()
    for reason in ("Ručně", PERIOD["reason"]):
        assert (
            api.patch(
                DAYS + "/" + plan_id + "/2026-09-01", json=dict(reason=reason)
            ).status_code
            == 200
        )
    updated = api.post(revert + "-preview").json()
    assert not updated["confirmation_available"] and updated["counts"]["conflict"] == 1
    for preview in (check, updated):
        assert (
            api.post(
                revert, json=dict(teaching_plan_id=plan_id, **confirm(preview))
            ).status_code
            == 409
        )
    assert len(api.get(DAYS).json()) == 4


@pytest.mark.parametrize(
    "engine",
    ["sqlite", pytest.param("fresh", marks=pytest.mark.postgres)],
    indirect=True,
)
def test_recreated_manual_day_blocks_entire_undo(api, plan_id):
    url = batches(plan_id)
    preview = api.post(url + "/preview", json=SELECTION).json()
    saved = api.post(url, json=SELECTION | confirm(preview)).json()
    revert = url + "/" + saved["batch_id"] + "/undo"
    before = api.post(revert + "-preview").json()
    assert before["counts"] == {"remove": 4}

    path = DAYS + "/" + plan_id + "/2026-09-01"
    original = api.get(path).json()
    assert api.delete(path).status_code == 204
    recreated = api.post(DAYS, json=original)
    assert recreated.status_code == 201 and recreated.json() == original
    after = api.post(revert + "-preview").json()
    assert after["counts"] == {"remove": 3, "conflict": 1}
    for check in (before, after):
        body = dict(teaching_plan_id=plan_id, **confirm(check))
        assert api.post(revert, json=body).status_code == 409
    assert api.get(path).json() == original
    assert len(api.get(DAYS).json()) == 4
    assert api.get(url).json() == [saved]


@pytest.mark.postgres
def test_concurrent_replay_and_competing_undo(api, plan_id):
    url = batches(plan_id)
    preview = api.post(url + "/preview", json=SELECTION).json()
    body = SELECTION | confirm(preview)

    def submit(path, payload):
        with TestClient(app, headers=HEADERS) as client:
            client.cookies.update(api.cookies)
            return client.post(path, json=payload)

    with ThreadPoolExecutor(max_workers=2) as pool:
        first, replay = pool.map(submit, [url, url], [body, body])
        assert first.status_code == replay.status_code == 200
        assert first.json() == replay.json()
        assert api.get(url).json() == [first.json()]
        assert len(api.get(DAYS).json()) == 4

        revert = url + "/" + first.json()["batch_id"] + "/undo"
        check = api.post(revert + "-preview").json()
        commands = [dict(teaching_plan_id=plan_id, **confirm(check)) for _ in range(2)]
        results = pool.map(submit, [revert, revert], commands)
        assert sorted(response.status_code for response in results) == [200, 409]
    assert api.get(DAYS).json() == []
    assert [row["operation"] for row in api.get(url).json()] == ["reverted", "applied"]


def test_batch_permission_revoked_before_confirmation(api, clients, plan_id, engine):
    editor = clients("calendar_editor", {"timetable.edit"})
    url = batches(plan_id)
    plan = editor.post(url + "/preview", json=SELECTION).json()
    with Session(engine) as db:
        db.delete(db.get(RolePermission, ("calendar_editor", "timetable.edit")))
        db.commit()
    assert editor.post(url, json=SELECTION | confirm(plan)).status_code == 403
    assert api.get(DAYS).json() == []


def test_frozen_plan_and_draft_copy_leave_published_lessons_untouched(
    api, teacher, student
):
    data = setup_plan(api, teacher, student)
    url = batches(data["plan"]["id"])
    plan = api.post(url + "/preview", json=SELECTION).json()
    publish(api, data)
    schedule = BASE + "/schedule?date_from=2026-09-01&date_to=2026-09-02"
    before = student.get(schedule).json()
    assert len(before) == 1
    assert api.post(url, json=SELECTION | confirm(plan)).status_code == 409
    assert api.post(url + "/preview", json=SELECTION).status_code == 409
    copy = post(
        api,
        "timetable/timetable-versions/" + data["version"]["id"] + "/clone",
        dict(name="Kopie", plan_name="Nový plán"),
    )
    draft = batches(copy["teaching_plan_id"])
    check = api.post(draft + "/preview", json=SELECTION).json()
    saved = api.post(draft, json=SELECTION | confirm(check))
    assert saved.status_code == 200
    assert student.get(schedule).json() == before and api.get(url).json() == []
    revert = draft + "/" + saved.json()["batch_id"] + "/undo"
    undo = api.post(revert + "-preview").json()
    body = dict(teaching_plan_id=copy["teaching_plan_id"], **confirm(undo))
    assert api.post(revert, json=body).status_code == 200
    assert student.get(schedule).json() == before and api.get(url).json() == []


@pytest.mark.postgres
@pytest.mark.parametrize("engine", ["fresh"], indirect=True)
def test_legacy_calendar_day_stays_manual_across_upgrade_and_restore_check(
    api, plan_id, engine
):
    from bod_core.migrations import migrate
    from bod_timetable.migrations import UPGRADES, calendar_batch_ownership
    from server.scripts.check_restore import link_fingerprints
    from sqlalchemy import text

    before = post(
        api,
        "timetable/teaching-plan-calendar-days",
        dict(
            teaching_plan_id=plan_id,
            calendar_date="2026-09-02",
            is_teaching_day=False,
            reason="Svátek",
        ),
    )
    with engine.begin() as conn:
        conn.execute(
            text(
                "ALTER TABLE teaching_plan_calendar_days DROP COLUMN calendar_batch_id"
            )
        )
        conn.execute(
            text("UPDATE bod_modules SET revision=:revision WHERE module='timetable'"),
            {"revision": UPGRADES.index(calendar_batch_ownership) + 1},
        )
    migrate(engine)
    migrate(engine)
    assert api.get(DAYS).json() == [before]
    assert api.get(batches(plan_id)).json() == []
    with Session(engine) as db:
        name = "teaching_plan_calendar_days"
        assert (
            db.execute(
                text("SELECT calendar_batch_id FROM teaching_plan_calendar_days")
            ).scalar_one()
            is None
        )
        original = link_fingerprints(db)[name]
        db.execute(text("UPDATE teaching_plan_calendar_days SET reason='Jiný důvod'"))
        assert link_fingerprints(db)[name] != original
        db.rollback()


def test_bundled_calendar_matches_checked_terms():
    import json
    from datetime import date
    from pathlib import Path

    from bod_timetable.czech_terms import DATA, proposals

    checked = Path("modules/timetable/web/src/preparation/calendar/czech-terms.json")
    assert json.loads(checked.read_text(encoding="utf-8")) == DATA
    catalog = proposals(date(2027, 9, 1), date(2028, 9, 1), "Zlín")
    (spring,) = [item for item in catalog.periods if item.proposal_id == "spring"]
    assert spring.starts_on == date(2028, 2, 7)
    assert spring.ends_on == date(2028, 2, 14)
    assert [
        item.starts_on.day for item in catalog.periods if item.proposal_id == "autumn"
    ] == [27, 29]


@pytest.mark.parametrize(
    "engine",
    ["sqlite", pytest.param("fresh", marks=pytest.mark.postgres)],
    indirect=True,
)
def test_calendar_resolves_proposals_and_rechecks_source(api, plan_id, monkeypatch):
    from bod_timetable import czech_terms

    url = batches(plan_id)
    response = api.get(url + "/proposals", params={"region": "Praha 1"})
    assert response.status_code == 200, response.text
    catalog = response.json()
    assert "Praha 1" in catalog["regions"]
    choice = dict(ids=["public", "christmas", "spring"], version=catalog["version"])
    for extra in ({}, {"region": "Praha 1000"}):
        invalid = api.post(url + "/preview", json=dict(proposals=choice | extra))
        assert invalid.status_code == 422
    selection = dict(
        proposals=choice | {"region": "Praha 1"},
        selected_days=["2026-12-24", "2027-02-22", "2027-02-27"],
    )
    preview = api.post(url + "/preview", json=selection).json()
    assert preview["confirmation_available"]
    assert preview["counts"]["add"] == 2
    days = {row["calendar_date"]: row for row in preview["days"]}
    assert len(days) == len(preview["days"])
    assert days["2026-12-24"]["period"]["kind"] == "holiday"
    assert days["2027-02-22"]["period"]["region"] == "Praha 1"
    assert days["2027-02-27"]["detail"] == "weekend"
    command = selection | confirm(preview)
    with monkeypatch.context() as patch:
        patch.setattr(czech_terms, "VERSION", "changed")
        assert api.post(url, json=command).status_code == 409
        assert api.get(DAYS).json() == []
    result = api.post(url, json=command)
    assert result.status_code == 200, result.text
    assert len(result.json()["days"]) == 2
    assert all(day["from_catalog"] for day in result.json()["days"])
    monkeypatch.setattr(czech_terms, "VERSION", "changed")
    assert api.post(url, json=command).json() == result.json()
    assert api.get(url).json() == [result.json()]
