from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import pytest
from bod_communication.models import CommunicationChange, Message
from sqlmodel import Session

from .test_er_workflows import post, setup_plan


def command(row):
    return {"command_id": str(uuid4()), "expected_revision": row["revision"]}


@pytest.fixture
def communication_setup(api, clients):
    author = clients("teacher", {"communication.use", "assignments.write"})
    pupil = clients("student", {"communication.use", "assignments.read"})
    data = setup_plan(api, author, pupil)
    assignment = post(
        author,
        "assignments",
        {
            "command_id": str(uuid4()),
            "group_id": data["group"]["id"],
            "subject_id": data["subject"]["id"],
            "title": "Rovnice",
            "instructions": "Vyřeš příklady.",
            "due_at": (datetime.now(UTC) + timedelta(days=30)).isoformat(),
        },
    )
    response = author.post(
        "/api/v1/assignments/" + assignment["id"] + "/publish", json=command(assignment)
    )
    assert response.status_code == 200, response.text
    assignment = response.json()
    conversation = post(
        author,
        "communication/conversations",
        {
            "command_id": str(uuid4()),
            "member_ids": [str(pupil.actor_id)],
            "title": "Matematika",
        },
    )
    return author, pupil, assignment, conversation


def send(author, conversation, body):
    return post(
        author,
        "communication/conversations/" + conversation["id"] + "/messages",
        {
            "command_id": str(uuid4()),
            "body": body,
        },
    )


def test_from_now_cursor_skips_history_and_preserves_snapshot_handoff(
    communication_setup, engine
):
    author, pupil, _, conversation = communication_setup
    with Session(engine) as db:
        messages = [
            Message(
                conversation_id=UUID(conversation["id"]),
                sent_by=author.actor_id,
                body="Historie " + str(i),
            )
            for i in range(120)
        ]
        db.add_all(messages)
        db.flush()
        db.add_all(
            [
                CommunicationChange(
                    conversation_id=message.conversation_id,
                    message_id=message.id,
                    event_type="message_created",
                    actor_id=author.actor_id,
                )
                for message in messages
            ]
        )
        db.commit()
    path = "/api/v1/communication/changes"
    assert len(pupil.get(path).json()["changes"]) == 100
    initial = pupil.get(path, params={"after": "now"})
    assert initial.status_code == 200, initial.text
    assert initial.json()["changes"] == []
    cursor = initial.json()["next_cursor"]
    before_snapshot = send(author, conversation, "Mezi kurzorem a snímkem")
    snapshot = pupil.get("/api/v1/communication/conversations")
    assert snapshot.status_code == 200, snapshot.text
    assert snapshot.json()[0]["last_message"]["id"] == before_snapshot["id"]
    after_snapshot = send(author, conversation, "Mezi snímkem a odběrem")
    changes = pupil.get(path, params={"after": cursor}).json()
    assert {row["message_id"] for row in changes["changes"]} == {
        before_snapshot["id"],
        after_snapshot["id"],
    }
    assert (
        pupil.get(path, params={"after": changes["next_cursor"]}).json()["changes"]
        == []
    )
    assert pupil.get(path, params={"after": -1}).status_code == 422
    assert pupil.get(path, params={"after": "invalid"}).status_code == 422


def test_message_kind_event_and_user_edit_are_projected(communication_setup):
    author, pupil, assignment, conversation = communication_setup
    normal = send(author, conversation, "Běžná zpráva")
    path = "/api/v1/communication/messages/"
    message = pupil.get(path + normal["id"]).json()
    assert message["kind"] == "user"
    assert message["event_code"] is None
    reference = post(
        author,
        "communication/references",
        {
            "command_id": str(uuid4()),
            "conversation_id": conversation["id"],
            "source_type": "school_assignments",
            "source_id": assignment["id"],
        },
    )
    assert pupil.get(path + reference["message_id"]).json()["kind"] == "reference"
    payload = {"conversation_id": conversation["id"], "assignment_id": assignment["id"]}
    preview = author.post(
        "/api/v1/communication/system-posts/assignment-published/preview", json=payload
    ).json()
    assert preview["confirmation_available"], preview
    posted = post(
        author,
        "communication/system-posts/assignment-published",
        payload
        | {
            "command_id": str(uuid4()),
            "expected_revision": preview["revision"],
        },
    )
    message = pupil.get(path + posted["message_id"]).json()
    assert message["kind"] == "system_post"
    assert message["event_code"] == "assignment_published"
    assert message["event_context"]["display_title"] == "Rovnice"
    assert message["system_event_pristine"] is True
    own = author.get(path + posted["message_id"]).json()
    edited = author.post(
        path + posted["message_id"] + "/edit",
        json=command(own) | {"body": "Vlastní doplnění"},
    )
    assert edited.status_code == 200, edited.text
    assert edited.json()["kind"] == "system_post"
    assert edited.json()["system_event_pristine"] is False
    assert edited.json()["body"] == "Vlastní doplnění"
    message = pupil.get(path + posted["message_id"]).json()
    assert message["body"] == "Vlastní doplnění"
    assert message["system_event_pristine"] is False
    listed = pupil.get("/api/v1/communication/conversations").json()[0]["last_message"]
    assert listed["kind"] == "system_post"
    assert listed["body"] == "Vlastní doplnění"
    searched = pupil.get(
        "/api/v1/communication/search/messages", params={"q": "doplnění"}
    ).json()[0]
    assert searched["kind"] == "system_post"
    assert searched["system_event_pristine"] is False


