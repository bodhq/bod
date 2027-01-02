from datetime import UTC, date, datetime, timedelta
from uuid import UUID, uuid4

import pytest
from bod_assignments.activities import router as activity_router
from bod_assignments.activities.models import (
    ActivityAttempt,
    ActivityVersion,
    LiveAnswer,
    LiveParticipant,
)
from bod_core.domain.services import instant
from sqlmodel import Session, select

from tests.api.factories.timetable import setup_plan
from tests.api.support.http import post


@pytest.fixture
def activity_setup(api, clients, student, monkeypatch):
    monkeypatch.setattr(activity_router, "school_today", lambda repo: date(2026, 9, 1))
    author = clients("teacher", {"activities.write"})
    data = setup_plan(api, author, student)
    payload = {
        "command_id": str(uuid4()),
        "group_id": data["group"]["id"],
        "subject_id": data["subject"]["id"],
        "title": "Rovnice",
        "due_at": (datetime.now(UTC) + timedelta(days=30)).isoformat(),
        "questions": [
            {
                "id": "first",
                "prompt": "1 + 1?",
                "options": ["2", "3"],
                "correct_option": "2",
            }
        ],
    }
    return author, data, payload


def command(row):
    return {"command_id": str(uuid4()), "expected_revision": row["revision"]}


def draft_update(row):
    return command(row) | {
        "title": "Upravené rovnice",
        "questions": row["questions"],
        "due_at": row["due_at"],
        "max_attempts": 2,
    }


def test_catalog_restores_drafts_and_limits_author_access(
    activity_setup, clients, student
):
    author, _, payload = activity_setup
    first = post(author, "activities/versions", payload)
    second = post(author, "activities/versions", payload | {"command_id": str(uuid4())})
    page = author.get("/api/v1/activities/catalog", params={"limit": 1})
    assert page.status_code == 200, page.text
    body = page.json()
    assert body["has_more"] is True
    assert body["items"][0]["id"] == second["id"]
    item = body["items"][0]
    assert item["group_name"] == "1.A"
    assert item["subject_name"] == "Matematika"
    assert item["capabilities"]["can_edit"] is True
    assert "questions" not in item
    following = author.get(
        "/api/v1/activities/catalog", params={"cursor": body["next_cursor"]}
    )
    assert [row["id"] for row in following.json()["items"]] == [first["id"]]
    assert following.json()["has_more"] is False
    assert following.json()["next_cursor"] is None
    path = "/api/v1/activities/versions/" + first["id"]
    restored = author.get(path)
    assert restored.status_code == 200, restored.text
    assert restored.json()["questions"] == first["questions"]
    other = clients("teacher", {"activities.write"})
    assert other.get(path).status_code == 403
    assert other.get("/api/v1/activities/catalog").json()["items"] == []
    assert (
        other.get("/api/v1/activities/catalog", params={"own_only": False}).status_code
        == 403
    )
    assert student.get(path).status_code == 403
    manager = clients("activity_manager", {"activities.manage"})
    school = manager.get("/api/v1/activities/catalog", params={"own_only": False})
    assert {row["id"] for row in school.json()["items"]} == {first["id"], second["id"]}


def test_draft_edit_is_revision_checked_and_idempotent(activity_setup):
    author, _, payload = activity_setup
    draft = post(author, "activities/versions", payload)
    path = "/api/v1/activities/versions/" + draft["id"]
    update = draft_update(draft)
    response = author.put(path, json=update)
    assert response.status_code == 200, response.text
    edited = response.json()
    assert edited["id"] == draft["id"]
    assert edited["activity_id"] == draft["activity_id"]
    assert edited["number"] == draft["number"]
    assert edited["revision"] != draft["revision"]
    assert author.put(path, json=update).json() == edited
    reused = author.put(path, json=update | {"title": "Jiný obsah"})
    assert reused.status_code == 409
    assert reused.json()["error"]["reason"] == "idempotency_key_reused"
    stale = author.put(path, json=update | {"command_id": str(uuid4())})
    assert stale.status_code == 409
    assert stale.json()["error"]["reason"] == "stale_revision"
    invalid = draft_update(edited) | {"due_at": "2099-01-01T10:00:00"}
    assert author.put(path, json=invalid).status_code == 422
    assert author.get(path).json()["title"] == edited["title"]


