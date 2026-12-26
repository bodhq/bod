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
