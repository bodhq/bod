"""Filtered group previews and atomic roster mutations through the public API."""

from datetime import date
from uuid import UUID, uuid4

import pytest
from bod_core.access.models import UserRole
from bod_core.audit.models import AuditEvent
from bod_core.people.models import Person
from bod_core.security import DUMMY_PASSWORD_HASH
from bod_core.users.models import User
from bod_school.models import ClassEnrollments
from sqlmodel import Session, select

from tests.api.factories.timetable import publish, setup_plan
from tests.api.support.http import post

BASE = "/api/v1/school"
DAY = "2026-10-01"


def new_group(year, name="Výběr", **values):
    return dict(
        school_year_id=year["id"], name=name, membership_mode="explicit", **values
    )


def populate_url(group):
    return f"{BASE}/teaching-groups/{group['id']}/memberships/from-filter"


def preview(api, group, **filters):
    response = api.get(
        f"{BASE}/teaching-groups/{group['id']}/candidates",
        params={"on_date": DAY, **filters},
    )
    assert response.status_code == 200, response.text
    return response.json()


def snapshot(engine):
    with Session(engine) as db:
        return {event.id for event in db.exec(select(AuditEvent)).all()}


@pytest.fixture
def school(api, engine, student):
    policy = next(
        item
        for item in api.get("/api/v1/admin/data-policies").json()
        if item["dataset"] == "users.gender"
    )
    response = api.put(
        "/api/v1/admin/data-policies/users.gender",
        json={
            "command_id": str(uuid4()),
            "expected_revision": policy["revision"],
            "purpose": "Testovani vyberu syntetickych zaku",
            "lawful_basis": "Izolovana testovaci data",
            "source": "Testovaci fixture",
            "recipients": ["test runner"],
            "retention_rule": "Odstraneni po testu",
        },
    )
    assert response.status_code == 200, response.text
    year = post(
        api,
        "school/school-years",
        dict(name="2026/27", starts_on="2026-09-01", ends_on="2027-07-01"),
    )
    classes = [
        post(api, "school/classes", dict(school_year_id=year["id"], name=name))
        for name in ("1.A", "1.B")
    ]
    field = post(api, "school/study-fields", dict(code="IT", name="Informatika"))
    spec = post(
        api,
        "school/specializations",
        dict(code="WEB", name="Web", study_field_id=field["id"]),
    )
    pupils = {}
    with Session(engine) as db:
        for index, (key, gender, class_index) in enumerate(
            [
                ("female_a", "female", 0),
                ("female_b", "female", 1),
                ("male", "male", 0),
                ("other", "other", 0),
                ("unknown", None, 0),
                ("expired", "female", 0),
                ("future", "female", 0),
                ("inactive", "female", 0),
                ("no_catalogs", "female", 0),
            ]
        ):
            pupil = User(
                username=key,
                first_name="Žaneta",
                last_name=f"Novák{index}",
                gender=gender,
                is_active=key != "inactive",
                hashed_password=DUMMY_PASSWORD_HASH,
            )
            db.add(pupil)
            db.flush()
            if key == "inactive":
                person = db.get(Person, pupil.person_id)
                person.is_active = False
                db.add(person)
            db.add(UserRole(user_id=pupil.id, role_code="student"))
            db.add(
                ClassEnrollments(
                    student_id=pupil.id,
                    class_id=UUID(classes[class_index]["id"]),
                    study_field_id=None if key == "no_catalogs" else UUID(field["id"]),
                    specialization_id=None
                    if key == "no_catalogs"
                    else UUID(spec["id"]),
                    valid_from=date(2027, 1, 1)
                    if key == "future"
                    else date(2026, 9, 1),
                    valid_to=date(2026, 10, 1)
                    if key == "expired"
                    else date(2027, 7, 1),
                )
            )
            pupils[key] = str(pupil.id)
        db.commit()
    group = post(api, "school/teaching-groups", new_group(year))
    return dict(
        year=year, classes=classes, field=field, spec=spec, pupils=pupils, group=group
    )


