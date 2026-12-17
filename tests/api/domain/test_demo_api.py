from uuid import uuid4

import pytest
from bod_school.migrations import UPGRADES
from sqlalchemy import text

from .test_communication_handoff import communication_setup as communication_setup
from .test_er_workflows import post
from .test_registry_reporting import registry as registry


@pytest.mark.postgres
@pytest.mark.parametrize("revision", [25, 28])
def test_restore_reports(registry, engine, revision):
    with engine.begin() as conn:
        for name in (
            "registry_ministry_receipts",
            "registry_collection_snapshots",
            "registry_profile_confirmations",
            "registry_official_code_lists",
            "registry_reporting_records",
        ):
            conn.execute(text(f"DROP TABLE {name}"))
        for upgrade in UPGRADES[revision - 1 :]:
            upgrade(conn)
    response = registry["clerk"].get("/api/v1/registry/students")
    assert response.status_code == 200
    assert registry["student"]["id"] in {s["id"] for s in response.json()}


def test_team_list_revision(clients):
    owner = clients("teacher", {"communication.use"})
    pupil = clients("student", {"communication.use"})
    team = post(
        owner,
        "communication/teams",
        dict(
            command_id=str(uuid4()),
            name="Projekt",
            kind="project",
            member_ids=[str(pupil.actor_id)],
        ),
    )
    path = "/api/v1/communication/teams"
    row = owner.get(path).json()[0]
    assert team["revision"] == row["revision"]
    archive = path + "/" + team["id"] + "/archive"

    def command(revision):
        return dict(command_id=str(uuid4()), expected_revision=revision)

    assert pupil.post(archive, json=command(row["revision"])).status_code == 403
    assert owner.post(archive, json=command(row["revision"])).status_code == 200
    assert owner.post(archive, json=command(row["revision"])).status_code == 409


def test_directory_targets(api, clients):
    from .test_er_workflows import setup_plan

    teacher = clients(
        "teacher", {"communication.use", "forms.write", "communication.mention_all"}
    )
    pupil = clients("student", {"communication.use"})
    other = clients("teacher", {"communication.use"})
    plan = setup_plan(api, teacher, pupil)
    path = "/api/v1/school/recipient-directory"
    params = dict(
        group_id=plan["group"]["id"], on_date="2026-09-01", purpose="communication"
    )
    response = teacher.get(path + "/preview", params=params)
    assert response.status_code == 200, response.text
    page = response.json()
    assert page["total"] == page["addressable"] == 1
    row = page["items"][0]
    assert row["identity_type"] == "account" and row["id"] == str(pupil.actor_id)
    assert teacher.get(path, params=params).json() == page["items"]
    assert other.get(path, params=params).status_code == 403
    assert pupil.get(path, params=params).status_code == 403
    chat = post(
        teacher,
        "communication/conversations",
        dict(
            command_id=str(uuid4()),
            title="Výuka",
            member_ids=[str(pupil.actor_id), str(other.actor_id)],
        ),
    )
    route = "communication/conversations/" + chat["id"]
    groups = [
        dict(type="group", group_id=params["group_id"], on_date=params["on_date"])
    ] * 2
    assert (
        teacher.post("/api/v1/" + route + "/mentions/preview", json=groups).json()[
            "addressable"
        ]
        == 1
    )
    send = dict(command_id=str(uuid4()), content=groups, body="Výuka")
    assert pupil.post("/api/v1/" + route + "/messages", json=send).status_code == 403
    assert post(teacher, route + "/messages", send)["mention_user_ids"] == [
        str(pupil.actor_id)
    ]
    api = "/api/v1/" + route
    revision = teacher.post(api + "/mentions/preview", json=groups).json()[
        "audience_revision"
    ]
    removed = teacher.post(
        api + "/members",
        json=dict(command_id=str(uuid4()), user_id=str(pupil.actor_id), active=False),
    )
    assert removed.status_code == 200, removed.text
    stale = teacher.post(
        api + "/messages",
        json=send | dict(command_id=str(uuid4()), expected_audience_revision=revision),
    )
    assert stale.status_code == 409, stale.text
    params["purpose"] = "forms"
    assert teacher.get(path, params=params).json()[0]["identity_type"] == "person"


