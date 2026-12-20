from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient


def test_read_health_ok(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_read_health_unhealthy(client: TestClient) -> None:
    with patch("server.main.engine") as mock_engine:
        mock_engine.connect.side_effect = Exception("DB down")
        response = client.get("/health")
        assert response.status_code == 503
        assert response.json()["status"] == "unhealthy"


def test_shutdown_stops_push_even_if_delivery_fails() -> None:
    from server.main import app

    with (
        patch("server.main.init_db"),
        patch("bod_core.notifications.push.start"),
        patch("bod_core.notifications.push.stop") as stop_push,
        patch("bod_core.auth.delivery.start"),
        patch("bod_core.auth.delivery.stop", side_effect=RuntimeError("shutdown")),
        patch("bod_core.modules.run_hooks"),
        pytest.raises(RuntimeError, match="shutdown"),
        TestClient(app),
    ):
        pass
    stop_push.assert_called_once_with()
