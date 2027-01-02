"""cteni a jednotne zobrazeni provoznich udalosti bez ukladani jejich obsahu."""

import json
import re
import subprocess
from collections.abc import Iterable, Iterator
from threading import Event, Timer
from typing import IO

from . import console

MAX_LINE = 64 * 1024
SERVICES = {
    "api": "API",
    "caddy": "Web",
    "db": "Databáze",
    "redis": "Redis",
    "clamav": "ClamAV",
}
SENSITIVE = re.compile(
    r"(?i)\b(?:authorization|cookie|set-cookie|bearer|password|token|secret|"
    r"api[-_]key|session_id|otp|recovery_code|[\w-]+[_-](?:token|password|secret))\b"
)
TIMESTAMP = re.compile(r"^(\d{4}-\d\d-\d\dT[0-9:.]+Z)\s+")


def records(stream: IO[bytes]) -> Iterator[str]:
    while data := stream.readline(MAX_LINE + 1):
        if len(data) > MAX_LINE:
            while data and not data.endswith(b"\n"):
                data = stream.readline(MAX_LINE + 1)
            yield "Příliš dlouhý záznam byl vynechán."
        else:
            yield data.decode("utf-8", "replace").strip()


def event(service: str, raw: str, secrets: Iterable[str]) -> str:
    line = console.clean(raw, secrets)
    timestamp = TIMESTAMP.match(line)
    prefix = ""
    if timestamp:
        prefix = timestamp[1] + "  "
        line = line[timestamp.end() :]
    # u strukturovanych logu neprebirame pozadavek, hlavicky ani kontext
    if line.startswith("{"):
        try:
            body = json.loads(line)
            level = body.get("level", "")
            message = body.get("msg", body.get("message"))
            if not isinstance(level, str) or not isinstance(message, str):
                raise ValueError
            line = f"{level} {message}".strip()
        except (ValueError, RecursionError):
            line = "Nerozpoznaný strukturovaný záznam."
    line = " ".join(console.clean(line, secrets).split())
    line = re.sub(r"\?[^\s\"]+", "?…", line)
    line = re.sub(r"\b[\w.+-]+@[\w.-]+\b", "[skryto]", line)
    level = "Informace"
    if re.search(r"(?i)\b(error|fatal|panic|critical|failed)\b", line):
        level = "Chyba"
    elif re.search(r"(?i)\b(warn|warning)\b", line):
        level = "Varování"
    if SENSITIVE.search(line):
        line = "Obsah záznamu byl skryt."
    else:
        line = re.sub(r"(?i)^(info|warn(?:ing)?|error|fatal|critical)[: ]+", "", line)
    return f"{prefix}{SERVICES[service]}  {level}  {line}"


def stream_logs(
    command: list[str], service: str, env: dict[str, str], timeout: int | None
) -> subprocess.CompletedProcess[bytes]:
    reporter = console.current()
    secrets = reporter.secrets if reporter else set()
    with subprocess.Popen(
        command, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT
    ) as process:
        assert process.stdout is not None
        expired = Event()

        def expire() -> None:
            if process.poll() is None:
                expired.set()
                process.kill()

        timer = Timer(timeout, expire) if timeout is not None else None
        if timer:
            timer.start()
        try:
            for line in records(process.stdout):
                if line:
                    print(event(service, line, secrets), flush=True)
            code = process.wait()
            if expired.is_set():
                raise subprocess.TimeoutExpired(command, timeout or 0)
        finally:
            if timer:
                timer.cancel()
            if process.poll() is None:
                process.kill()
    if code:
        raise subprocess.CalledProcessError(code, command)
    return subprocess.CompletedProcess(command, code)