def test_edit_mentions_and_roots(clients):
    author = clients("teacher", {"communication.use"})
    pupils = [clients("student", {"communication.use"}) for _ in range(3)]
    ids = [str(p.actor_id) for p in pupils]
    conversation = post(
        author,
        "communication/conversations",
        dict(command_id=str(uuid4()), member_ids=ids, title="Skupina"),
    )
    path = "communication/conversations/" + conversation["id"] + "/messages"

    def parts(second):
        return [
            dict(type="mention", user_id=ids[0]),
            dict(type="text", text=" \n"),
            dict(type="mention", user_id=second),
        ]

    row = post(
        author,
        path,
        dict(
            command_id=str(uuid4()),
            body="Text",
            content=parts(ids[1]),
            mention_user_ids=ids[:2],
        ),
    )
    edit = dict(
        command_id=str(uuid4()),
        body="Text",
        content=parts(ids[2]),
        expected_revision=row["revision"],
    )
    detail = "/api/v1/communication/messages/" + row["id"]
    for _ in range(2):
        result = author.post(detail + "/edit", json=edit)
        assert result.status_code == 200, result.text
    message = author.get(detail).json()
    assert " \n" in message["body"]
    assert set(message["mention_user_ids"]) == {ids[0], ids[2]}
    post(
        author,
        path,
        dict(command_id=str(uuid4()), body="Odpověď", reply_to_id=row["id"]),
    )
    roots = pupils[0].get("/api/v1/" + path, params={"roots_only": True}).json()
    assert [r["id"] for r in roots] == [row["id"]]
    chats = (
        pupils[0]
        .get(
            "/api/v1/communication/conversations",
            params={"scope": "chats", "unread_only": True},
        )
        .json()
    )
    assert [c["id"] for c in chats] == [conversation["id"]]


def test_member_batch_and_private_channels(clients):
    owner = clients("teacher", {"communication.use"})
    pupil = clients("student", {"communication.use"})
    other = clients("student", {"communication.use"})
    team = post(
        owner,
        "communication/teams",
        dict(
            command_id=str(uuid4()),
            name="Projekt",
            kind="project",
            member_ids=[str(other.actor_id)],
        ),
    )
    path = "communication/teams/" + team["id"]
    for mode in ("private", "announcement"):
        post(
            owner,
            path + "/channels",
            dict(command_id=str(uuid4()), name=mode, mode=mode),
        )
    root = "/api/v1/" + path
    selection = dict(user_ids=[str(pupil.actor_id)], history_access="all")

    def preview(data):
        result = owner.post(root + "/members/preview", json=data)
        assert result.status_code == 200, result.text
        return result.json()

    plan = preview(selection)
    assert plan["confirmation_available"], plan
    assert sorted(plan["channels"].values()) == [0, 1]
    command = dict(
        command_id=str(uuid4()),
        expected_revision=plan["preview_revision"],
        selection=selection,
    )
    bad = selection | dict(user_ids=[str(pupil.actor_id), str(uuid4())])
    blocked = preview(bad)
    assert not blocked["confirmation_available"]
    assert (
        owner.post(
            root + "/members/confirm",
            json=dict(
                command_id=str(uuid4()),
                selection=bad,
                expected_revision=blocked["preview_revision"],
            ),
        ).status_code
        == 422
    )
    assert len(owner.get(root + "/members").json()) == 2
    for _ in range(2):
        result = owner.post(root + "/members/confirm", json=command)
        assert result.status_code == 200, result.text
        assert result.json() == plan
    assert (
        owner.post(
            root + "/members/confirm", json=command | dict(command_id=str(uuid4()))
        ).status_code
        == 409
    )
    for client in (pupil, other):
        channels = client.get(root + "/channels").json()
        assert [c["mode"] for c in channels] == ["announcement"]
        assert not channels[0]["can_write"]
        chats = client.get(
            "/api/v1/communication/conversations", params={"scope": "channels"}
        ).json()
        assert len(chats) == 1 and chats[0]["channel"]["team_id"] == team["id"]
        assert (
            client.post(
                "/api/v1/communication/conversations/"
                + channels[0]["conversation_id"]
                + "/messages",
                json=dict(command_id=str(uuid4()), body="Ahoj"),
            ).status_code
            == 403
        )

    rules = root + "/channels/" + channels[0]["id"] + "/permissions"
    selection = {
        "rules": [{"user_id": str(pupil.actor_id), "can_read": True, "can_write": True}]
    }
    plan = owner.post(rules + "/preview", json=selection).json()
    assert plan["confirmation_available"], plan
    assert not pupil.get(root + "/channels").json()[0]["can_write"]
    confirmed = owner.post(
        rules + "/confirm",
        json=dict(
            command_id=str(uuid4()),
            expected_revision=plan["preview_revision"],
            selection=selection,
        ),
    )
    assert confirmed.status_code == 200, confirmed.text
    assert pupil.get(root + "/channels").json()[0]["can_write"]

    inherited = {
        "inherited_rules": [dict(role="member", can_read=False, can_write=False)]
    }
    plan = owner.post(rules + "/preview", json=inherited).json()
    assert plan["confirmation_available"], plan
    result = owner.post(
        rules + "/confirm",
        json=dict(
            command_id=str(uuid4()),
            expected_revision=plan["preview_revision"],
            selection=inherited,
        ),
    )
    assert result.status_code == 200, result.text
    assert not other.get(root + "/channels").json()
    assert pupil.get(root + "/channels").json()[0]["can_write"]


