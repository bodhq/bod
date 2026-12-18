from uuid import uuid4

from tests.api.support.http import post


def test_conversation_participants_can_read_avatars_but_cannot_change_them(
    clients, anonymous_client
):
    owner = clients("chat_owner", {"communication.use"})
    reader = clients("chat_reader", {"communication.use"})
    stranger = clients("chat_stranger", {"communication.use"})
    conversation = post(
        owner,
        "communication/conversations",
        {
            "command_id": str(uuid4()),
            "member_ids": [str(reader.actor_id)],
        },
    )
    read = reader.get("/api/v1/communication/conversations")
    assert read.status_code == 200, read.text
    participants = read.json()[0]["participants"]
    avatars = {person["id"]: person["avatar_url"] for person in participants}
    target = avatars[str(owner.actor_id)]
    assert target
    for url in avatars.values():
        image = reader.get(url)
        assert image.status_code == 200, image.text
        assert image.headers["content-type"] in {"image/webp", "image/png"}
        assert image.headers["cache-control"] == "no-store"
    assert stranger.get(target).status_code == 403
    assert anonymous_client.get(target).status_code == 401
    changed = reader.put(
        "/api/v1/users/" + str(owner.actor_id) + "/avatar",
        content=b"image",
        headers={"Content-Type": "image/png"},
    )
    assert changed.status_code == 403, changed.text
    assert (
        reader.delete("/api/v1/users/" + str(owner.actor_id) + "/avatar").status_code
        == 403
    )
    removed = owner.post(
        "/api/v1/communication/conversations/" + conversation["id"] + "/members",
        json={
            "command_id": str(uuid4()),
            "user_id": str(reader.actor_id),
            "active": False,
        },
    )
    assert removed.status_code == 200, removed.text
    assert reader.get(target).status_code == 403


def test_roles_manager_reads_revision_and_updates_data_policy(clients):
    manager = clients("policy_manager", {"roles.manage"})
    path = "/api/v1/admin/data-policies"
    response = manager.get(path)
    assert response.status_code == 200, response.text
    policy = next(row for row in response.json() if row["dataset"] == "users.gender")
    payload = {
        "command_id": str(uuid4()),
        "expected_revision": policy["revision"],
        "purpose": "Evidence pravidel",
        "lawful_basis": "Podklad školy",
        "source": "Vnitřní předpis",
        "recipients": ["Pověření pracovníci"],
        "retention_days": 365,
        "retention_rule": "Kontrola po roce",
    }
    response = manager.put(path + "/users.gender", json=payload)
    assert response.status_code == 200, response.text
    assert response.json()["configured"] is True
    assert manager.put(path + "/users.gender", json=payload).json() == response.json()
    stale = manager.put(
        path + "/users.gender", json=payload | {"command_id": str(uuid4())}
    )
    assert stale.status_code == 409, stale.text
    assert stale.json()["error"]["reason"] == "stale_revision"
    assert manager.get("/api/v1/admin/users").status_code == 403
    reader = clients("policy_reader", {"audit.read"})
    assert reader.get(path).status_code == 200
    assert reader.put(path + "/users.gender", json=payload).status_code == 403
    outsider = clients("policy_outsider", {"profile.self.read"})
    assert outsider.get(path).status_code == 403
