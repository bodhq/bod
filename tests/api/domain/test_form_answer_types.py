import csv
from datetime import UTC, datetime, timedelta
from io import StringIO
from uuid import uuid4

import pytest
from bod_core.access.repository import AccessError
from bod_forms.fields import FormField, validate_fields, validate_submitted_answers

from .test_er_workflows import post


def definition(identity, kind, **values):
    return {"id": identity, "label": identity, "type": kind, **values}


def fields():
    return [
        definition("short", "short_text", min_length=2, max_length=4),
        definition("long", "long_text", max_length=1500, required=False),
        definition("quantity", "number", minimum=0, maximum=10, decimal_places=2),
        definition("day", "date", min_date="2026-01-01", max_date="2026-12-31"),
        definition("rating", "rating", rating_labels=["Špatné", "Dobré", "Výborné"]),
        definition(
            "choices",
            "multiple_choice",
            options=["A", "B", "C"],
            min_choices=2,
            max_choices=2,
        ),
        definition("enabled", "boolean"),
        definition(
            "detail", "text", visible_when=[{"field_id": "enabled", "value": True}]
        ),
    ]


def answers():
    return {
        "short": "text",
        "quantity": 0,
        "day": "2026-12-14",
        "rating": 2,
        "choices": ["A", "B"],
        "enabled": False,
    }


def create_version(author, pupil, definitions=None):
    version = post(
        author,
        "forms",
        {
            "command_id": str(uuid4()),
            "title": "Hodnocení",
            "fields": definitions or fields(),
            "recipient_ids": [str(pupil.actor_id)],
            "due_at": (datetime.now(UTC) + timedelta(days=30)).isoformat(),
            "allow_response_edit": True,
            "allow_response_withdrawal": True,
        },
    )
    path = "/api/v1/forms/versions/" + version["id"]
    response = author.post(
        path + "/publish",
        json={"command_id": str(uuid4()), "expected_revision": version["revision"]},
    )
    assert response.status_code == 200, response.text
    return path, version


@pytest.mark.parametrize(
    "identity,value,reason",
    [
        ("short", "x", "form_answer_text_invalid"),
        ("short", "longer", "form_answer_text_invalid"),
        ("quantity", True, "form_answer_number_invalid"),
        ("quantity", "1", "form_answer_number_invalid"),
        ("quantity", -1, "form_answer_number_range"),
        ("quantity", 0.001, "form_answer_number_precision"),
        ("quantity", None, "form_answer_required"),
        ("quantity", "", "form_answer_required"),
        ("enabled", None, "form_answer_required"),
        ("day", "2026-02-30", "form_answer_date_invalid"),
        ("day", "2027-01-01", "form_answer_date_range"),
        ("day", "20261214", "form_answer_date_invalid"),
        ("rating", 0, "form_answer_rating_invalid"),
        ("rating", True, "form_answer_rating_invalid"),
        ("choices", ["A"], "form_answer_choice_count"),
        ("choices", ["A", "B", "C"], "form_answer_choice_count"),
        ("detail", "skryté", "form_answer_hidden"),
    ],
)
def test_immutable_field_validation(identity, value, reason):
    parsed = [FormField.model_validate(item) for item in fields()]
    validate_fields(parsed)
    immutable = [field.model_dump() for field in parsed]
    validate_submitted_answers(immutable, answers())
    with pytest.raises(AccessError) as error:
        validate_submitted_answers(immutable, answers() | {identity: value})
    assert error.value.reason == reason
    assert error.value.context["path"] == ["answers", identity]
    if reason == "form_answer_required":
        validate_submitted_answers(immutable, {identity: value}, partial=True)
    else:
        with pytest.raises(AccessError) as error:
            validate_submitted_answers(immutable, {identity: value}, partial=True)
        assert error.value.reason == reason


