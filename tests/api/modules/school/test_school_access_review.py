from datetime import timedelta
from uuid import UUID, uuid4

import pytest
from bod_communication.models import CommunicationTeam, CommunicationTeamMember
from bod_core.media.models import MediaFile
from bod_core.users.models import User, utcnow
from sqlmodel import Session, SQLModel

from tests.api.factories.authorization import grant_read
from tests.api.factories.registry import register
from tests.api.support.http import post


def new_student(api):
    return post(
        api,
        "registry/students",
        dict(first_name="Dana", last_name="Nová", command_id=str(uuid4())),
    )


@pytest.mark.postgres
def test_repair_other_connection_and_history(api, student, engine):
    first = register(api, student)
    target = new_student(api)
    third = new_student(api)
    path = "/api/v1/registry/students/" + first["id"]
    unlink = api.post(
        path + "/account",
        json=dict(
            linked_user_id=None,
            reason="Kontrola",
            expected_revision=first["revision"],
            command_id=str(uuid4()),
        ),
    )
    assert unlink.json()["link_state"] == "unconfirmed"
    post(
        api,
        "communication/conversations",
        dict(
            kind="direct", member_ids=[str(student.actor_id)], command_id=str(uuid4())
        ),
    )
    with Session(engine) as db:
        team = CommunicationTeam(
            kind="project", created_by=api.actor_id, name="Projekt"
        )
        db.add(team)
        db.flush()
        db.add(CommunicationTeamMember(user_id=student.actor_id, team_id=team.id))
        db.add(
            MediaFile(
                uploaded_by=student.actor_id,
                storage_key=uuid4().hex,
                filename="sample.pdf",
                content_type="application/pdf",
                size_bytes=7,
                sha256="0" * 64,
                expires_at=utcnow() + timedelta(days=1),
            )
        )
        db.commit()
    repair = path + "/account-repair/"
    request = dict(target_person_id=target["person_id"], reason="Kontrola")
    blocked = api.post(repair + "preview", json=request).json()
    assert blocked["account_history"] == dict(
        active_teams=1, direct_conversations=1, authored_messages=0, uploaded_files=1
    )
    assert blocked["issue_separate_account"]
    denied = api.post(
        repair + "confirm",
        json=request
        | dict(command_id=str(uuid4()), expected_revision=blocked["preview_revision"]),
    )
    assert "registry_different_person_requires_separate_account" in denied.text
    request.update(same_person_confirmed=True)
    plan = api.post(repair + "preview", json=request).json()
    assert plan["confirmation_available"]
    with engine.begin() as other:
        table = SQLModel.metadata.tables["registry_students"]
        other.execute(
            table.update()
            .where(table.c.id == UUID(third["id"]))
            .values(linked_user_id=student.actor_id)
        )
    response = api.post(
        repair + "confirm",
        json=request
        | dict(command_id=str(uuid4()), expected_revision=plan["preview_revision"]),
    )
    assert response.status_code == 409 and "stale_revision" in response.text
    assert student.get("/api/v1/auth/me").status_code == 200
    assert api.get(path).json()["link_state"] == "conflict"
    assert (
        api.get("/api/v1/registry/students/" + target["id"]).json()["link_state"]
        == "missing"
    )


def test_link_counts(api, clients, engine):
    users = [clients("student") for _ in range(3)]
    first, second, third = [register(api, user) for user in users]
    new_student(api)
    with engine.begin() as other:
        table = SQLModel.metadata.tables["registry_students"]
        other.execute(
            table.update()
            .where(table.c.id == UUID(second["id"]))
            .values(linked_user_id=None)
        )
        other.execute(
            table.update()
            .where(table.c.id == UUID(third["id"]))
            .values(linked_user_id=api.actor_id)
        )
    path = "/api/v1/registry/students"
    assert users[0].get(path, params={"link_state": "conflict"}).status_code == 403
    for state in ("confirmed", "unconfirmed", "missing", "conflict"):
        response = api.get(path, params=dict(q="Dana", link_state=state, limit=1))
        assert response.headers["X-Total-Count"] == "1"
        assert response.json()[0]["link_state"] == state
        assert all(
            response.headers["X-Link-" + key] == "1"
            for key in ("confirmed", "unconfirmed", "missing", "conflict")
        )
    empty = api.get(path, params=dict(q="Nesouhlasí", limit=1))
    assert empty.headers["X-Link-Confirmed"] == "0"


