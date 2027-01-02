"""Run only on a disposable installation, with no external delivery or ingress."""

import json
import os
from http.client import HTTPConnection
from pathlib import Path
from socket import socket
from threading import Thread
from time import monotonic, sleep
from uuid import uuid4


def run() -> None:
    if os.environ.get("BOD_DISPOSABLE_PROBE") != "1":
        raise SystemExit("Vyžaduje izolovanou testovací instalaci.")
    import uvicorn
    from bod_core.database import engine
    from fastapi import Request
    from server.main import app
    from sqlalchemy import text

    @app.post("/_test/{mode}/{value}", include_in_schema=False)
    async def diagnostics_probe(request: Request, mode: str, value: str):
        body = await request.body()
        if mode == "sql":
            with engine.begin() as conn:
                conn.execute(text("SET LOCAL statement_timeout = '50ms'"))
                conn.execute(
                    text("SELECT pg_sleep(1), CAST(:value AS text)"),
                    {"value": value + "-sql"},
                )
        raise RuntimeError(value, request.headers["authorization"], body)

    marker = "probe-" + uuid4().hex
    ids = {}
    server = uvicorn.Server(
        uvicorn.Config(
            app, access_log=False, proxy_headers=True, forwarded_allow_ips="*"
        )
    )
    with socket() as listener:
        listener.bind(("127.0.0.1", 0))
        thread = Thread(target=server.run, kwargs={"sockets": [listener]})
        thread.start()
        try:
            deadline = monotonic() + 90
            while not server.started and thread.is_alive() and monotonic() < deadline:
                sleep(0.05)
            if not server.started:
                raise RuntimeError("API se nespustilo.")
            for mode, status in (("sql", 503), ("error", 500)):
                client = HTTPConnection(*listener.getsockname(), timeout=10)
                try:
                    client.request(
                        "POST",
                        f"/_test/{mode}/{marker}-path?q={marker}-query",
                        body=marker + "-body",
                        headers={
                            "Authorization": marker + "-header",
                            "X-Request-ID": marker + "-id",
                        },
                    )
                    response = client.getresponse()
                    content = response.read().decode() + str(response.headers)
                    if response.status != status or marker in content:
                        raise RuntimeError("Neočekávaná odpověď diagnostiky.")
                    ids[str(status)] = response.getheader("X-Request-ID")
                finally:
                    client.close()
        finally:
            server.should_exit = True
            thread.join(timeout=30)
    if thread.is_alive():
        raise RuntimeError("API se neukončilo.")
    with Path("evidence.json").open("x") as target:
        json.dump({"marker": marker, "ids": ids}, target)


if __name__ == "__main__":
    run()
