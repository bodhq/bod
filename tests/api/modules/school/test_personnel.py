from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from bod_core.access.models import RolePermission
from bod_core.users.models import User
from sqlalchemy import text
from sqlmodel import Session, select

from tests.api.support.http import post

BASE = "/api/v1/school/personnel"
JOBS = BASE + "/employments"


def command(**values):
    return dict(command_id=str(uuid4()), **values)


@pytest.fixture
def staff(api, registry, clients):
    hr = clients(
        "personnel_officer", {"personnel.read", "personnel.write", "personnel.export"}
    )
    institution = registry["institution"]
    sites = [
        post(
            hr,
            "school/personnel/workplaces",
            command(
                institution_id=institution["id"], code=code, name="Pracoviště " + code
            ),
        )
        for code in ("A", "B")
    ]
    person = post(api, "people", command(first_name="Test", last_name="Osoba"))
    values = dict(
        organization_id=institution["organization_id"],
        workplace_id=sites[0]["id"],
        person_id=person["id"],
        source="fixture",
        reference="first",
        position="Učitel",
        amount="0.25",
        unit="fte",
        valid_from="2026-09-01",
        valid_to="2027-07-01",
        teaching_periods=5,
    )
    return hr, values, sites[1]["id"]


@pytest.mark.parametrize(
    "engine",
    ["sqlite", pytest.param("fresh", marks=pytest.mark.postgres)],
    indirect=True,
)
def test_workplaces_count_people_once_and_keep_corrections(staff, engine, clients):
    hr, values, other = staff
    query = dict(organization_id=values["organization_id"], as_of=values["valid_from"])

    def summary(**kwargs):
        response = hr.get(BASE + "/summary", params=query | kwargs)
        assert response.status_code == 200, response.text
        return response.json()

    first = command(**values)
    original = post(hr, "school/personnel/employments", first)
    assert hr.post(JOBS, json=first).json() == original
    assert hr.post(JOBS, json=command(**values)).status_code == 409
    for changes in (
        dict(reference="second", amount="0.50", teaching_periods=10),
        dict(
            reference="third", workplace_id=other, teaching_periods=0, position="Správa"
        ),
    ):
        post(hr, "school/personnel/employments", command(**(values | changes)))
    before = summary()
    assert before["organization"]["people"] == 1
    assert before["organization"]["relationships"] == 3
    assert before["organization"]["teaching_periods"] == 15
    assert Decimal(before["organization"]["amounts"]["fte"]) == 1
    for key, expected in [(values["workplace_id"], "0.75"), (other, "0.25")]:
        site = before["workplaces"][key]
        assert site["people"] == 1
        assert Decimal(site["amounts"]["fte"]) == Decimal(expected)
    assert summary(as_of="2026-08-31")["organization"]["people"] == 0
    assert summary(as_of=values["valid_to"])["organization"]["people"] == 0
    with Session(engine) as db:
        assert (
            db.exec(
                select(User).where(User.person_id == UUID(values["person_id"]))
            ).first()
            is None
        )
    planner = clients("planner_capacity", {"personnel.planning"})
    assert (
        planner.get(JOBS, params={"person_id": values["person_id"]}).status_code == 403
    )
    capacity = planner.get(BASE + "/teaching-capacity", params=query).json()
    assert len(capacity) == 2
    assert all(
        set(row)
        == {"person_id", "workplace_id", "valid_from", "valid_to", "teaching_periods"}
        for row in capacity
    )
    url = BASE + "/summary/export"
    export = query | dict(expected_revision=before["revision"])
    assert planner.post(url, json=export).status_code == 403
    assert hr.post(url, json=export).json() == before
    compare_url = BASE + "/summary/compare"
    alternative = export | dict(
        organization=before["organization"], workplaces=before["workplaces"]
    )
    assert hr.post(compare_url, json=alternative).json()["matches"]
    different = alternative | dict(
        workplaces={},
        organization=before["organization"] | dict(amounts={"hours_per_week": "1"}),
    )
    mismatch = hr.post(compare_url, json=different).json()
    assert not mismatch["matches"]
    assert mismatch["organization_fields"] == ["amounts"]
    assert set(mismatch["missing_workplaces"]) == {values["workplace_id"], other}
    assert hr.post(compare_url, json=alternative | dict(as_of=None)).status_code == 422
    change = first | dict(
        command_id=str(uuid4()),
        corrects_id=original["id"],
        expected_revision=original["revision"],
        valid_to="2026-10-01",
        correction_reason="Oprava data",
    )
    corrected = post(hr, "school/personnel/employments", change)
    assert corrected["version"] == 2
    assert hr.post(JOBS, json=change | dict(command_id=str(uuid4()))).status_code == 409
    assert hr.post(url, json=export).status_code == 409
    assert hr.post(compare_url, json=alternative).status_code == 409
    if engine.dialect.name == "postgresql":
        from sqlalchemy.exc import IntegrityError

        with engine.connect() as conn, pytest.raises(IntegrityError):
            conn.execute(text("UPDATE school_employments SET amount=1"))

    assert Decimal(
        summary(as_of="2026-10-01")["organization"]["amounts"]["fte"]
    ) == Decimal("0.75")
    history = hr.get(JOBS, params=dict(person_id=values["person_id"])).json()
    assert len(history) == 4 and original in history and corrected in history
    with Session(engine) as db:
        db.delete(db.get(RolePermission, ("personnel_officer", "personnel.export")))
        db.commit()
    assert (
        hr.post(
            url, json=query | dict(expected_revision=summary()["revision"])
        ).status_code
        == 403
    )