def test_review_grants(api, clients, engine):
    parent = clients("parent")
    children = [clients("student") for _ in range(2)]
    for child in children:
        post(
            api,
            "school/parent-students",
            dict(parent_id=str(parent.actor_id), student_id=str(child.actor_id)),
        )
        grant_read(api, parent, child)
    with engine.begin() as db:
        db.execute(
            SQLModel.metadata.tables["parent_access_grants"]
            .update()
            .values(legacy=True)
        )
    path = "/api/v1/school/parent-access-grants"
    params = dict(review_required=True, limit=1)
    assert parent.get(path, params=params).status_code == 403
    page = api.get(path, params=params)
    assert page.headers["X-Total-Count"] == "2" and len(page.json()) == 1
    grant_read(api, parent, children[0])
    page = api.get(path, params=params)
    grant = page.json()[0]
    assert page.headers["X-Total-Count"] == "1"
    assert grant["student_id"] == str(children[1].actor_id)
    revoke = api.post(
        path + "/" + grant["id"] + "/revoke",
        json=dict(
            expected_revision=grant["revision"],
            command_id=str(uuid4()),
            reason="Revize",
        ),
    )
    assert revoke.status_code == 200, revoke.text
    assert api.get(path, params=params).headers["X-Total-Count"] == "0"


def test_invitation_targets_and_profile(api, clients, engine, monkeypatch):
    from bod_core.config import settings
    from cryptography.fernet import Fernet
    from pydantic import SecretStr

    monkeypatch.setattr(
        settings, "credential_encryption_key", SecretStr(Fernet.generate_key().decode())
    )
    monkeypatch.setattr(settings, "smtp_host", "localhost")
    monkeypatch.setattr(settings, "smtp_sender", "test@example.org")
    people = [
        post(
            api,
            "people",
            dict(
                first_name="Dana",
                last_name="Nová",
                email=address,
                command_id=str(uuid4()),
            ),
        )
        for address in ("alpha@example.org", "beta@example.org")
    ]
    items = [
        dict(
            person_id=person["id"], username="student" + str(i), delivery_method="email"
        )
        for i, person in enumerate(people)
    ]
    items[1]["email"] = "gamma@example.org"
    path = "/api/v1/accounts/issue"
    plan = api.post(path + "-preview", json={"people": items}).json()
    assert plan["confirmation_available"], plan
    assert [row["masked_target"] for row in plan["rows"]] == [
        "a***@example.org",
        "g***@example.org",
    ]
    assert [row["address_source"] for row in plan["rows"]] == ["person", "request"]
    assert "alpha@" not in str(plan)
    row = api.post(
        path + "-preview", json={"people": [items[0] | dict(delivery_method="handoff")]}
    ).json()["rows"][0]
    assert row["masked_target"] is None and row["address_source"] is None
    items[1]["email"] = "changed@example.org"
    assert (
        api.post(
            path,
            json=dict(
                people=items,
                expected_revision=plan["revision"],
                command_id=str(uuid4()),
            ),
        ).status_code
        == 409
    )
    user = clients("reader", {"profile.self.read"})
    assert user.post(path + "-preview", json={"people": items}).status_code == 403
    with Session(engine) as db:
        account = db.get(User, user.actor_id)
        account.email = "verified@example.org"
        db.add(account)
        db.flush()
        account.email_verified_at = utcnow()
        db.add(account)
        db.commit()
    person_path = "/api/v1/people/" + str(user.actor_id)
    person = api.get(person_path).json()
    changed = api.put(
        person_path,
        json=dict(
            first_name="Dana",
            last_name="Nová",
            email="school@example.org",
            expected_revision=person["revision"],
            command_id=str(uuid4()),
        ),
    )
    assert changed.status_code == 200
    me = user.get("/api/v1/auth/me").json()
    assert me["email"] == "verified@example.org"
    assert me["profile_sources"]["login_email_verified"]
    assert me["profile_sources"]["school_first_name"] == "Dana"
    assert me["profile_sources"]["editable_fields"] == []
    from bod_core.auth.routes import identity

    recipients = []
    monkeypatch.setattr(
        identity,
        "issue",
        lambda repo, account, purpose: recipients.append(account.email),
    )
    for address in ("school@example.org", "verified@example.org"):
        response = api.post(
            "/api/v1/auth/password-reset/requests", json=dict(email=address)
        )
        assert response.status_code == 202, response.text
    assert recipients == ["verified@example.org"]