@pytest.mark.parametrize(
    "gender,keys",
    [
        ("female", ["female_a", "female_b", "no_catalogs"]),
        ("male", ["male"]),
        ("other", ["other"]),
    ],
)
def test_gender_filters_candidates_and_is_returned(api, school, gender, keys):
    rows = preview(api, school["group"], gender=gender)
    assert [row["student_id"] for row in rows] == [
        school["pupils"][key] for key in keys
    ]
    assert all(row["gender"] == gender for row in rows)
    all_rows = preview(api, school["group"])
    assert len(all_rows) == 6
    assert (
        next(row for row in all_rows if row["username"] == "unknown")["gender"] is None
    )


def test_all_filters_combine_before_pagination(api, school):
    filters = dict(
        gender="female",
        q="zaneta novak",
        study_field_id=school["field"]["id"],
        specialization_id=school["spec"]["id"],
        offset=1,
        limit=1,
    )
    rows = preview(api, school["group"], **filters)
    assert [row["student_id"] for row in rows] == [school["pupils"]["female_b"]]
    rows = preview(
        api,
        school["group"],
        **(filters | dict(class_id=school["classes"][0]["id"], offset=0)),
    )
    assert [row["student_id"] for row in rows] == [school["pupils"]["female_a"]]


def test_create_from_filter_matches_preview_and_audits_each_record(api, engine, school):
    filters = dict(
        on_date=DAY,
        gender="female",
        q="zaneta novak",
        study_field_id=school["field"]["id"],
        specialization_id=school["spec"]["id"],
    )
    expected = preview(api, school["group"], **filters)
    before = snapshot(engine)
    response = api.post(
        f"{BASE}/teaching-groups/from-filter",
        json=dict(group=new_group(school["year"], "Dívky"), filters=filters),
    )
    assert response.status_code == 201, response.text
    result = response.json()
    assert [row["student_id"] for row in result["memberships"]] == [
        row["student_id"] for row in expected
    ]
    assert len({row["class_id"] for row in expected}) == 2
    assert result["skipped_student_ids"] == []
    for row in result["memberships"]:
        assert row["group_id"] == result["group"]["id"]
        assert row["valid_from"] == DAY
        assert row["valid_to"] == "2027-07-01"
        assert row["origin"] == "manual"
        assert row["created_by"] == str(api.actor_id)
    with Session(engine) as db:
        events = [
            event
            for event in db.exec(select(AuditEvent)).all()
            if event.id not in before
        ]
        assert len(events) == 3
        assert {event.entity_id for event in events} == {
            result["group"]["id"],
            *[row["id"] for row in result["memberships"]],
        }
        assert all(event.actor_user_id == api.actor_id for event in events)


def test_population_skips_members_and_repeated_request_adds_nothing(
    api, engine, school
):
    url = populate_url(school["group"])
    payload = dict(filters=dict(on_date=DAY, gender="female"), valid_to="2027-01-01")
    first = api.post(url, json=payload)
    assert first.status_code == 200, first.text
    assert len(first.json()["memberships"]) == 3
    assert {row["valid_to"] for row in first.json()["memberships"]} == {"2027-01-01"}
    before = snapshot(engine)
    repeated = api.post(url, json=payload)
    assert repeated.status_code == 200, repeated.text
    assert repeated.json()["memberships"] == []
    assert set(repeated.json()["skipped_student_ids"]) == {
        row["student_id"] for row in first.json()["memberships"]
    }
    assert snapshot(engine) == before
    assert preview(api, school["group"], gender="female", exclude_members=True) == []
    payload["filters"]["exclude_members"] = True
    excluded = api.post(url, json=payload)
    assert excluded.status_code == 200, excluded.text
    assert (
        excluded.json()["memberships"] == excluded.json()["skipped_student_ids"] == []
    )


def test_bulk_population_includes_candidates_beyond_preview_limit(api, engine, school):
    with Session(engine) as db:
        for index in range(103):
            pupil = User(
                username=f"bulk{index:03}",
                hashed_password=DUMMY_PASSWORD_HASH,
                gender="female",
            )
            db.add(pupil)
            db.flush()
            db.add(UserRole(user_id=pupil.id, role_code="student"))
            db.add(
                ClassEnrollments(
                    student_id=pupil.id,
                    class_id=UUID(school["classes"][0]["id"]),
                    valid_from=date(2026, 9, 1),
                    valid_to=date(2027, 7, 1),
                )
            )
        db.commit()
    filters = dict(on_date=DAY, q="bulk", gender="female")
    assert len(preview(api, school["group"], **filters)) == 50
    response = api.post(populate_url(school["group"]), json=dict(filters=filters))
    assert response.status_code == 200, response.text
    assert len(response.json()["memberships"]) == 103
    assert len({row["student_id"] for row in response.json()["memberships"]}) == 103