def test_team_avatar(clients, tmp_path, monkeypatch):
    from base64 import b64encode
    from io import BytesIO

    from bod_core.config import settings
    from PIL import Image

    monkeypatch.setattr(settings, "media_root", tmp_path)
    owner = clients("teacher", {"communication.use"})
    pupil = clients("student", {"communication.use"})
    team = post(
        owner,
        "communication/teams",
        dict(
            command_id=str(uuid4()),
            name="Projekt",
            kind="project",
            member_ids=[str(pupil.actor_id)],
        ),
    )
    path = "/api/v1/communication/teams/" + team["id"]
    data = BytesIO()
    Image.new("RGB", (4, 4)).save(data, format="PNG")
    command = dict(
        command_id=str(uuid4()),
        expected_revision=team["revision"],
        name="Projekt 2",
        avatar_action="replace",
        image_base64=b64encode(data.getvalue()).decode(),
    )
    result = owner.put(path + "/identity", json=command)
    assert result.status_code == 200, result.text
    avatar = result.json()["avatar_url"]
    assert pupil.get(avatar).headers["content-type"] == "image/webp"
    assert (
        owner.post(
            path + "/members",
            json=dict(
                command_id=str(uuid4()), user_id=str(pupil.actor_id), active=False
            ),
        ).status_code
        == 200
    )
    assert pupil.get(avatar).status_code == 403
    assert owner.get(avatar).status_code == 200


def test_ordered_attachments(communication_setup, clients, tmp_path, monkeypatch):
    from io import BytesIO

    from bod_core.config import settings
    from PIL import Image

    from .test_form_answer_types import create_version, upload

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

    from .test_form_answer_types import upload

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


def test_follow_thread_and_read_replies(clients):
    author = clients("teacher", {"communication.use"})
    pupil = clients("student", {"communication.use"})
    chat = post(
        author,
        "communication/conversations",
        dict(
            command_id=str(uuid4()), member_ids=[str(pupil.actor_id)], title="Projekt"
        ),
    )
    path = "communication/conversations/" + chat["id"]
    root = post(author, path + "/messages", dict(command_id=str(uuid4()), body="Úvod"))
    thread = "/api/v1/communication/threads/" + root["id"]
    state = pupil.get(thread).json()
    response = pupil.put(
        thread,
        json=dict(
            command_id=str(uuid4()), expected_revision=state["revision"], following=True
        ),
    )
    assert response.status_code == 200, response.text
    reply = post(
        author,
        path + "/messages",
        dict(command_id=str(uuid4()), body="Odpověď", reply_to_id=root["id"]),
    )
    read = pupil.post(
        "/api/v1/" + path + "/read",
        json=dict(
            command_id=str(uuid4()), through_sequence=reply["sequence"], roots_only=True
        ),
    )
    assert read.status_code == 200, read.text
    assert (
        pupil.get("/api/v1/communication/conversations").json()[0]["unread_count"] == 1
    )
    response = pupil.put(
        thread,
        json=dict(
            command_id=str(uuid4()),
            expected_revision=response.json()["revision"],
            through_sequence=reply["sequence"],
        ),
    )
    assert response.status_code == 200, response.text
    assert (
        pupil.get("/api/v1/communication/conversations").json()[0]["unread_count"] == 0
    )


