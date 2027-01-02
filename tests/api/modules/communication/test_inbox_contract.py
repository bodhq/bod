from uuid import uuid4

import pytest

from tests.api.support.http import post


def command(**fields):
    return {"command_id": str(uuid4()), **fields}


def test_message_actions_use_the_same_conversation(communication_setup):
    author, pupil, _, conversation = communication_setup
    base = f"communication/conversations/{conversation['id']}"
    assert pupil.get("/api/v1/" + base + "/members").is_success
    message = post(author, base + "/messages", command(body="Termín odevzdání"))
    path = "/api/v1/communication/messages/" + message["id"]
    for action, payload in [
        ("reaction", command(emoji="👍", active=True)),
        ("save", command(active=True)),
    ]:
        response = pupil.post(f"{path}/{action}", json=payload)
        assert response.is_success, response.text
    for action in ("context", "history"):
        response = author.get(f"{path}/{action}")
        assert response.is_success, response.text
    response = author.post(
        path + "/remove", json=command(expected_revision=message["revision"])
    )
    assert response.is_success, response.text


@pytest.mark.parametrize(
    "communication_setup", [("assignments.submit",)], indirect=True
)
def test_assignment_review_across_attempts(communication_setup):
    author, pupil, assignment, _ = communication_setup
    path = "/api/v1/assignments/" + assignment["id"]
    for action in (
        "progress",
        "submissions",
        "work-groups",
        "versions/1",
        "channel-link",
    ):
        response = author.get(f"{path}/{action}")
        assert response.is_success, response.text
    for action, text in (("return", "x"), ("feedback", "x = 5")):
        response = pupil.post(path + "/submissions", json=command(text=text))
        assert response.is_success, response.text
        row = response.json()
        work = "/api/v1/assignments/submissions/" + row["id"]
        decided = author.post(
            f"{work}/{action}",
            json=command(expected_revision=row["revision"], feedback=action),
        )
        assert decided.is_success, decided.text
    for action in ("history", "attempts"):
        response = author.get(f"{work}/{action}")
        assert response.is_success, response.text
    assert len(response.json()) == 2
