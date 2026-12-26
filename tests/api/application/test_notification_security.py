from uuid import UUID, uuid4

import pytest
from bod_core.config import settings
from bod_core.notifications.models import PushDevice
from cryptography.fernet import Fernet
from pydantic import SecretStr
from sqlmodel import Session

from tests.api.factories.push import subscription
from tests.api.factories.timetable import setup_plan


@pytest.fixture
def encryption_key(monkeypatch):
    monkeypatch.setattr(
        settings, "credential_encryption_key", SecretStr(Fernet.generate_key().decode())
    )


def test_push_device_secrets_are_hidden_and_owner_can_revoke(
    student, clients, engine, encryption_key
):
    other = clients("student")
    base = "/api/v1/notifications/push-devices"
    payload, _ = subscription()
    payload["label"] = "synthetic-device"
    registered = student.post(base, json=payload)
    assert registered.status_code == 201, registered.text
    result = registered.json()
    assert result["delivery_available"] is False
    assert "endpoint" not in result and "auth" not in result
    assert student.post(base, json=payload).json() == result
    assert other.get(base).json() == []
    assert (
        other.post(base, json=payload | {"command_id": str(uuid4())}).status_code == 403
    )
    with Session(engine) as db:
        stored = db.get(PushDevice, UUID(result["id"]))
        assert stored is not None
        assert payload["endpoint"] not in stored.encrypted_payload
        assert payload["auth"] not in stored.encrypted_payload
    url = f"{base}/{result['id']}/revoke"
    command = {"command_id": str(uuid4())}
    assert other.post(url, json=command).status_code == 403
    revoked = student.post(url, json=command)
    assert revoked.status_code == 200
    assert revoked.json()["revoked_at"] is not None
    assert student.post(url, json=command).json() == revoked.json()
    with Session(engine) as db:
        assert db.get(PushDevice, UUID(result["id"])).encrypted_payload is None
        from bod_core.audit.models import AuditEvent
        from sqlmodel import select

        event = db.exec(
            select(AuditEvent).where(
                AuditEvent.event_code == "notifications.push_device_registered"
            )
        ).one()
        assert event.after_data == {"revoked": False}
    renewed = student.post(base, json=payload | {"command_id": str(uuid4())})
    assert renewed.status_code == 201
    assert renewed.json()["id"] == result["id"]
    assert renewed.json()["revoked_at"] is None


@pytest.mark.parametrize(
    "endpoint",
    [
        "http://push.example.com/token",
        "https://user:pass@push.example.com/token",
        "https://push.example.com:8443/token",
        "https://push.example.com/token#fragment",
    ],
)
def test_push_device_rejects_unsafe_urls(student, encryption_key, endpoint):
    response = student.post(
        "/api/v1/notifications/push-devices",
        json={
            "command_id": str(uuid4()),
            "endpoint": endpoint,
            "p256dh": "public_key",
            "auth": "secret",
            "label": "Telefon",
        },
    )
    assert response.status_code == 422
    assert student.get("/api/v1/notifications/push-devices").json() == []


def test_notification_preferences_are_personal_and_unknown_types_rejected(
    student, clients
):
    other = clients("student")
    url = "/api/v1/notifications/preferences"
    initial = student.get(url)
    assert initial.status_code == 200
    event_type = initial.json()[0]["event_type"]
    updated = student.put(url, json={"event_type": event_type, "enabled": False})
    assert updated.status_code == 200
    assert not next(
        item for item in student.get(url).json() if item["event_type"] == event_type
    )["enabled"]
    assert next(
        item for item in other.get(url).json() if item["event_type"] == event_type
    )["enabled"]
    assert (
        student.put(
            url, json={"event_type": "unknown.event", "enabled": False}
        ).status_code
        == 422
    )


def test_notification_inbox_paginates_and_marks_only_own_notifications(
    api, teacher, student, clients
):
    data = setup_plan(api, teacher, student)
    other = clients("student", {"calendar.read", "profile.self.read"})
    for day in (1, 2):
        response = api.post(
            "/api/v1/school-calendar/events",
            json={
                "command_id": str(uuid4()),
                "title": f"Akce {day}",
                "starts_at": f"2026-09-0{day}T10:00:00+02:00",
                "ends_at": f"2026-09-0{day}T11:00:00+02:00",
                "target_group_ids": [data["group"]["id"]],
            },
        )
        assert response.status_code == 201, response.text
    url = "/api/v1/notifications"
    page = student.get(url, params={"limit": 1})
    assert page.status_code == 200, page.text
    inbox = page.json()
    assert inbox["unread_count"] == 2
    assert len(inbox["items"]) == 1
    assert inbox["next_before_sequence"] is not None
    older = student.get(
        url, params={"limit": 1, "before_sequence": inbox["next_before_sequence"]}
    ).json()
    assert len(older["items"]) == 1
    assert older["items"][0]["sequence"] < inbox["items"][0]["sequence"]
    notification_id = inbox["items"][0]["id"]
    command = {"command_id": str(uuid4())}
    assert other.post(f"{url}/{notification_id}/read", json=command).status_code == 403
    marked = student.post(f"{url}/{notification_id}/read", json=command)
    assert marked.status_code == 200
    assert marked.json() == {"changed_count": 1, "unread_count": 1}
    assert (
        student.post(f"{url}/{notification_id}/read", json=command).json()
        == marked.json()
    )
    assert (
        student.post(
            url + "/read",
            json={
                "command_id": str(uuid4()),
                "through_sequence": inbox["watermark"] + 1,
            },
        ).status_code
        == 422
    )
    marked_all = student.post(
        url + "/read",
        json={"command_id": str(uuid4()), "through_sequence": inbox["watermark"]},
    )
    assert marked_all.status_code == 200
    assert marked_all.json() == {"changed_count": 1, "unread_count": 0}
    assert student.get(url, params={"unread_only": True}).json()["items"] == []
