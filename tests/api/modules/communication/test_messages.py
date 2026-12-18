from uuid import uuid4

from tests.api.support.http import post


def test_directory_targets(api, clients):
    from tests.api.factories.timetable import setup_plan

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
