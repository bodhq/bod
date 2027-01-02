from uuid import uuid4

import pytest

from tests.api.support.http import post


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


@pytest.mark.parametrize(
    "engine",
    ["sqlite", pytest.param("fresh", marks=pytest.mark.postgres)],
    indirect=True,
)
def test_thread_access_follows_team_membership(clients, engine):
    from tests.api.factories.forms import upload

    owner = clients(
        "teacher", {"communication.use", "media.upload", "profile.self.read"}
    )
    student = clients("student", {"communication.use", "profile.self.read"})
    team = post(
        owner,
        "communication/teams",
        dict(
            command_id=str(uuid4()),
            name="Projekt",
            kind="project",
            member_ids=[str(student.actor_id)],
        ),
    )
    team_path = "communication/teams/" + team["id"]
    channel = post(
        owner, team_path + "/channels", dict(command_id=str(uuid4()), name="Diskuse")
    )
    conversation = "communication/conversations/" + channel["conversation_id"]
    messages = conversation + "/messages"
    root = post(owner, messages, dict(command_id=str(uuid4()), body="Pokyny"))
    base = "/api/v1/communication/"
    thread = base + "threads/" + root["id"]
    state = student.get(thread).json()
    assert (
        student.put(
            thread,
            json=dict(
                command_id=str(uuid4()),
                expected_revision=state["revision"],
                following=True,
            ),
        ).status_code
        == 200
    )
    file_id = upload(owner)
    path = "/api/v1/" + messages
    content = dict(
        attachments=[dict(kind="file", file_id=file_id)], reply_to_id=root["id"]
    )
    preview = owner.post(path + "/preview", json=content).json()
    reply = post(
        owner,
        messages,
        content
        | dict(
            command_id=str(uuid4()),
            body="Exkurze",
            expected_preview_revision=preview["preview_revision"],
        ),
    )
    inbox = "/api/v1/notifications"

    def notices():
        result = student.get(inbox)
        assert result.status_code == 200
        return [
            r
            for r in result.json()["items"]
            if r["event_type"] == "communication.thread_reply"
        ]

    (notice,) = notices()
    assert notice["parameters"]["message_id"] == reply["id"]
    link = base + "messages/" + notice["parameters"]["message_id"]
    download = "/api/v1/media/files/" + file_id

    def change(active, history=None):
        response = owner.post(
            "/api/v1/" + team_path + "/members",
            json=dict(
                command_id=str(uuid4()),
                user_id=str(student.actor_id),
                active=active,
                history_access=history,
            ),
        )
        assert response.status_code == 200, response.text

    def check(visible):
        result = student.get(base + "search/messages", params={"q": "Exkurze"})
        assert result.status_code == 200
        assert [row["id"] for row in result.json()] == (
            [reply["id"]] if visible else []
        )
        assert [row["id"] for row in notices()] == ([notice["id"]] if visible else [])
        for url in (link, thread, base + "messages/" + root["id"], download):
            response = student.get(url)
            assert response.status_code == (200 if visible else 403), url
        if visible:
            assert student.get(link).json()["thread_root_id"] == root["id"]
            assert student.get(download).content == b"%PDF-1.4\n%%EOF"
        else:
            assert (
                student.post(
                    inbox + "/" + notice["id"] + "/read",
                    json=dict(command_id=str(uuid4())),
                ).status_code
                == 403
            )

    check(True)
    change(False)
    check(False)
    change(True, "since_join")
    check(False)
    new = post(owner, messages, dict(command_id=str(uuid4()), body="Nový rozvrh"))
    assert [r["id"] for r in student.get(path).json()] == [new["id"]]
    change(False)
    change(True, "all")
    check(True)
