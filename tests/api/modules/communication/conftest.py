from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest

from tests.api.factories.timetable import setup_plan
from tests.api.support.http import post


def _communication_command(row):
    return {"command_id": str(uuid4()), "expected_revision": row["revision"]}


@pytest.fixture
def communication_setup(api, clients, request):
    author = clients("teacher", {"communication.use", "assignments.write"})
    pupil = clients(
        "student",
        {"communication.use", "assignments.read", *getattr(request, "param", ())},
    )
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
        "/api/v1/assignments/" + assignment["id"] + "/publish",
        json=_communication_command(assignment),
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