def test_teaching_revision_and_selection(api, clients):
    from .test_er_workflows import setup_plan

    teacher = clients("teacher", {"communication.use"})
    pupil = clients("student", {"communication.use"})
    data = setup_plan(api, teacher, pupil)
    context = dict(
        school_year_id=data["group"]["school_year_id"],
        subject_id=data["subject"]["id"],
        group_id=data["group"]["id"],
        context_date="2026-09-01",
    )
    path = "/api/v1/communication/teams"
    preview = teacher.get(path + "/teaching-preview", params=context).json()
    assert preview["students"][0]["handle"] == "@u" + pupil.actor_id.hex[:12]
    assert preview["pending_activation_count"] == 0
    command = dict(
        command_id=str(uuid4()),
        name="Projekt",
        kind="teaching",
        member_ids=[str(pupil.actor_id)],
        expected_preview_revision=preview["preview_revision"],
        **context,
    )
    assert (
        teacher.post(
            path, json=command | dict(expected_preview_revision="0" * 64)
        ).status_code
        == 409
    )
    created = teacher.post(path, json=command)
    assert created.status_code == 201, created.text
    team_path = path + "/" + created.json()["id"]
    channel = teacher.post(
        team_path + "/channels",
        json=dict(command_id=str(uuid4()), name="Učitelé", mode="private"),
    ).json()
    params = dict(on_date=context["context_date"], history_access="since_join")
    snapshot = teacher.get(team_path + "/sync-preview", params=params).json()
    assert snapshot["channel_additions"] == {channel["id"]: 0}
    assert (
        teacher.put(
            team_path + "/channels/" + channel["id"] + "/identity",
            json=dict(
                command_id=str(uuid4()),
                expected_revision=channel["revision"],
                name="Porada",
                archived=True,
                position=1,
            ),
        ).status_code
        == 200
    )
    sync = dict(
        **params,
        command_id=str(uuid4()),
        expected_preview_revision=snapshot["preview_revision"],
    )
    assert teacher.post(team_path + "/sync", json=sync).status_code == 409
    latest = teacher.get(team_path + "/sync-preview", params=params).json()
    sync["expected_preview_revision"] = latest["preview_revision"]
    response = teacher.post(team_path + "/sync", json=sync)
    assert response.status_code == 200, response.text
    assert teacher.post(team_path + "/sync", json=sync).json() == response.json()
    group = post(
        api,
        "school/teaching-groups",
        dict(
            name="Výběr",
            school_year_id=context["school_year_id"],
            membership_mode="explicit",
        ),
    )
    path = "/api/v1/school/teaching-groups/" + group["id"] + "/memberships"
    selection = dict(student_ids=[str(pupil.actor_id)], on_date="2026-09-01")
    preview = api.post(path + "/preview", json=selection).json()
    assert preview["confirmation_available"], preview
    payload = dict(
        command_id=str(uuid4()),
        expected_revision=preview["preview_revision"],
        selection=selection,
    )
    result = api.post(path + "/confirm", json=payload)
    assert result.status_code == 200, result.text
    assert result.json()["added"] == selection["student_ids"]


def test_since_join_history(clients):
    owner = clients("teacher", {"communication.use"})
    pupil = clients("student", {"communication.use"})
    team = post(
        owner,
        "communication/teams",
        dict(command_id=str(uuid4()), name="Historie", kind="project"),
    )
    path = "communication/teams/" + team["id"]
    channel = post(
        owner, path + "/channels", dict(command_id=str(uuid4()), name="Diskuse")
    )
    messages = "communication/conversations/" + channel["conversation_id"] + "/messages"

    def change(active):
        result = owner.post(
            "/api/v1/" + path + "/members",
            json=dict(
                command_id=str(uuid4()),
                user_id=str(pupil.actor_id),
                active=active,
                history_access="since_join" if active else None,
            ),
        )
        assert result.status_code == 200, result.text

    old = post(owner, messages, dict(command_id=str(uuid4()), body="Skryté"))
    change(True)
    post(
        owner,
        messages,
        dict(command_id=str(uuid4()), body="Skryté vlákno", reply_to_id=old["id"]),
    )
    new = post(owner, messages, dict(command_id=str(uuid4()), body="Nové"))
    assert [r["id"] for r in pupil.get("/api/v1/" + messages).json()] == [new["id"]]
    assert pupil.get("/api/v1/communication/messages/" + old["id"]).status_code == 403
    assert (
        pupil.get(
            "/api/v1/communication/search/messages", params={"q": "Skryté"}
        ).json()
        == []
    )
    assert (
        pupil.get("/api/v1/communication/conversations").json()[0]["unread_count"] == 1
    )
    change(False)
    change(True)
    assert pupil.get("/api/v1/" + messages).json() == []


