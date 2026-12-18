from uuid import uuid4

from bod_core.users.models import User
from sqlmodel import Session

from tests.api.factories.timetable import setup_plan


def set_name(engine, user_id, first, last):
    with Session(engine) as db:
        user = db.get(User, user_id)
        user.first_name = first
        user.last_name = last
        db.add(user)
        db.commit()


def test_registry_reconciliation_links_student_and_preserves_school_memberships(
    api, teacher, student, engine
):
    data = setup_plan(api, teacher, student)
    set_name(engine, student.actor_id, "Anna", "Nová")
    base = "/api/v1/registry/reconciliation"
    request = {"account_ids": [str(student.actor_id)]}
    assert student.post(base + "/preview", json=request).status_code == 403
    preview = api.post(base + "/preview", json=request)
    assert preview.status_code == 200, preview.text
    assert preview.json()["confirmation_available"] is True
    assert preview.json()["entries"][0]["status"] == "ready"
    command = request | {
        "command_id": str(uuid4()),
        "expected_preview_revision": preview.json()["preview_revision"],
        "reason": "Převod existujícího účtu",
    }
    result = api.post(base + "/confirm", json=command)
    assert result.status_code == 201, result.text
    identity = result.json()["students"][0]["registry_student_id"]
    assert api.post(base + "/confirm", json=command).json() == result.json()
    linked = api.get(base + "/accounts", params={"linked": True}).json()
    assert any(row["registry_student_id"] == identity for row in linked)
    again = api.post(base + "/preview", json=request).json()
    assert again["entries"][0]["status"] == "already_linked"
    assert again["confirmation_available"] is False
    assert (
        api.post(
            base + "/confirm",
            json=command | {"command_id": str(uuid4())},
        ).status_code
        == 409
    )
    context = api.post(base + "/school-context", json=request)
    assert context.status_code == 200, context.text
    assert context.json()["class_enrollments"][0]["target_id"] == data["cls"]["id"]


def test_registry_preview_detects_duplicate_names_and_missing_or_wrong_accounts(
    api, teacher, student, clients, engine
):
    other = clients("student")
    set_name(engine, student.actor_id, "Anna", "Nová")
    set_name(engine, other.actor_id, " anna ", "NOVÁ")
    base = "/api/v1/registry/reconciliation"
    ids = [str(student.actor_id), str(other.actor_id), str(teacher.actor_id)]
    preview = api.post(base + "/preview", json={"account_ids": ids})
    assert preview.status_code == 200, preview.text
    assert [entry["status"] for entry in preview.json()["entries"]] == [
        "duplicate_account_name",
        "duplicate_account_name",
        "not_student",
    ]
    assert preview.json()["confirmation_available"] is False
    assert (
        api.post(base + "/preview", json={"account_ids": ids[:1] * 2}).status_code
        == 422
    )
    assert (
        api.post(base + "/preview", json={"account_ids": [str(uuid4())]}).status_code
        == 422
    )