def test_midweek_move_preserves_classbook_and_warns_about_substitution(
    api, teacher, student, clients
):
    from tests.api.factories.timetable import publish, setup_plan

    data = setup_plan(api, teacher, student)
    target = post(
        api, "school/classes", dict(name="1.B", school_year_id=data["year"]["id"])
    )
    publish(api, data)
    first = post(
        teacher,
        "timetable/materialize",
        dict(timetable_entry_id=data["entries"][0]["id"], scheduled_date="2026-09-01"),
    )
    post(
        teacher,
        "classbook/lessons",
        dict(
            lesson_occurrence_id=first["id"],
            group_id=data["group"]["id"],
            subject_id=data["subject"]["id"],
            actual_teacher_id=str(teacher.actor_id),
            starts_at="2026-09-01T08:00:00+02:00",
            ends_at="2026-09-01T08:45:00+02:00",
            topic="Rovnice",
        ),
    )
    snapshot = api.get("/api/v1/classbook/classbook-participants").json()
    assert snapshot[0]["student_id"] == str(student.actor_id)
    future = post(
        api,
        "timetable/lesson-occurrences",
        dict(timetable_entry_id=data["entries"][0]["id"], scheduled_date="2026-09-08"),
    )
    replacement = clients("teacher")
    change = post(
        api,
        "timetable/lesson-changes",
        dict(
            lesson_occurrence_id=future["id"],
            change_type="modified",
            replacement_teacher_id=str(replacement.actor_id),
        ),
    )
    path = "/api/v1/school/class-enrollments/bulk-"
    request = dict(
        school_year_id=data["year"]["id"],
        effective_on="2026-09-02",
        transfers=[
            dict(student_id=str(student.actor_id), target_class_id=target["id"])
        ],
    )
    preview = api.post(path + "preview", json=request).json()
    impact_path = "/api/v1/timetable/enrollment-teaching-impact"
    payload = request | dict(
        date_from="2026-09-02",
        date_to="2026-09-09",
        expected_preview_revision=preview["preview_revision"],
    )
    assert student.post(impact_path, json=payload).status_code == 403
    result = api.post(impact_path, json=payload)
    assert result.status_code == 200, result.text
    impact = result.json()
    assert impact["substitution_count"] == 1 and impact["total"] == 1
    assert impact["lessons"][0]["change_id"] == change["id"]
    assert impact["lessons"][0]["replacement_teacher_id"] == str(replacement.actor_id)
    assert (
        impact["warnings"] == ["existing_substitution"]
        and not impact["blocking_reasons"]
    )
    assert data["group"]["id"] in impact["affected_group_ids"]
    confirm = api.post(
        path + "confirm",
        json=request
        | dict(command_id=str(uuid4()), expected_revision=preview["preview_revision"]),
    )
    assert confirm.status_code == 200, confirm.text
    assert api.get("/api/v1/classbook/classbook-participants").json() == snapshot
    assert api.get("/api/v1/timetable/lesson-changes").json()[0]["id"] == change["id"]
    new = api.post(path + "preview", json=request).json()
    blocked = api.post(
        impact_path,
        json=payload | dict(expected_preview_revision=new["preview_revision"]),
    ).json()
    assert "already_in_target_class" in blocked["blocking_reasons"]