def test_ownership_and_archive(clients):
    first = clients("teacher", {"communication.use"})
    second = clients("teacher", {"communication.use"})
    team = post(
        first,
        "communication/teams",
        dict(
            command_id=str(uuid4()),
            name="Projekt",
            kind="project",
            member_ids=[str(second.actor_id)],
        ),
    )
    path = "communication/teams/" + team["id"]
    channel = post(
        first,
        path + "/channels",
        dict(command_id=str(uuid4()), name="Porada", mode="private"),
    )
    url = "/api/v1/" + path

    def cmd(row):
        return dict(command_id=str(uuid4()), expected_revision=row["revision"])

    choices = {
        i["user_id"]: i["allowed_owner_actions"]
        for i in first.get(url + "/members").json()
    }
    assert choices[str(second.actor_id)] == ["add_owner", "transfer"]
    assert choices[str(first.actor_id)] == []
    move = cmd(team) | dict(
        operation="transfer", user_id=str(second.actor_id), history_access="since_join"
    )
    for _ in range(2):
        result = first.post(url + "/ownership", json=move)
        assert result.status_code == 200, result.text
        assert result.json()["my_role"] == "member"
    assert first.get(url + "/history").status_code == 403
    history = second.get(url + "/history")
    assert history.status_code == 200, history.text
    assert len(history.json()) == 2
    assert first.get(url + "/channels").json() == []
    assert len(second.get(url + "/channels").json()) == 1
    updated = second.put(
        url + "/channels/" + channel["id"] + "/identity",
        json=cmd(channel) | dict(name="Porada", archived=True, position=3),
    )
    assert updated.status_code == 200, updated.text
    assert not updated.json()["can_write"]
    archived = second.post(url + "/archive", json=cmd(result.json())).json()
    assert (
        second.post(url + "/restore", json=cmd(archived)).json()["archived_at"] is None
    )


def test_planning_batches(api, clients):
    from .test_er_workflows import setup_plan

    data = setup_plan(api, clients("teacher", set()), clients("student", set()))
    post(api, "rooms/room-types", {"code": "LABX", "name": "Laboratoř"})
    rooms = [
        post(api, "rooms", dict(code=code, capacity=32, room_type_code="LABX"))["id"]
        for code in ["R01", "R02"]
    ]
    pair = dict(from_room_id=rooms[0], to_room_id=rooms[1])
    path = "/api/v1/rooms/transfer-times/"

    def confirm(url, request, wrapped=False):
        result = api.post(url + "preview", json=request)
        assert result.status_code == 200, result.text
        plan = result.json()
        assert plan["confirmation_available"], plan
        cmd = dict(
            expected_revision=plan["preview_revision"], command_id=str(uuid4())
        ) | ({"selection": request} if wrapped else request)
        result = api.post(url + "confirm", json=cmd)
        assert result.status_code == 200, result.text
        assert api.post(url + "confirm", json=cmd).json() == result.json()
        return result.json()

    times = {"changes": [pair | dict(seconds=42, source="Měření")]}
    confirm(path, times, True)
    assert api.post(path + "preview", json=times).json()["changes"] == []
    confirm(
        path,
        dict(
            distance_model_id=data["distances"]["id"],
            changes=[pair | dict(relative_cost=1.5)],
        ),
        True,
    )
    assignment = data["assignment"].copy()
    identity = assignment.pop("id")
    load = dict(
        assignment_id=identity,
        assignment=assignment,
        periods={data["weeks"][0]["id"]: 2},
    )
    url = "/api/v1/timetable/teaching-plans/" + data["plan"]["id"] + "/workloads/"
    result = confirm(url, {"changes": [load]})
    assert result["assignment_ids"] == [identity]


