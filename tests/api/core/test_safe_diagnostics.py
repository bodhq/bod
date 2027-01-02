import logging

import pytest
from bod_core.exceptions import database_exception_handler, unexpected_exception_handler
from fastapi import Request
from sqlalchemy.exc import OperationalError

MARKER = "synthetic-school-content"


@pytest.mark.parametrize("database_error", [True, False])
async def test_error_diagnostics_omit_request_and_exception(caplog, database_error):
    request = Request({"type": "http", "path": "/api/v1/" + MARKER, "headers": []})
    try:
        if database_error:
            raise OperationalError(
                "SELECT " + MARKER, {"secret": MARKER}, ValueError(MARKER)
            )
        raise RuntimeError(MARKER)
    except Exception as exc:
        handler = (
            database_exception_handler
            if database_error
            else unexpected_exception_handler
        )
        response = await handler(request, exc)
        # Starlette po odeslání 500 předává výjimku ještě serveru ASGI.
        logging.getLogger("uvicorn.error").exception("Exception in ASGI application")
    assert response.status_code == (503 if database_error else 500)
    assert MARKER not in bytes(response.body).decode()
    assert response.headers["x-request-id"] in caplog.text
    assert (
        f"service=api operation=unmatched status={response.status_code}" in caplog.text
    )
    assert caplog.records
    assert all(record.exc_info is None for record in caplog.records)
    assert MARKER not in caplog.text


def test_access_log_drops_request_target():
    logger = logging.getLogger("uvicorn.access")
    record = logger.makeRecord(
        logger.name,
        logging.INFO,
        __file__,
        0,
        '%s - "%s %s HTTP/%s" %d',
        ("client", "GET", "/api/v1/people?q=" + MARKER, "1.1", 500),
        None,
    )
    assert not logger.filter(record)


def test_real_request_does_not_log_untrusted_diagnostics(caplog):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    app = FastAPI()
    app.add_exception_handler(Exception, unexpected_exception_handler)

    @app.post("/check/{value}")
    async def simulate(request: Request, value: str):
        raise RuntimeError(value, request.headers["x-request-id"], await request.body())

    with TestClient(app, raise_server_exceptions=False) as client:
        response = client.post(
            "/check/" + MARKER + "?q=" + MARKER,
            headers={"X-Request-ID": MARKER, "Authorization": MARKER},
            json={"value": MARKER},
        )
    assert response.status_code == 500
    assert response.headers["x-request-id"] in caplog.text
    assert "operation=simulate" in caplog.text
    assert MARKER not in caplog.text + response.text + str(response.headers)


def test_uvicorn_socket_excludes_request_and_bound_sql_values(caplog):
    """Exercise the real HTTP parser, application handlers and ASGI logger."""
    import socket
    from http.client import HTTPConnection
    from threading import Thread
    from time import monotonic, sleep

    import uvicorn
    from fastapi import FastAPI
    from server.main import app
    from sqlalchemy import create_engine, text

    probe = FastAPI(exception_handlers=app.exception_handlers)
    db = create_engine("sqlite://", hide_parameters=True)

    @probe.post("/probe/{mode}/{value}")
    async def diagnostics_probe(request: Request, mode: str, value: str):
        data = await request.body()
        if mode == "sql":
            with db.connect() as connection:
                connection.execute(
                    text("SELECT missing_column FROM missing_table WHERE id=:key"),
                    dict(key=value),
                )
        raise RuntimeError(value, request.headers["authorization"], data)

    config = uvicorn.Config(
        probe, log_config=None, lifespan="off", access_log=True, ws="none"
    )
    server = uvicorn.Server(config)
    caplog.set_level(logging.INFO)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        thread = Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
        thread.start()
        try:
            deadline = monotonic() + 10
            while not server.started and thread.is_alive() and monotonic() < deadline:
                sleep(0.01)
            assert server.started
            for mode, expected in [("sql", 503), ("error", 500)]:
                client = HTTPConnection(*sock.getsockname(), timeout=5)
                try:
                    client.request(
                        "POST",
                        f"/probe/{mode}/{MARKER}-url?q={MARKER}-query",
                        body=MARKER + "-body",
                        headers={
                            "Authorization": MARKER + "-header",
                            "X-Request-ID": MARKER,
                        },
                    )
                    response = client.getresponse()
                    assert response.status == expected
                    assert MARKER not in response.read().decode() + str(
                        response.headers
                    )
                    request_id = response.getheader("X-Request-ID")
                    assert request_id and request_id in caplog.text
                    assert (
                        f"service=api operation=diagnostics_probe status={expected}"
                        in caplog.text
                    )
                finally:
                    client.close()
        finally:
            server.should_exit = True
            thread.join(timeout=10)
            db.dispose()
    assert not thread.is_alive()
    assert MARKER not in caplog.text
    assert "missing_table" not in caplog.text