def test_draft_submission_correction_history_export_and_new_version(clients):
    author = clients("forms_author", {"forms.write"})
    pupil = clients("forms_pupil", {"forms.respond"})
    path, version = create_version(author, pupil)
    bad = pupil.put(
        path + "/response-draft",
        json={"command_id": str(uuid4()), "answers": {"quantity": 11}},
    )
    assert bad.status_code == 422, bad.text
    assert bad.json()["error"]["reason"] == "form_answer_number_range"
    draft = pupil.put(
        path + "/response-draft",
        json={"command_id": str(uuid4()), "answers": {"quantity": 0, "enabled": False}},
    )
    assert draft.status_code == 200, draft.text
    assert pupil.get(path + "/response-draft").json()["answers"] == {
        "quantity": 0,
        "enabled": False,
    }
    data = {"command_id": str(uuid4()), "answers": answers()}
    submitted = pupil.post(path + "/responses", json=data)
    assert submitted.status_code == 201, submitted.text
    assert pupil.post(path + "/responses", json=data).json() == submitted.json()
    saved = submitted.json()
    assert pupil.get(path + "/response-draft").json() is None
    response_path = path + "/responses/" + saved["id"]
    invalid = pupil.post(
        response_path + "/change",
        json={
            "command_id": str(uuid4()),
            "expected_revision": saved["revision"],
            "decision": "edit",
            "answers": answers() | {"enabled": True},
        },
    )
    assert invalid.status_code == 422, invalid.text
    assert invalid.json()["error"]["reason"] == "form_answer_required"
    corrected = answers() | {
        "enabled": True,
        "detail": "Výborná výuka",
        "quantity": 1.25,
    }
    changed = pupil.post(
        response_path + "/change",
        json={
            "command_id": str(uuid4()),
            "expected_revision": saved["revision"],
            "decision": "edit",
            "answers": corrected,
        },
    )
    assert changed.status_code == 200, changed.text
    history = author.get(response_path + "/history").json()
    assert history[0]["data"]["answers"] == answers()
    exported = author.get(path + "/export")
    rows = list(csv.DictReader(StringIO(exported.text)))
    assert rows[0]["quantity"] == "1.25"
    assert rows[0]["enabled"] == "True"
    assert rows[0]["detail"] == "Výborná výuka"
    replacement = post(
        author,
        "forms/" + version["form_id"] + "/versions",
        {
            "command_id": str(uuid4()),
            "title": "Hodnocení",
            "fields": [definition("other", "text")],
            "recipient_ids": [str(pupil.actor_id)],
            "due_at": (datetime.now(UTC) + timedelta(days=30)).isoformat(),
        },
    )
    assert replacement["number"] == 2
    assert author.get(path).json()["fields"] == version["fields"]
    assert pupil.get(path + "/responses").json()[0]["answers"] == corrected
    assert (
        clients("outsider", {"forms.respond"}).get(path + "/responses").status_code
        == 403
    )


def test_conditions_cycles_and_hidden_dependencies():
    cyc = [
        definition("a", "boolean", visible_when=[{"field_id": "b", "value": True}]),
        definition("b", "boolean", visible_when=[{"field_id": "a", "value": True}]),
    ]
    with pytest.raises(AccessError) as error:
        validate_fields([FormField.model_validate(field) for field in cyc])
    assert error.value.reason == "form_condition_cycle"
    chained = [
        definition("a", "boolean"),
        definition(
            "b",
            "choice",
            options=["A", "B"],
            visible_when=[{"field_id": "a", "value": True}],
        ),
        definition("c", "text", visible_when=[{"field_id": "b", "value": "A"}]),
    ]
    parsed = [FormField.model_validate(field) for field in chained]
    validate_fields(parsed)
    immutable = [field.model_dump() for field in parsed]
    validate_submitted_answers(immutable, {"a": False})
    validate_submitted_answers(immutable, {"a": True, "b": "B"})
    with pytest.raises(AccessError) as error:
        validate_submitted_answers(immutable, {"a": False, "c": "hidden"}, partial=True)
    assert error.value.reason == "form_answer_hidden"
    with pytest.raises(AccessError) as error:
        validate_submitted_answers(immutable, {"a": True, "b": "A"})
    assert error.value.reason == "form_answer_required"


def upload(client):
    response = client.post(
        "/api/v1/media/uploads",
        content=b"%PDF-1.4\n%%EOF",
        headers={
            "Content-Type": "application/pdf",
            "X-Filename": "answer.pdf",
            "X-Command-ID": str(uuid4()),
        },
    )
    assert response.status_code == 201, response.text
    return response.json()["id"]