def test_archived_draft_does_not_block_revisions_or_mutate_publication(activity_setup):
    author, _, payload = activity_setup
    draft = post(author, "activities/versions", payload)
    path = "/api/v1/activities/versions/" + draft["id"]
    published = author.post(path + "/publish", json=command(draft)).json()
    assert published["status"] == "published"
    assert author.put(path, json=draft_update(published)).status_code == 422
    revision = post(
        author,
        "activities/versions/" + draft["id"] + "/revisions",
        draft_update(published),
    )
    revision_path = "/api/v1/activities/versions/" + revision["id"]
    archive_command = command(revision)
    response = author.post(revision_path + "/archive", json=archive_command)
    assert response.status_code == 200, response.text
    archived = response.json()
    assert (
        author.post(revision_path + "/archive", json=archive_command).json() == archived
    )
    assert author.put(revision_path, json=draft_update(archived)).status_code == 422
    assert (
        author.post(revision_path + "/publish", json=command(archived)).status_code
        == 422
    )
    assert [
        row["id"] for row in author.get("/api/v1/activities/catalog").json()["items"]
    ] == [published["id"]]
    assert (
        len(
            author.get(
                "/api/v1/activities/catalog", params={"include_archived": True}
            ).json()["items"]
        )
        == 2
    )
    next_revision = post(
        author,
        "activities/versions/" + draft["id"] + "/revisions",
        draft_update(published),
    )
    assert next_revision["number"] == 3
    assert author.get(path).json()["questions"] == published["questions"]
    assert author.get(path).json()["revision"] == published["revision"]


def test_live_catalog_recovers_poll_and_reports_next_question(activity_setup, clients):
    author, _, payload = activity_setup
    payload |= {"kind": "poll", "delivery_mode": "live"}
    payload["questions"][0]["correct_option"] = None
    draft = post(author, "activities/versions", payload)
    published = author.post(
        "/api/v1/activities/versions/" + draft["id"] + "/publish", json=command(draft)
    ).json()
    live = post(
        author,
        "activities/live",
        {"command_id": str(uuid4()), "version_id": published["id"]},
    )
    page = author.get("/api/v1/activities/live/catalog")
    assert page.status_code == 200, page.text
    assert page.json()["items"][0]["id"] == live["id"]
    assert page.json()["items"][0]["title"] == draft["title"]
    assert instant(
        datetime.fromisoformat(page.json()["items"][0]["created_at"])
    ) == instant(datetime.fromisoformat(live["created_at"]))
    path = "/api/v1/activities/live/" + live["id"]
    host = author.get(path + "/host").json()
    assert host["question_count"] == 1
    assert host["can_open_next"] is True
    assert host["allowed_actions"] == ["start", "open", "finish"]
    other = clients("teacher", {"activities.write"})
    assert other.get("/api/v1/activities/live/catalog").json()["items"] == []
    assert other.get(path + "/host").status_code == 403
    for action, extra in [
        ("open", {"duration_seconds": 10}),
        ("close", {}),
        ("reveal", {}),
    ]:
        response = author.post(
            path + "/control", json=command(live) | {"action": action} | extra
        )
        assert response.status_code == 200, response.text
        live = response.json()
    host = author.get(path + "/host").json()
    assert host["can_open_next"] is False
    assert host["allowed_actions"] == ["finish"]
    unavailable = author.post(
        path + "/control",
        json=command(live) | {"action": "open", "duration_seconds": 10},
    )
    assert unavailable.status_code == 422
    assert unavailable.json()["error"]["reason"] == "activity_live_action_unavailable"


@pytest.mark.postgres
def test_activity_archive_migration_preserves_existing_content(activity_setup, engine):
    from bod_assignments.activities.migrations import activity_archive
    from sqlalchemy import inspect, text

    author, _, payload = activity_setup
    draft = post(author, "activities/versions", payload)
    with engine.begin() as connection:
        connection.execute(
            text("ALTER TABLE activity_versions DROP COLUMN archived_at")
        )
        activity_archive(connection)
        activity_archive(connection)
        assert "archived_at" in {
            column["name"]
            for column in inspect(connection).get_columns("activity_versions")
        }
    restored = author.get("/api/v1/activities/versions/" + draft["id"]).json()
    assert restored["id"] == draft["id"]
    assert restored["activity_id"] == draft["activity_id"]
    assert restored["questions"] == draft["questions"]
    assert restored["archived_at"] is None


