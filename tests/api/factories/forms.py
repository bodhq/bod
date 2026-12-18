"""Factories for published form scenarios."""

from datetime import UTC, datetime, timedelta
from uuid import uuid4

from tests.api.support.http import post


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