def test_system_post_preview_checks_saved_audience_and_revision(
    communication_setup, clients
):
    author, pupil, assignment, conversation = communication_setup
    colleague = clients(
        "assignment_manager", {"assignments.manage", "communication.use"}
    )
    other = post(
        author,
        "communication/conversations",
        {"command_id": str(uuid4()), "member_ids": [str(colleague.actor_id)]},
    )
    reference_preview = author.post(
        "/api/v1/communication/references/preview",
        json={
            "conversation_id": other["id"],
            "source_type": "school_assignments",
            "source_id": assignment["id"],
        },
    ).json()
    assert reference_preview["sharing_available"] is True
    path = "/api/v1/communication/system-posts/assignment-published"
    mismatched = {"conversation_id": other["id"], "assignment_id": assignment["id"]}
    preview = author.post(path + "/preview", json=mismatched).json()
    assert not preview["confirmation_available"]
    assert preview["conflicts"][0]["reason"] == "system_post_audience_mismatch"
    response = author.post(path, json=mismatched | {"command_id": str(uuid4())})
    assert response.status_code == 422
    assert response.json()["error"]["reason"] == "system_post_audience_mismatch"
    valid = {"conversation_id": conversation["id"], "assignment_id": assignment["id"]}
    preview = author.post(path + "/preview", json=valid).json()
    update = {
        key: assignment[key]
        for key in (
            "title",
            "instructions",
            "due_at",
            "allow_late",
            "allow_resubmission",
        )
    }
    response = author.patch(
        "/api/v1/assignments/" + assignment["id"],
        json=update
        | command(assignment)
        | {
            "title": "Opravené rovnice",
            "reason": "Oprava zadání",
        },
    )
    assert response.status_code == 200, response.text
    stale = author.post(
        path,
        json=valid
        | {"command_id": str(uuid4()), "expected_revision": preview["revision"]},
    )
    assert stale.status_code == 409, stale.text
    assert stale.json()["error"]["reason"] == "stale_system_post_preview"
    fresh = author.post(path + "/preview", json=valid).json()
    assert fresh["display_title"] == "Opravené rovnice"
    payload = valid | {
        "command_id": str(uuid4()),
        "expected_revision": fresh["revision"],
    }
    response = author.post(path, json=payload)
    assert response.status_code == 201, response.text
    assert author.post(path, json=payload).json() == response.json()


def test_stream_from_now_supports_resume_header(communication_setup, monkeypatch):
    from types import SimpleNamespace

    from bod_communication import changes

    _, pupil, _, _ = communication_setup

    def no_history(repo):
        raise AssertionError("resume must use Last-Event-ID")

    monkeypatch.setattr(changes, "current_cursor", no_history)
    times = iter([0, 60])
    monkeypatch.setattr(changes, "time", SimpleNamespace(monotonic=lambda: next(times)))
    response = pupil.get(
        "/api/v1/communication/changes/stream",
        params={"after": "now"},
        headers={"Last-Event-ID": "0"},
    )
    assert response.status_code == 200, response.text
    assert response.headers["content-type"].startswith("text/event-stream")