def test_separate_contract_units_and_invalid_periods(staff):
    hr, values, _ = staff
    for invalid in [
        dict(amount=0),
        dict(amount="0.00001"),
        dict(organization_id=str(uuid4())),
        dict(valid_to=values["valid_from"]),
        dict(correction_reason="Bez opravy"),
        dict(unit="unknown"),
    ]:
        assert hr.post(JOBS, json=command(**(values | invalid))).status_code == 422
    post(hr, "school/personnel/employments", command(**values))
    post(
        hr,
        "school/personnel/employments",
        command(
            **(values | dict(reference="hours", amount="4.25", unit="hours_per_week"))
        ),
    )
    summary = hr.get(
        BASE + "/summary",
        params=dict(organization_id=values["organization_id"], as_of="2026-10-10"),
    ).json()
    assert {k: Decimal(v) for k, v in summary["organization"]["amounts"].items()} == {
        "fte": Decimal(".25"),
        "hours_per_week": Decimal("4.25"),
    }


@pytest.mark.postgres
@pytest.mark.parametrize("engine", ["fresh"], indirect=True)
def test_personnel_upgrade_is_repeatable_and_preserves_people(engine, api):
    from bod_core.migrations import migrate
    from bod_school.migrations import UPGRADES, personnel
    from sqlalchemy.exc import IntegrityError

    person = post(api, "people", command(first_name="Bez", last_name="Účtu"))
    with engine.begin() as conn:
        conn.execute(text("DROP TABLE school_employments, school_workplaces"))
        conn.execute(
            text("UPDATE bod_modules SET revision=:rev WHERE module='school'"),
            {"rev": UPGRADES.index(personnel) + 1},
        )
    migrate(engine)
    migrate(engine)
    with engine.connect() as conn:
        assert conn.scalar(text("SELECT count(*) FROM school_employments")) == 0
        assert (
            conn.scalar(
                text("SELECT count(*) FROM persons WHERE id=:uid"),
                {"uid": UUID(person["id"])},
            )
            == 1
        )
        with pytest.raises(IntegrityError):
            conn.execute(text("INSERT INTO school_employments DEFAULT VALUES"))


