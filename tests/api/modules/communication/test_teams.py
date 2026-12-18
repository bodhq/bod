from uuid import uuid4

import pytest

from tests.api.support.http import post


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


def test_teaching_revision_and_selection(api, clients):
    from tests.api.factories.timetable import setup_plan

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