@pytest.mark.postgres
def test_change_cursor_serializes_pending_inserts_and_migration_is_repeatable(
    communication_setup, engine
):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Event

    from bod_communication.changes import current_cursor
    from bod_communication.migrations import ordered_change_cursor
    from bod_core.domain.repository import DomainRepository
    from sqlalchemy import text

    author, _, _, conversation = communication_setup
    ready, release, second_started, cursor_started = Event(), Event(), Event(), Event()
    with engine.begin() as connection:
        ordered_change_cursor(connection)
        ordered_change_cursor(connection)

    def first():
        with Session(engine) as db:
            sequence = db.execute(
                text(
                    "INSERT INTO communication_changes "
                    "(conversation_id, event_type, actor_id, created_at) "
                    "VALUES (:conversation, 'message_created', :actor, now()) "
                    "RETURNING sequence"
                ),
                {"conversation": UUID(conversation["id"]), "actor": author.actor_id},
            ).scalar_one()
            ready.set()
            assert release.wait(10)
            db.commit()
            return sequence

    def second():
        assert ready.wait(10)
        second_started.set()
        with Session(engine) as db:
            sequence = db.execute(
                text(
                    "INSERT INTO communication_changes "
                    "(conversation_id, event_type, actor_id, created_at) "
                    "VALUES (:conversation, 'message_created', :actor, now()) "
                    "RETURNING sequence"
                ),
                {"conversation": UUID(conversation["id"]), "actor": author.actor_id},
            ).scalar_one()
            db.commit()
            return sequence

    def cursor():
        with Session(engine) as db:
            cursor_started.set()
            value = current_cursor(DomainRepository(db))
            db.commit()
            return value

    with ThreadPoolExecutor(max_workers=3) as pool:
        first_future = pool.submit(first)
        assert ready.wait(10)
        second_future = pool.submit(second)
        assert second_started.wait(10)
        cursor_future = pool.submit(cursor)
        assert cursor_started.wait(10)
        with pytest.raises(TimeoutError):
            second_future.result(timeout=0.1)
        with pytest.raises(TimeoutError):
            cursor_future.result(timeout=0.1)
        release.set()
        first_sequence = first_future.result(10)
        second_sequence = second_future.result(10)
        boundary = cursor_future.result(10)
    assert first_sequence < second_sequence
    assert boundary >= first_sequence
    with Session(engine) as db:
        later = (
            db.execute(
                text(
                    "SELECT sequence FROM communication_changes "
                    "WHERE sequence > :cursor ORDER BY sequence"
                ),
                {"cursor": boundary},
            )
            .scalars()
            .all()
        )
    assert second_sequence <= boundary or second_sequence in later


@pytest.mark.postgres
def test_concurrent_system_post_confirmations_create_one_message(communication_setup):
    from concurrent.futures import ThreadPoolExecutor

    author, _, assignment, conversation = communication_setup
    path = "/api/v1/communication/system-posts/assignment-published"
    payload = {"conversation_id": conversation["id"], "assignment_id": assignment["id"]}
    preview = author.post(path + "/preview", json=payload).json()

    def confirm(_):
        return author.post(
            path,
            json=payload
            | {
                "command_id": str(uuid4()),
                "expected_revision": preview["revision"],
            },
        )

    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(confirm, range(2)))
    assert [r.status_code for r in responses] == [201, 201]
    assert responses[0].json()["message_id"] == responses[1].json()["message_id"]


def test_system_post_saved_recipients_use_persons_and_conversation_accounts(
    api, clients, engine, monkeypatch
):
    from types import SimpleNamespace

    from bod_core.config import settings
    from cryptography.fernet import Fernet
    from fastapi.testclient import TestClient
    from pydantic import SecretStr
    from server.main import app

    from .test_person_identity import issue_and_activate, preview_and_import

    monkeypatch.setattr(
        settings, "credential_encryption_key", SecretStr(Fernet.generate_key().decode())
    )
    issuer = clients(
        "record_issuer",
        {"school.manage", "people.manage", "accounts.issue", "accounts.roles.assign"},
    )
    imported, _ = preview_and_import(
        issuer,
        {
            "mode": "records",
            "source": "communication-offline",
            "records": [
                {
                    "external_id": "pupil",
                    "role": "student",
                    "first_name": "Jan",
                    "last_name": "Novák",
                }
            ],
        },
    )
    person = imported["records"][0]["person_id"]
    author = clients("teacher", {"communication.use", "assignments.write"})
    clients("student", {"communication.use", "assignments.read"})
    data = setup_plan(api, author, SimpleNamespace(actor_id=person))
    assignment = post(
        author,
        "assignments",
        {
            "command_id": str(uuid4()),
            "group_id": data["group"]["id"],
            "subject_id": data["subject"]["id"],
            "title": "Rovnice",
            "instructions": "Vyřeš příklady.",
            "due_at": (datetime.now(UTC) + timedelta(days=30)).isoformat(),
        },
    )
    response = author.post(
        "/api/v1/assignments/" + assignment["id"] + "/publish", json=command(assignment)
    )
    assert response.status_code == 200, response.text
    with TestClient(app, headers={"X-Requested-With": "bod"}) as pupil:
        account = issue_and_activate(issuer, pupil, person, "chat-pupil", ["student"])
        assert account["account_id"] != person
        conversation = post(
            author,
            "communication/conversations",
            {
                "command_id": str(uuid4()),
                "member_ids": [account["account_id"]],
            },
        )
        payload = {
            "conversation_id": conversation["id"],
            "assignment_id": assignment["id"],
        }
        path = "/api/v1/communication/system-posts/assignment-published"
        preview = author.post(path + "/preview", json=payload).json()
        assert preview["confirmation_available"], preview
        posted = post(
            author,
            "communication/system-posts/assignment-published",
            payload
            | {
                "command_id": str(uuid4()),
                "expected_revision": preview["revision"],
            },
        )
        message = pupil.get("/api/v1/communication/messages/" + posted["message_id"])
        assert message.status_code == 200, message.text
        assert message.json()["event_context"]["display_title"] == "Rovnice"
