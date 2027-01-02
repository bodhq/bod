from uuid import uuid4

import pytest

from tests.api.factories.timetable import setup_plan


def upload(client, *, data=b"Ahoj skole", content_type="text/plain", command=None):
    return client.post(
        "/api/v1/media/uploads",
        content=data,
        headers={
            "X-Command-Id": command or str(uuid4()),
            "X-Filename": "../poznamky.txt",
            "Content-Type": content_type,
        },
    )


def test_media_upload_and_event_attachment_respect_access(
    api, teacher, student, clients
):
    data = setup_plan(api, teacher, student)
    other = clients("student", {"calendar.read", "profile.self.read"})
    event = api.post(
        "/api/v1/school-calendar/events",
        json={
            "command_id": str(uuid4()),
            "title": "Výlet",
            "starts_at": "2026-09-01T10:00:00+02:00",
            "ends_at": "2026-09-01T11:00:00+02:00",
            "target_group_ids": [data["group"]["id"]],
        },
    )
    assert event.status_code == 201, event.text
    command = str(uuid4())
    result = upload(api, command=command)
    assert result.status_code == 201, result.text
    file = result.json()
    assert file["filename"] == "poznamky.txt"
    assert upload(api, command=command).json() == file
    assert upload(api, data=b"jiny obsah", command=command).status_code == 409
    file_url = f"/api/v1/media/files/{file['id']}"
    assert api.get(file_url).content == b"Ahoj skole"
    assert student.get(file_url).status_code == 403
    attach = {
        "command_id": str(uuid4()),
        "file_id": file["id"],
        "source_type": "school_events",
        "source_id": event.json()["id"],
    }
    assert student.post("/api/v1/media/links", json=attach).status_code == 403
    linked = api.post("/api/v1/media/links", json=attach)
    assert linked.status_code == 201, linked.text
    assert api.post("/api/v1/media/links", json=attach).json() == linked.json()
    assert student.get(file_url).content == b"Ahoj skole"
    assert other.get(file_url).status_code == 403
    preview = student.get(file_url + "/preview")
    assert preview.status_code == 200
    assert preview.json()["kind"] == "text"
    assert preview.json()["text"] == "Ahoj skole"
    assert student.get(file_url + "/inline").status_code == 422
    params = {"source_type": "school_events", "source_id": event.json()["id"]}
    assert len(student.get("/api/v1/media/links", params=params).json()) == 1
    assert other.get("/api/v1/media/links", params=params).status_code == 403
    assert (
        student.delete(f"/api/v1/media/links/{linked.json()['id']}").status_code == 403
    )
    assert api.delete(f"/api/v1/media/links/{linked.json()['id']}").status_code == 204
    assert student.get(file_url).status_code == 403


@pytest.mark.parametrize(
    "data,content_type,status",
    [
        (b"", "text/plain", 413),
        (b"hello\x00world", "text/plain", 415),
        (b"not a pdf", "application/pdf", 415),
        (b"hello", "text/html", 415),
    ],
)
def test_media_upload_rejects_mismatched_or_unsafe_content(
    api, data, content_type, status
):
    assert upload(api, data=data, content_type=content_type).status_code == status


def test_upload_requires_configured_scanner_even_for_plain_text(api, monkeypatch):
    from unittest.mock import patch

    from bod_core.config import settings

    monkeypatch.setattr(settings, "clamav_host", "scanner.invalid")
    with patch(
        "bod_core.media.antivirus.socket.create_connection", side_effect=TimeoutError
    ) as connect:
        response = upload(api)
    connect.assert_called_once_with(
        ("scanner.invalid", settings.clamav_port), timeout=3
    )
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "MEDIA_SCAN_UNAVAILABLE"


def test_unlinked_diagnostic_file_expires_for_uploader_and_never_opens_for_others(
    api, teacher, engine, monkeypatch
):
    import sys
    from datetime import timedelta
    from uuid import UUID

    from bod_core.config import settings
    from bod_core.media import service
    from bod_core.media.models import MediaFile
    from bod_core.media.storage import MediaStorage
    from server.scripts import maintain_records
    from sqlmodel import Session

    uploaded = upload(api, data=b"synthetic-diagnostics")
    assert uploaded.status_code == 201
    identity = UUID(uploaded.json()["id"])
    with Session(engine) as db:
        end = db.get(MediaFile, identity).expires_at
    path = "/api/v1/media/files/" + str(identity)
    monkeypatch.setattr(
        service, "utcnow", lambda: service.instant(end) - timedelta(seconds=1)
    )
    assert api.get(path).status_code == 200
    assert teacher.get(path).status_code == 403
    monkeypatch.setattr(service, "utcnow", lambda: service.instant(end))
    assert api.get(path).status_code == 403
    assert api.get(path + "/preview").status_code == 403

    with Session(engine) as db:
        key = db.get(MediaFile, identity).storage_key
    file = MediaStorage(settings.media_root).path(key)
    assert file.read_bytes() == b"synthetic-diagnostics"
    monkeypatch.setattr(sys, "argv", ["maintain_records"])
    monkeypatch.setattr(maintain_records, "engine", engine)
    monkeypatch.setattr(
        maintain_records, "utcnow", lambda: service.instant(end) + timedelta(seconds=1)
    )
    maintain_records.main()
    assert not file.exists()
    with Session(engine) as db:
        assert db.get(MediaFile, identity) is None