def test_future_membership_conflict_rolls_back_whole_batch_and_audit(
    api, engine, school
):
    existing = post(
        api,
        "school/teaching-group-memberships",
        dict(
            group_id=school["group"]["id"],
            student_id=school["pupils"]["female_b"],
            valid_from="2027-01-01",
        ),
    )
    before = snapshot(engine)
    response = api.post(
        populate_url(school["group"]),
        json=dict(filters=dict(on_date=DAY, gender="female")),
    )
    assert response.status_code == 409, response.text
    assert api.get(f"{BASE}/teaching-group-memberships").json() == [existing]
    assert snapshot(engine) == before


def test_create_rolls_back_group_memberships_and_audit_if_record_role_was_removed(
    api, engine, school
):
    with Session(engine) as db:
        role = db.get(UserRole, (UUID(school["pupils"]["female_b"]), "student"))
        db.delete(role)
        from bod_school.models import SchoolPersonRole

        db.delete(
            db.get(SchoolPersonRole, (UUID(school["pupils"]["female_b"]), "student"))
        )
        db.commit()
    before = snapshot(engine)
    response = api.post(
        f"{BASE}/teaching-groups/from-filter",
        json=dict(
            group=new_group(school["year"], "Chybná"),
            filters=dict(on_date=DAY, gender="female"),
        ),
    )
    assert response.status_code == 422, response.text
    assert api.get(f"{BASE}/teaching-groups").json() == [school["group"]]
    assert api.get(f"{BASE}/teaching-group-memberships").json() == []
    assert snapshot(engine) == before


@pytest.mark.parametrize("create", [False, True])
@pytest.mark.parametrize(
    "invalid",
    [
        dict(gender="invalid"),
        dict(on_date="2027-07-01"),
        dict(on_date="2026-08-31"),
        dict(q="x" * 101),
        dict(limit=10),
        dict(offset=1),
        dict(exclude_members="true"),
        dict(exclude_members=1),
    ],
)
def test_filtered_mutations_reject_invalid_filters(api, school, create, invalid):
    payload = dict(filters=dict(on_date=DAY) | invalid)
    url = populate_url(school["group"])
    if create:
        url = f"{BASE}/teaching-groups/from-filter"
        payload["group"] = new_group(school["year"], "Chybná")
    response = api.post(url, json=payload)
    assert response.status_code == 422, response.text
    assert api.get(f"{BASE}/teaching-groups").json() == [school["group"]]
    assert api.get(f"{BASE}/teaching-group-memberships").json() == []


@pytest.mark.parametrize("end", [DAY, "2026-09-01", "2027-07-02"])
def test_population_rejects_invalid_interval(api, school, end):
    response = api.post(
        populate_url(school["group"]),
        json=dict(
            filters=dict(on_date=DAY),
            valid_to=end,
        ),
    )
    assert response.status_code == 422, response.text
    assert api.get(f"{BASE}/teaching-group-memberships").json() == []


def test_empty_selection_does_not_create_group(api, engine, school):
    before = snapshot(engine)
    response = api.post(
        f"{BASE}/teaching-groups/from-filter",
        json=dict(
            group=new_group(school["year"], "Prázdná"),
            filters=dict(on_date=DAY, q="nenalezeno"),
        ),
    )
    assert response.status_code == 422, response.text
    assert api.get(f"{BASE}/teaching-groups").json() == [school["group"]]
    assert snapshot(engine) == before