def test_file_answers_bind_to_field_and_follow_response_authorization(clients):
    author = clients("file_author", {"forms.write", "profile.self.read"})
    pupil = clients(
        "file_pupil", {"forms.respond", "profile.self.read", "profile.self.update"}
    )
    outsider = clients(
        "file_other", {"forms.respond", "profile.self.read", "profile.self.update"}
    )
    path, _ = create_version(author, pupil, [definition("work", "file", max_files=2)])
    file_id = upload(pupil)
    foreign = upload(outsider)
    invalid = pupil.post(
        path + "/responses",
        json={"command_id": str(uuid4()), "answers": {"work": [foreign]}},
    )
    assert invalid.status_code == 422, invalid.text
    assert invalid.json()["error"]["reason"] == "form_answer_file_unavailable"
    payload = {"command_id": str(uuid4()), "answers": {"work": [file_id]}}
    draft = pupil.put(path + "/response-draft", json=payload)
    assert draft.status_code == 200, draft.text
    file_path = "/api/v1/media/files/" + file_id
    assert pupil.get(file_path).status_code == 200
    assert author.get(file_path).status_code == 403
    submitted = pupil.post(
        path + "/responses", json={**payload, "command_id": str(uuid4())}
    )
    assert submitted.status_code == 201, submitted.text
    saved = submitted.json()
    assert author.get(file_path).status_code == 200
    assert outsider.get(file_path).status_code == 403
    source = "/api/v1/media/links?source_type=form_responses&source_id=" + saved["id"]
    links = author.get(source).json()
    assert links[0]["file_id"] == file_id
    assert pupil.delete("/api/v1/media/links/" + links[0]["id"]).status_code == 403
    other_file = upload(pupil)
    changed = pupil.post(
        path + "/responses/" + saved["id"] + "/change",
        json={
            "command_id": str(uuid4()),
            "expected_revision": saved["revision"],
            "decision": "edit",
            "answers": {"work": [other_file]},
        },
    )
    assert changed.status_code == 200, changed.text
    assert author.get(file_path).status_code == 200
    assert author.get("/api/v1/media/files/" + other_file).status_code == 200
    withdrawn = pupil.post(
        path + "/responses/" + saved["id"] + "/change",
        json={
            "command_id": str(uuid4()),
            "expected_revision": changed.json()["revision"],
            "decision": "withdraw",
        },
    )
    assert withdrawn.status_code == 200, withdrawn.text
    assert author.get(file_path).status_code == 403
    assert pupil.get(file_path).status_code == 200


def test_legacy_fields_keep_request_fingerprint_and_typed_schema():
    old = {
        "id": "legacy",
        "label": "Text",
        "type": "text",
        "required": True,
        "options": [],
    }
    assert FormField.model_validate(old).model_dump() == old
    for mode in ("validation", "serialization"):
        schema = FormField.model_json_schema(mode=mode)
        assert "rating_labels" in schema["properties"]
        assert "visible_when" in schema["properties"]
        assert "number" in schema["properties"]["type"]["enum"]


def test_progress_uses_person_recipient_and_account_response(clients, engine):
    from bod_core.people.models import Person
    from bod_core.users.models import User
    from sqlmodel import Session

    author = clients("progress_author", {"forms.write"})
    pupil = clients("progress_pupil", {"forms.respond"})
    with Session(engine) as db:
        person = Person(first_name="Jan", last_name="Novák")
        db.add(person)
        db.flush()
        user = db.get(User, pupil.actor_id)
        user.person_id = person.id
        db.add(user)
        identity = person.id
        db.commit()
    from bod_core.auth.models import AuthSession
    from bod_core.security import hash_session_token

    token = uuid4().hex
    with Session(engine) as db:
        db.add(
            AuthSession(
                user_id=pupil.actor_id,
                active_role_code="progress_pupil",
                token_hash=hash_session_token(token),
                expires_at=datetime.now(UTC) + timedelta(days=1),
            )
        )
        db.commit()
    pupil.cookies.set("session_id", token)
    pupil_identity = type("Recipient", (), {"actor_id": identity})()
    path, _ = create_version(author, pupil_identity, [definition("text", "text")])
    progress = author.get(path + "/progress").json()
    assert progress["missing"][0]["id"] == str(identity)
    assert progress["missing"][0]["name"] == "Jan Novák"
    post(
        pupil,
        path.removeprefix("/api/v1/") + "/responses",
        {"command_id": str(uuid4()), "answers": {"text": "A"}},
    )
    progress = author.get(path + "/progress").json()
    assert progress["submitted_count"] == 1
    assert progress["missing_count"] == 0
