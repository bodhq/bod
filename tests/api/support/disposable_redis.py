"""One disposable, non-persistent Redis per local drill participant."""

import subprocess
from contextlib import contextmanager
from time import sleep

from redis import Redis
from redis.exceptions import RedisError


@contextmanager
def redis_server():
    container = subprocess.check_output(
        [
            "docker",
            "run",
            "--rm",
            "-d",
            "-p",
            "127.0.0.1::6379",
            "redis:7-alpine",
            "--appendonly",
            "no",
            "--save",
            "",
        ],
        text=True,
    ).strip()
    try:
        port = (
            subprocess.check_output(
                ["docker", "port", container, "6379/tcp"], text=True
            )
            .strip()
            .rsplit(":", 1)[1]
        )
        with Redis(
            host="127.0.0.1",
            port=int(port),
            decode_responses=True,
            socket_timeout=2,
            socket_connect_timeout=2,
        ) as client:
            for _ in range(30):
                try:
                    if client.ping():
                        break
                except RedisError:
                    sleep(0.2)
            else:
                raise RuntimeError("Local Redis unavailable")
            assert client.dbsize() == 0
            yield client
    finally:
        subprocess.run(
            ["docker", "stop", container], check=True, stdout=subprocess.DEVNULL
        )