def test_division_population_respects_source_and_enrollment_end(api, engine, school):
    division = post(
        api,
        "school/group-divisions",
        dict(
            class_id=school["classes"][0]["id"],
            name="Dělení",
            method="manual",
            effective_from=DAY,
        ),
    )
    group = post(
        api,
        "school/teaching-groups",
        new_group(
            school["year"],
            "Dělená",
            division_id=division["id"],
            position=1,
        ),
    )
    with Session(engine) as db:
        enrollment = db.exec(
            select(ClassEnrollments).where(
                ClassEnrollments.student_id == UUID(school["pupils"]["female_a"])
            )
        ).one()
        enrollment.valid_to = date(2026, 12, 1)
        db.commit()
    assert (
        preview(api, group, gender="female", class_id=school["classes"][1]["id"]) == []
    )
    assert (
        api.get(
            f"{BASE}/teaching-groups/{group['id']}/candidates",
            params=dict(
                on_date="2026-09-30",
            ),
        ).status_code
        == 422
    )
    response = api.post(
        populate_url(group), json=dict(filters=dict(on_date=DAY, gender="female"))
    )
    assert response.status_code == 200, response.text
    rows = response.json()["memberships"]
    assert {row["student_id"] for row in rows} == {
        school["pupils"]["female_a"],
        school["pupils"]["no_catalogs"],
    }
    assert (
        next(row for row in rows if row["student_id"] == school["pupils"]["female_a"])[
            "valid_to"
        ]
        == "2026-12-01"
    )


def test_derived_groups_cannot_be_populated_or_created_from_filter(api, school):
    data = dict(
        school_year_id=school["year"]["id"],
        name="Celá třída",
        membership_mode="class_enrollment",
        source_class_id=school["classes"][0]["id"],
    )
    response = api.post(
        f"{BASE}/teaching-groups/from-filter",
        json=dict(
            group=data,
            filters=dict(on_date=DAY),
        ),
    )
    assert response.status_code == 422, response.text
    group = post(api, "school/teaching-groups", data)
    assert len(preview(api, group)) == 5
    response = api.post(populate_url(group), json=dict(filters=dict(on_date=DAY)))
    assert response.status_code == 422, response.text


def test_filtered_actions_require_school_management(api, student, school):
    assert (
        student.get(
            f"{BASE}/teaching-groups/{school['group']['id']}/candidates",
            params=dict(on_date=DAY, gender="female"),
        ).status_code
        == 403
    )
    assert (
        student.post(
            populate_url(school["group"]), json=dict(filters=dict(on_date=DAY))
        ).status_code
        == 403
    )
    assert (
        student.post(
            f"{BASE}/teaching-groups/from-filter",
            json=dict(
                group=new_group(school["year"], "Zakázaná"),
                filters=dict(on_date=DAY),
            ),
        ).status_code
        == 403
    )
    assert (
        api.post(
            f"{BASE}/teaching-groups/{uuid4()}/memberships/from-filter",
            json=dict(filters=dict(on_date=DAY)),
        ).status_code
        == 404
    )
    assert (
        api.get(
            f"{BASE}/teaching-groups/{school['group']['id']}/candidates",
            params=dict(on_date=DAY, gender="invalid"),
        ).status_code
        == 422
    )


def test_population_protects_published_room_capacity(
    api, teacher, student, clients, engine
):
    data = setup_plan(api, teacher, student)
    group = post(api, "school/teaching-groups", new_group(data["year"], "Cvičení"))
    post(
        api,
        "school/teaching-group-memberships",
        dict(
            group_id=group["id"],
            student_id=str(student.actor_id),
            valid_from="2026-09-01",
        ),
    )
    assert (
        api.patch(
            f"/api/v1/timetable/teaching-assignments/{data['assignment']['id']}",
            json=dict(group_id=group["id"]),
        ).status_code
        == 200
    )
    newcomer = clients("student")
    post(
        api,
        "school/class-enrollments",
        dict(
            student_id=str(newcomer.actor_id),
            class_id=data["cls"]["id"],
            valid_from="2026-09-01",
        ),
    )
    post(api, "rooms/room-types", dict(code="LAB", name="Laboratoř"))
    room = post(api, "rooms", dict(code="LAB1", room_type_code="LAB", capacity=1))
    for entry in data["entries"]:
        response = api.patch(
            f"/api/v1/timetable/timetable-entries/{entry['id']}",
            json=dict(expected_state=entry, room_id=room["id"]),
        )
        assert response.status_code == 200, response.text
    publish(api, data)
    memberships = api.get(f"{BASE}/teaching-group-memberships").json()
    before = snapshot(engine)
    response = api.post(
        populate_url(group), json=dict(filters=dict(on_date="2026-12-07"))
    )
    assert response.status_code == 422, response.text
    assert api.get(f"{BASE}/teaching-group-memberships").json() == memberships
    assert snapshot(engine) == before