@pytest.mark.postgres
def test_simultaneous_draft_edits_have_one_winner(activity_setup):
    from concurrent.futures import ThreadPoolExecutor

    author, _, payload = activity_setup
    draft = post(author, "activities/versions", payload)
    path = "/api/v1/activities/versions/" + draft["id"]
    commands = [draft_update(draft) | {"title": title} for title in ["První", "Druhý"]]
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda body: author.put(path, json=body), commands))
    assert sorted(response.status_code for response in results) == [200, 409]
    winner = next(
        response.json() for response in results if response.status_code == 200
    )
    assert author.get(path).json()["title"] == winner["title"]


def test_existing_attempt_and_live_answers_share_exact_option_contract():
    from bod_assignments.activities.service import evaluate_answer, evaluate_answers
    from bod_core.access.repository import AccessError

    for kind, expected in [("quiz", True), ("poll", None)]:
        question = {
            "id": "q1",
            "options": ["A", "B"],
            "correct_option": "A" if kind == "quiz" else None,
        }
        version = {"kind": kind, "questions": [question]}
        historical = {"q1": "A"}
        assert evaluate_answers(version, historical) == {"q1": expected}
        assert evaluate_answer(kind, question, "A") is expected
        assert evaluate_answers(version, {}) == {}
        assert historical == {"q1": "A"}
        for invalid in [{"q1": "a"}, {"q2": "A"}]:
            with pytest.raises(AccessError):
                evaluate_answers(version, invalid)
        with pytest.raises(AccessError):
            evaluate_answer(kind, question, "a")