def test_occurrence_reservation(api, clients):
    from .test_er_workflows import setup_plan

    data = setup_plan(api, clients("teacher", set()), clients("student", set()))
    interval = dict(
        starts_at="2027-01-05T08:00:00+01:00", ends_at="2027-01-05T08:45:00+01:00"
    )
    event = post(
        api,
        "school-calendar/events",
        dict(
            command_id=str(uuid4()),
            title="Projekt",
            target_group_ids=[data["group"]["id"]],
            **interval,
        ),
    )
    next_day = {k: v.replace("01-05", "01-06") for k, v in interval.items()}
    occurrence = post(
        api,
        "school-calendar/events/" + event["id"] + "/occurrences",
        dict(command_id=str(uuid4()), **next_day),
    )
    resource = post(
        api,
        "reservations/resources",
        dict(command_id=str(uuid4()), name="Projektor", kind="equipment"),
    )
    reservation = post(
        api,
        "reservations",
        dict(
            command_id=str(uuid4()),
            purpose="Projekt",
            resource_id=resource["id"],
            event_occurrence_id=occurrence["id"],
            **next_day,
        ),
    )
    result = api.get(
        "/api/v1/reservations/event-occurrences/" + occurrence["id"] + "/impact",
        params=interval,
    )
    assert result.status_code == 200, result.text
    assert result.json()[0]["reservation_id"] == reservation["id"]
    assert result.json()[0]["can_move"]
    preview = api.post(
        "/api/v1/timetable/calendar-events/" + event["id"] + "/move-preview",
        json=interval | dict(occurrence_id=occurrence["id"]),
    )
    assert preview.status_code == 200, preview.text
    assert preview.json()["reservation_moves"][0]["revision"] == reservation["revision"]
    assert preview.json()["reservation_decision"] == "review"
    assert (
        api.get("/api/v1/reservations").json()[0]["revision"] == reservation["revision"]
    )

    booking = post(
        api,
        "reservations",
        dict(
            command_id=str(uuid4()),
            purpose="Jiná akce",
            resource_id=resource["id"],
            **interval,
        ),
    )
    path = "/api/v1/timetable/calendar-events/" + event["id"] + "/move-preview"
    proposal = interval | dict(occurrence_id=occurrence["id"])
    conflict = api.post(path, json=proposal)
    assert conflict.json()["reservation_decision"] == "conflict"
    assert booking["id"] not in conflict.text
    assert conflict.json()["reservation_moves"][0]["can_move"] is False
    assert not conflict.json()["applied"]


def test_channel_acknowledgement(communication_setup):
    author, pupil, assignment, _ = communication_setup
    team = post(
        author,
        "communication/teams",
        dict(
            command_id=str(uuid4()),
            name="Projekt",
            kind="project",
            member_ids=[str(pupil.actor_id)],
        ),
    )
    channel = post(
        author,
        "communication/teams/" + team["id"] + "/channels",
        dict(command_id=str(uuid4()), name="Úkoly", mode="announcement"),
    )
    payload = dict(
        assignment_id=assignment["id"],
        channel_ids=[channel["id"]],
        require_acknowledgement=True,
    )
    root = "/api/v1/communication/"
    plan = author.post(root + "announcements/preview", json=payload)
    assert plan.status_code == 200, plan.text
    result = author.post(
        root + "announcements/confirm",
        json=dict(
            command_id=str(uuid4()),
            selection=payload,
            expected_revision=plan.json()["preview_revision"],
        ),
    )
    assert result.status_code == 200, result.text
    work = pupil.get(root + "channels/" + channel["id"] + "/work")
    assert work.status_code == 200, work.text
    assert work.json()[0]["source_id"] == assignment["id"]
    assert work.json()[0]["action"] == "open"
    path = root + "messages/" + result.json()["message_ids"][0] + "/acknowledgement"
    page = path + "s/recipients"
    assert pupil.get(page).status_code == 403
    assert author.get(page).json()["pending"] == 1
    assert pupil.get(path + "s").status_code == 403
    assert author.get(path + "s").json() == {str(pupil.actor_id): None}
    pending = root + "announcements/pending"
    assert author.get(pending).json()["items"] == []
    open_items = pupil.get(pending)
    assert open_items.status_code == 200, open_items.text
    assert [item["message_id"] for item in open_items.json()["items"]] == result.json()[
        "message_ids"
    ]
    assert pupil.get(pending).json() == open_items.json()
    stamp = pupil.put(path).json()
    assert author.get(page).json()["confirmed"] == 1
    assert pupil.get(pending).json()["items"] == []
    assert stamp[str(pupil.actor_id)]
    assert pupil.put(path).json() == stamp == author.get(path + "s").json()