def test_school_issuer_cannot_delegate_personnel_role(clerk, clients):
    from tests.api.factories.registry import preview_and_import

    clients("hr_only", {"personnel.read"})
    imported, _ = preview_and_import(
        clerk,
        dict(
            mode="records",
            source="hr-test",
            records=[
                dict(
                    external_id="a",
                    role="employee",
                    first_name="Test",
                    last_name="Osoba",
                )
            ],
        ),
    )
    response = clerk.post(
        "/api/v1/accounts/issue-preview",
        json=dict(
            people=[
                dict(
                    person_id=imported["records"][0]["person_id"],
                    username="test-personnel",
                    role_codes=["hr_only"],
                )
            ]
        ),
    )
    assert response.status_code == 200, response.text
    assert "role_not_delegable" in response.json()["rows"][0]["conflicts"]


@pytest.mark.postgres
@pytest.mark.parametrize("engine", ["fresh"], indirect=True)
def test_role_change_serializes_with_personnel_export(staff, engine, monkeypatch):
    from bod_core.access.repository import AccessRepository
    from bod_school.routes import personnel
    from sqlalchemy.exc import OperationalError

    hr, values, _ = staff
    query = dict(organization_id=values["organization_id"], as_of=values["valid_from"])
    post(hr, "school/personnel/employments", command(**values))
    preview = hr.get(BASE + "/summary", params=query).json()
    payload = query | dict(expected_revision=preview["revision"])
    checked = personnel.checked_summary
    calls = []

    def during_export(repo, request):
        with Session(engine) as concurrent:
            concurrent.execute(text("SET LOCAL lock_timeout='250ms'"))
            with pytest.raises(OperationalError) as caught:
                AccessRepository(concurrent).lock_management()
            assert caught.value.orig.sqlstate == "55P03"
            concurrent.rollback()
        calls.append(request.expected_revision)
        return checked(repo, request)

    monkeypatch.setattr(personnel, "checked_summary", during_export)
    url = BASE + "/summary/export"
    assert hr.post(url, json=payload).json() == preview
    with Session(engine) as db:
        AccessRepository(db).lock_management()
        db.delete(db.get(RolePermission, ("personnel_officer", "personnel.export")))
        db.commit()
    assert hr.post(url, json=payload).status_code == 403
    assert calls == [preview["revision"]]


