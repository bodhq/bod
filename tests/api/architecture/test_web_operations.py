"""Check access to protected module routes outside the scheduling suite."""

import re
from uuid import uuid4

from server.main import app


def test_protected_web_operations_reject_anonymous_requests(anonymous_client):
    # verejne cesty, prihlasovani a rozvrh maji vlastni scenare
    protected = {
        "activities",
        "admin",
        "assignments",
        "communication",
        "forms",
        "grading",
        "incidents",
        "media",
        "notifications",
        "operations",
        "people",
        "registry",
        "reservations",
        "school-calendar",
        "accounts",
    }
    failures = []
    for path, methods in app.openapi()["paths"].items():
        if path.removeprefix("/api/v1/").split("/")[0] not in protected:
            continue
        for method in methods.keys() & {"get", "post", "put", "patch", "delete"}:
            url = re.sub(r"\{[^}]+\}", str(uuid4()), path)
            response = anonymous_client.request(method, url, json={})
            public = path == "/api/v1/notifications/push-config" and method == "get"
            if response.status_code != (200 if public else 401):
                failures.append((method, path, response.status_code))
    assert not failures, str(failures)


def test_invalid_commands_cannot_change_configuration_or_credentials(api):
    for method, path in (
        ("POST", f"auth/methods/passkeys/{uuid4()}/remove"),
        ("POST", "system/community/record-summary"),
        ("POST", "system/community/record-summary/access"),
        ("PUT", "system/configuration"),
    ):
        response = api.request(method, "/api/v1/" + path, json={})
        assert response.status_code in {403, 404, 422}, (path, response.status_code)