def test_concurrent_owner_batches(clients):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier

    owners = [clients("teacher", {"communication.use"}) for _ in range(2)]
    pupils = [clients("student", {"communication.use"}) for _ in owners]
    team = post(
        owners[0],
        "communication/teams",
        dict(
            command_id=str(uuid4()),
            name="Projekt",
            kind="project",
            member_ids=[str(owners[1].actor_id)],
        ),
    )
    url = "/api/v1/communication/teams/" + team["id"]
    result = owners[0].post(
        url + "/ownership",
        json=dict(
            command_id=str(uuid4()),
            expected_revision=team["revision"],
            operation="add_owner",
            user_id=str(owners[1].actor_id),
            history_access="all",
        ),
    )
    assert result.status_code == 200, result.text
    barrier = Barrier(2)

    def confirm(i):
        selection = dict(
            user_ids=[str(pupils[i].actor_id)], history_access="since_join"
        )
        plan = owners[i].post(url + "/members/preview", json=selection).json()
        barrier.wait(timeout=10)
        return (
            owners[i]
            .post(
                url + "/members/confirm",
                json=dict(
                    command_id=str(uuid4()),
                    selection=selection,
                    expected_revision=plan["preview_revision"],
                ),
            )
            .status_code
        )

    with ThreadPoolExecutor(2) as pool:
        assert sorted(pool.map(confirm, range(2))) == [200, 409]
    assert len(owners[0].get(url + "/members").json()) == 3


def test_channel_pinning_is_independent_of_moderation(clients):
    owner = clients("teacher", {"communication.use"})
    peer = clients("teacher", {"communication.use"})
    team = post(
        owner,
        "communication/teams",
        dict(
            command_id=str(uuid4()),
            name="Projekt",
            kind="project",
            member_ids=[str(peer.actor_id)],
        ),
    )
    channels = "communication/teams/" + team["id"] + "/channels"
    channel = post(
        owner,
        channels,
        dict(command_id=str(uuid4()), name="Oznámení", mode="announcement"),
    )
    path = "/api/v1/" + channels + "/" + channel["id"] + "/permissions"
    message = post(
        owner,
        "communication/conversations/" + channel["conversation_id"] + "/messages",
        dict(command_id=str(uuid4()), body="Třídní schůzky"),
    )
    url = "/api/v1/communication/messages/" + message["id"]

    def grant(pin, moderate):
        result = owner.post(
            path,
            json=dict(
                command_id=str(uuid4()),
                user_id=str(peer.actor_id),
                can_read=True,
                can_write=False,
                can_pin=pin,
                can_moderate=moderate,
            ),
        )
        assert result.status_code == 200, result.text
        row = peer.get("/api/v1/" + channels).json()[0]
        assert (row["can_pin"], row["can_moderate"]) == (pin, moderate)

    def hide():
        return peer.post(
            url + "/hide",
            json=dict(
                command_id=str(uuid4()),
                expected_revision=message["revision"],
                reason="Omylem zveřejněno",
            ),
        )

    grant(True, False)
    assert (
        peer.post(
            url + "/pin", json=dict(command_id=str(uuid4()), active=True)
        ).status_code
        == 200
    )
    assert hide().status_code == 403
    grant(False, True)
    assert (
        peer.post(
            url + "/pin", json=dict(command_id=str(uuid4()), active=False)
        ).status_code
        == 403
    )
    assert hide().status_code == 200