@pytest.mark.parametrize(
    "engine",
    ["sqlite", pytest.param("fresh", marks=pytest.mark.postgres)],
    indirect=True,
)
def test_independent_export_and_period_reconciliation(staff, clients, engine):
    hr, values, site = staff
    exporter = clients("personnel_exporter", {"personnel.export"})
    reader = clients("personnel_reader", {"personnel.read"})
    original = post(hr, "school/personnel/employments", command(**values))
    post(
        hr,
        "school/personnel/employments",
        command(
            **(
                values
                | dict(
                    reference="second",
                    workplace_id=site,
                    valid_from="2026-10-01",
                    valid_to="2026-11-01",
                )
            )
        ),
    )
    url = BASE + "/summary"
    day = dict(organization_id=values["organization_id"], as_of=values["valid_from"])
    assert exporter.get(url, params=day).status_code == 403
    assert reader.get(url + "/export-preview", params=day).status_code == 403
    token = exporter.get(url + "/export-preview", params=day).json()
    assert set(token) == {"revision", *day}
    export = day | dict(expected_revision=token["revision"])
    assert (
        exporter.post(url + "/export", json=export).json()
        == reader.get(url, params=day).json()
    )
    period = url + "/period"
    query = dict(
        organization_id=values["organization_id"],
        valid_from="2026-08-01",
        valid_to="2026-12-01",
    )
    assert exporter.get(period, params=query).status_code == 403
    assert (
        reader.get(
            period, params=query | dict(valid_to=query["valid_from"])
        ).status_code
        == 422
    )
    result = reader.get(period, params=query)
    assert result.status_code == 200, result.text
    preview = result.json()
    periods = preview["periods"]
    assert [row["organization"]["relationships"] for row in periods] == [0, 1, 2, 1]
    assert [row["organization"]["people"] for row in periods] == [0, 1, 1, 1]

    def compare(rows, client=reader):
        return client.post(
            period + "/compare",
            json=query | dict(expected_revision=preview["revision"], periods=rows),
        )

    assert compare(periods, exporter).status_code == 403
    assert compare(periods).json() == dict(matches=True, differences=[])
    assert compare(periods + [periods[-1]]).status_code == 422
    assert compare([periods[0] | dict(valid_from="2026-07-31")]).status_code == 422
    assert compare(periods[1:]).json()["differences"][0]["missing_period"]
    gap = compare(
        [*periods[:2], periods[2] | dict(valid_from="2026-10-02"), periods[3]]
    ).json()
    assert gap["differences"] == [
        dict(
            valid_from="2026-10-01",
            valid_to="2026-10-02",
            missing_period=True,
            differences=None,
        )
    ]
    alternative = periods[2] | dict(
        organization=periods[2]["organization"]
        | dict(amounts={"hours_per_week": "0.5"}),
        workplaces=periods[1]["workplaces"],
    )
    mismatch = compare([*periods[:2], alternative, periods[3]]).json()
    assert not mismatch["matches"]
    diff = mismatch["differences"][0]["differences"]
    assert diff["organization_fields"] == ["amounts"] and diff[
        "missing_workplaces"
    ] == [site]
    # One external interval may span several internal changes.
    single = periods[1] | dict(valid_to=query["valid_to"])
    changed = compare([periods[0], single]).json()["differences"]
    assert [(row["valid_from"], row["valid_to"]) for row in changed] == [
        ("2026-10-01", "2026-11-01")
    ]
    post(
        hr,
        "school/personnel/employments",
        command(
            **values,
            corrects_id=original["id"],
            expected_revision=original["revision"],
            correction_reason="Oprava zdroje",
        ),
    )
    assert compare(periods).status_code == 409
    assert exporter.post(url + "/export", json=export).status_code == 409
    with Session(engine) as db:
        db.delete(db.get(RolePermission, ("personnel_exporter", "personnel.export")))
        db.commit()
    assert exporter.get(url + "/export-preview", params=day).status_code == 403


@pytest.mark.parametrize(
    "engine",
    ["sqlite", pytest.param("fresh", marks=pytest.mark.postgres)],
    indirect=True,
)
def test_migration_impact_counts_only_current_teacher_contracts(staff, engine, teacher):
    from datetime import date

    from bod_school.models import SchoolPersonRole
    from server.scripts.personnel_impact import impact

    hr, values, workplace = staff
    as_of = date.fromisoformat(values["valid_from"])
    with Session(engine) as db:
        db.add(SchoolPersonRole(person_id=UUID(values["person_id"]), role="teacher"))
        db.commit()
        original = impact(db, as_of)
        assert original["active_teachers"] == 2
        assert original["teachers_without_account"] == 1
        assert original["estimated_minutes_for_unmatched_teachers"] is None
        assert original["teachers_without_current_employment"] == 2
    saved = post(hr, "school/personnel/employments", command(**values))
    post(
        hr,
        "school/personnel/employments",
        command(
            **(
                values
                | dict(reference="other", workplace_id=workplace, teaching_periods=0)
            )
        ),
    )
    post(
        hr,
        "school/personnel/employments",
        command(
            **(
                values
                | dict(
                    teaching_periods=0,
                    corrects_id=saved["id"],
                    expected_revision=saved["revision"],
                    correction_reason="Oprava rozsahu výuky",
                )
            )
        ),
    )
    with Session(engine) as db:
        now = impact(db, as_of, 7)
        assert now["current_relationships"] == 2
        assert now["teachers_with_current_employment"] == 1
        assert now["employed_teachers_without_teaching_periods"] == 1
        assert now["estimated_minutes_for_unmatched_teachers"] == 7
        assert values["person_id"] not in str(now)
        assert (
            impact(db, date.fromisoformat(values["valid_to"]))[
                "teachers_without_current_employment"
            ]
            == 2
        )