@pytest.mark.parametrize("kind", ["quiz", "poll"])
class TestStoredAnswers:
    @pytest.fixture
    def student(self, clients):
        return clients("student", {"activities.read", "activities.respond"})

    def publish(self, setup, kind, mode):
        author, _, payload = setup
        if kind == "poll":
            payload["questions"][0]["correct_option"] = None
        draft = post(
            author,
            "activities/versions",
            payload | dict(kind=kind, delivery_mode=mode),
        )
        path = "/api/v1/activities/versions/" + draft["id"]
        response = author.post(path + "/publish", json=command(draft))
        assert response.status_code == 200, response.text
        return draft["id"]

    def test_submit_saved_attempt(self, activity_setup, student, engine, kind):
        # New self-paced polls belong to Forms. Reconstruct the stored version
        # and attempt directly so the legacy read path stays testable.
        version = self.publish(
            activity_setup, kind, "live" if kind == "poll" else "self"
        )
        path = "activities/versions/" + version + "/attempts"
        with Session(engine) as db:
            row = db.get(ActivityVersion, UUID(version))
            row.delivery_mode = "self"
            db.add(
                ActivityAttempt(
                    version_id=row.id,
                    student_id=UUID(row.recipient_ids[0]),
                    number=1,
                    answers={"first": "2"},
                )
            )
            db.commit()
        (saved,) = student.get("/api/v1/" + path).json()
        submit = "/api/v1/activities/attempts/" + saved["id"] + "/submit"
        request = command(saved)
        result = student.post(submit, json=request)
        assert result.status_code == 200, result.text
        assert result.json()["answers"] == {"first": "2"}
        assert result.json()["points"] == (1 if kind == "quiz" else None)
        assert student.post(submit, json=request).json() == result.json()

    def test_reveal_saved_live_answer(self, activity_setup, student, engine, kind):
        version = self.publish(activity_setup, kind, "live")
        author, _, _ = activity_setup
        live = post(
            author, "activities/live", dict(command_id=str(uuid4()), version_id=version)
        )
        path = "/api/v1/activities/live/" + live["id"]
        join = student.post(path + "/join", json=dict(command_id=str(uuid4())))
        assert join.status_code == 200, join.text

        def control(state, action, **extra):
            response = author.post(
                path + "/control", json=command(state) | dict(action=action, **extra)
            )
            assert response.status_code == 200, response.text
            return response.json()

        opened = control(live, "open", duration_seconds=300)
        with Session(engine) as db:
            participant = db.exec(select(LiveParticipant)).one()
            db.add(
                LiveAnswer(
                    session_id=participant.session_id,
                    student_id=participant.student_id,
                    question_index=opened["question_index"],
                    answer="2",
                    correct=True if kind == "quiz" else None,
                    game_points=100 if kind == "quiz" else 0,
                )
            )
            db.commit()
        hidden = student.get(path).json()
        assert hidden["own_answer"] == "2" and hidden["own_correct"] is None
        control(control(opened, "close"), "reveal")
        revealed = student.get(path).json()
        assert revealed["own_answer"] == "2"
        assert revealed["own_correct"] is (True if kind == "quiz" else None)
        assert revealed["own_game_points"] == (100 if kind == "quiz" else None)

    @pytest.mark.parametrize(
        "engine",
        ["sqlite", pytest.param("fresh", marks=pytest.mark.postgres)],
        indirect=True,
    )
    def test_live_reconnect_after_lost_answer(
        self, activity_setup, student, engine, kind
    ):
        import httpx
        from fastapi.testclient import TestClient
        from server.main import app

        from tests.api.support.http import HEADERS

        version = self.publish(activity_setup, kind, "live")
        author, _, _ = activity_setup
        live = post(
            author, "activities/live", dict(command_id=str(uuid4()), version_id=version)
        )
        path = "/api/v1/activities/live/" + live["id"]
        join = dict(command_id=str(uuid4()))
        assert student.post(path + "/join", json=join).json() == {"joined": True}
        opened = author.post(
            path + "/control",
            json=command(live) | dict(action="open", duration_seconds=300),
        ).json()
        payload = dict(
            command_id=str(uuid4()), question_index=opened["question_index"], answer="2"
        )

        def disconnect(response):
            assert response.status_code == 201
            raise httpx.ReadError("Simulated lost receipt", request=response.request)

        with TestClient(app, headers=HEADERS) as interrupted:
            interrupted.cookies.update(student.cookies)
            interrupted.event_hooks["response"].append(disconnect)
            with pytest.raises(httpx.ReadError, match="lost receipt"):
                interrupted.post(path + "/answers", json=payload)

        with TestClient(app, headers=HEADERS) as resumed:
            resumed.cookies.update(student.cookies)
            state = resumed.get(path).json()
            assert state["version_id"] == version
            assert state["question_index"] == payload["question_index"]
            assert state["own_answer"] == "2" and state["own_correct"] is None
            for request in (join, dict(command_id=str(uuid4()))):
                assert resumed.post(path + "/join", json=request).json() == {
                    "joined": True
                }
            receipt = resumed.post(path + "/answers", json=payload)
            assert receipt.status_code == 201 and receipt.json()["accepted"]
            collision = resumed.post(path + "/answers", json=payload | {"answer": "3"})
            assert collision.status_code == 409
            duplicate = resumed.post(
                path + "/answers", json=payload | dict(command_id=str(uuid4()))
            )
            assert duplicate.status_code == 422
            host = author.get(path + "/host").json()
            assert host["participant_count"] == host["response_count"] == 1
            closed = author.post(
                path + "/control", json=command(opened) | dict(action="close")
            ).json()
            assert (
                author.post(
                    path + "/control", json=command(closed) | dict(action="reveal")
                ).status_code
                == 200
            )
            assert (
                resumed.post(path + "/answers", json=payload).json() == receipt.json()
            )
            result = resumed.get(path).json()
            assert result["own_answer"] == "2"
            assert result["own_correct"] is (True if kind == "quiz" else None)
        with Session(engine) as db:
            participant = db.exec(select(LiveParticipant)).one()
            answer = db.exec(select(LiveAnswer)).one()
            assert answer.student_id == participant.student_id == student.actor_id
            assert answer.session_id == participant.session_id == UUID(live["id"])
            assert instant(answer.received_at) == datetime.fromisoformat(
                receipt.json()["received_at"]
            )
            assert not db.exec(select(ActivityAttempt)).all()