@pytest.mark.postgres
def test_demo_readiness_is_read_only(engine, clients, monkeypatch):
    from bod_core.config import settings
    from bod_core.migrations import migrate
    from cryptography.fernet import Fernet
    from pydantic import SecretStr
    from server.database import convert_legacy
    from server.scripts import check_demo

    clients("teacher", {"communication.use", "classbook.read"}, username="checkteacher")
    migrate(engine, legacy_upgrade=convert_legacy)
    monkeypatch.setattr(check_demo, "engine", engine)
    monkeypatch.setattr(
        settings, "credential_encryption_key", SecretStr(Fernet.generate_key().decode())
    )
    monkeypatch.setattr(settings, "smtp_host", None)
    result = check_demo.report(
        {"teacher": "checkteacher", "student": "notfound"}, email=True
    )
    assert result["credential_key_valid"]
    assert not result["smtp_configured"] and not result["ready"]
    assert "checkteacher" not in str(result)
    assert "accounts" in result["database"], result
    assert result["database"]["accounts"]["teacher"]["ready"], result
    assert result["database"]["accounts"]["student"]["reason"] == "account_missing"


def test_independent_quote_and_thread(clients):
    author = clients("teacher", {"communication.use"})
    pupil = clients("student", {"communication.use"})
    team = post(
        author,
        "communication/teams",
        dict(
            command_id=str(uuid4()),
            name="Projekt",
            kind="project",
            member_ids=[str(pupil.actor_id)],
        ),
    )
    url = "/api/v1/communication/teams/" + team["id"] + "/members"
    assert all(not m["allowed_owner_actions"] for m in author.get(url).json())
    assert all(m["owner_action_reason"] is None for m in pupil.get(url).json())
    chat = post(
        author,
        "communication/conversations",
        dict(
            command_id=str(uuid4()), member_ids=[str(pupil.actor_id)], title="Projekt"
        ),
    )
    path = "communication/conversations/" + chat["id"]
    root = post(author, path + "/messages", dict(command_id=str(uuid4()), body="A"))
    data = dict(
        command_id=str(uuid4()), body="B", destination="main", reply_to_id=root["id"]
    )
    quote = post(author, path + "/messages", data)
    assert quote["thread_root_id"] is None
    assert post(author, path + "/messages", data)["id"] == quote["id"]
    reply = post(
        author,
        path + "/messages",
        dict(
            command_id=str(uuid4()),
            body="C",
            destination="thread",
            thread_root_id=root["id"],
            reply_to_id=quote["id"],
        ),
    )
    roots = pupil.get("/api/v1/" + path + "/messages?roots_only=true").json()
    listing = pupil.get("/api/v1/communication/threads?scope=unread").json()
    assert listing["items"][0]["root_id"] == root["id"]
    assert listing["items"][0]["unread_count"] == 1
    assert {row["body"]: row["thread_reply_count"] for row in roots} == {"A": 1, "B": 0}
    assert (
        pupil.post(
            "/api/v1/" + path + "/read",
            json=dict(
                command_id=str(uuid4()),
                through_sequence=reply["sequence"],
                roots_only=True,
            ),
        ).status_code
        == 200
    )
    assert (
        pupil.get("/api/v1/communication/conversations").json()[0]["unread_count"] == 1
    )


@pytest.mark.parametrize("existing", [True, False])
def test_owner_emergency_recovery(clients, existing):
    owner = clients("teacher", {"communication.use"})
    successor = clients("teacher", {"communication.use"})
    admin = clients("admin", {"communication.manage", "users.manage"})
    team = post(
        owner,
        "communication/teams",
        dict(
            command_id=str(uuid4()),
            name="Projekt",
            kind="project",
            member_ids=[str(successor.actor_id)] if existing else [],
        ),
    )
    root = "/api/v1/communication/teams/"
    impact = root + "ownership-impact/" + str(owner.actor_id)
    assert successor.get(impact).status_code == 403
    plan = admin.get(impact).json()[0]
    assert plan["candidates"] == ([str(successor.actor_id)] if existing else [])
    url = "/api/v1/admin/users/" + str(owner.actor_id)
    assert admin.patch(url, json={"role_codes": []}).status_code == 409
    assert admin.patch(url, json={"is_active": False}).status_code == 409
    blocked = admin.patch(url, json={"is_active": False, "emergency_block": True})
    assert blocked.status_code == 200, blocked.text
    data = dict(
        command_id=str(uuid4()),
        operation="transfer",
        user_id=str(successor.actor_id),
        history_access="since_join",
        expected_revision=plan["revision"],
    )
    move = root + team["id"] + "/succession/" + str(owner.actor_id)
    response = admin.post(move, json=data)
    assert response.status_code == 200, response.text
    assert admin.post(move, json=data).json() == response.json()
    assert admin.get(impact).json() == []
