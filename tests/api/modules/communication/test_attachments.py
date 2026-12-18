from uuid import uuid4


def test_ordered_attachments(communication_setup, clients, tmp_path, monkeypatch):
    from io import BytesIO

    from bod_core.config import settings
    from PIL import Image

    from tests.api.factories.forms import create_version, upload

    monkeypatch.setattr(settings, "media_root", tmp_path)
    author, pupil, assignment, conversation = communication_setup
    clients("teacher", {"profile.self.update", "profile.self.read", "forms.write"})
    clients("student", {"forms.read"})
    _, form = create_version(author, pupil)
    data = BytesIO()
    Image.new("RGB", (4, 4)).save(data, format="PNG")
    image = author.post(
        "/api/v1/media/uploads",
        content=data.getvalue(),
        headers={
            "Content-Type": "image/png",
            "X-Filename": "photo.png",
            "X-Command-ID": str(uuid4()),
        },
    )
    assert image.status_code == 201, image.text
    file_id = upload(author)
    path = "/api/v1/communication/conversations/" + conversation["id"] + "/messages"
    root = author.post(path, json=dict(command_id=str(uuid4()), body="Úvod")).json()
    attachments = [
        dict(
            kind="reference",
            source_type="school_assignments",
            source_id=assignment["id"],
        ),
        dict(kind="file", file_id=file_id),
        dict(kind="file", file_id=image.json()["id"], alt_text="Zapojení"),
        dict(kind="reference", source_type="form_versions", source_id=form["id"]),
    ]
    preview = author.post(
        path + "/preview", json={"attachments": attachments, "reply_to_id": root["id"]}
    ).json()
    assert preview["confirmation_available"], preview
    payload = dict(
        command_id=str(uuid4()),
        attachments=attachments,
        reply_to_id=root["id"],
        expected_preview_revision=preview["preview_revision"],
    )
    response = author.post(path, json=payload)
    assert response.status_code == 201, response.text
    assert author.post(path, json=payload).json() == response.json()
    message = pupil.get(path).json()[0]
    shared = path.removesuffix("/messages") + "/shared"
    page = pupil.get(shared, params={"limit": 2}).json()
    assert page["next_offset"] == 2
    image_page = pupil.get(shared, params={"kind": "image", "q": "photo"}).json()
    assert [i["message_id"] for i in image_page["items"]] == [message["id"]]
    assert message["thread_root_id"] == root["id"]
    assert [r["kind"] for r in message["attachments"]] == [
        "reference",
        "file",
        "file",
        "reference",
    ]
    assert message["attachments"][0]["card"]["display_title"] == "Rovnice"
    assert message["attachments"][1]["file_id"] == file_id
    attachments.reverse()
    preview = author.post(
        path + "/preview",
        json=dict(
            attachments=attachments, message_id=message["id"], reply_to_id=root["id"]
        ),
    ).json()
    edit = author.post(
        "/api/v1/communication/messages/" + message["id"] + "/edit",
        json=dict(
            body="Změna",
            command_id=str(uuid4()),
            expected_revision=message["revision"],
            attachments=attachments,
            expected_preview_revision=preview["preview_revision"],
        ),
    )
    assert edit.status_code == 200, edit.text
    assert pupil.get(path).json()[0]["attachments"][0]["source_id"] == form["id"]
    results = pupil.get(
        "/api/v1/communication/search/messages", params={"has_attachments": True}
    )
    assert results.status_code == 200, results.text
    assert len(results.json()[0]["attachments"]) == 4
    assert [r["kind"] for r in pupil.get(path).json()[0]["attachments"]] == [
        "reference",
        "file",
        "file",
        "reference",
    ]

    removed = author.post(
        path.removesuffix("/messages") + "/members",
        json=dict(command_id=str(uuid4()), user_id=str(pupil.actor_id), active=False),
    )
    assert removed.status_code == 200, removed.text
    assert (
        author.post(path, json=payload | dict(command_id=str(uuid4()))).status_code
        == 409
    )


def test_media_permission_and_private_draft(
    communication_setup, clients, tmp_path, monkeypatch
):
    from bod_core.config import settings

    from tests.api.factories.forms import upload

    monkeypatch.setattr(settings, "media_root", tmp_path)
    teacher, pupil, task, _ = communication_setup
    clients("student", {"media.upload", "assignments.submit"})
    clients("teacher", {"profile.self.read"})
    files = [upload(pupil), upload(pupil)]
    path = "/api/v1/assignments/" + task["id"] + "/draft"
    saved = pupil.put(
        path, json=dict(command_id=str(uuid4()), text="Text", file_ids=files)
    )
    assert saved.status_code == 200, saved.text
    assert pupil.get(path).json()["file_ids"] == files
    for identity in files:
        download = "/api/v1/media/files/" + identity
        assert teacher.get(download).status_code == 403
        assert pupil.get(download).status_code == 200
