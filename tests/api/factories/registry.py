"""Factories for registry imports and account activation."""

from uuid import uuid4

from tests.api.support.http import post


def preview_and_import(clerk, payload):
    preview = post(clerk, "school/imports/previews", payload)
    assert preview["can_confirm"] is True, preview
    command = {"command_id": str(uuid4()), "expected_revision": preview["revision"]}
    response = clerk.post(
        "/api/v1/school/imports/" + preview["id"] + "/confirm", json=command
    )
    assert response.status_code == 200, response.text
    assert (
        clerk.post(
            "/api/v1/school/imports/" + preview["id"] + "/confirm", json=command
        ).json()
        == response.json()
    )
    return response.json(), preview


def issue_and_activate(clerk, client, identity, username, roles):
    choice = {
        "people": [{"person_id": identity, "username": username, "role_codes": roles}]
    }
    preview = clerk.post("/api/v1/accounts/issue-preview", json=choice).json()
    assert preview["confirmation_available"], preview
    issued = clerk.post(
        "/api/v1/accounts/issue",
        json=choice
        | {"command_id": str(uuid4()), "expected_revision": preview["revision"]},
    )
    assert issued.status_code == 200, issued.text
    result = issued.json()["people"][0]
    path = "/api/v1/accounts/invitations/" + result["invitation_id"]
    token = clerk.get(path + "/handoff").json()["token"]
    password = "NewAccountPassword2026!"
    activated = client.post(
        "/api/v1/auth/activation/complete",
        json={"token": token, "new_password": password},
    )
    assert activated.status_code == 204, activated.text
    signed = client.post(
        "/api/v1/auth/login", json={"username": username, "password": password}
    )
    assert signed.status_code == 200, signed.text
    return result


def register(api, student):
    identity = str(student.actor_id)
    path = "/api/v1/people/" + identity
    person = api.get(path).json()
    response = api.put(
        path,
        json=dict(
            first_name="Dana",
            last_name="Nová",
            expected_revision=person["revision"],
            command_id=str(uuid4()),
        ),
    )
    return post(
        api,
        "registry/students",
        dict(
            person_id=identity,
            expected_revision=response.json()["revision"],
            command_id=str(uuid4()),
        ),
    )


def command(**values):
    return {"command_id": str(uuid4()), **values}
