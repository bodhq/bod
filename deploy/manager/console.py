"""spolecna prezentace cli a oddelene vystupy provoznich nastroju."""

import contextlib
import contextvars
import json
import os
import re
import shlex
import shutil
import subprocess
import sys
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

_active = contextvars.ContextVar("bod_console", default=None)


def current():
    return _active.get()


def interactive():
    return sys.stdin.isatty() and not (current() and current().json_mode)


def clean(value, secrets=()):
    text = re.sub(r"\x1b\[[0-?]*[ -/]*[@-~]", "", str(value))
    text = re.sub(r"[\x00-\x08\x0b-\x1f\x7f]", "", text)
    for secret in sorted(secrets, key=len, reverse=True):
        if secret:
            text = text.replace(secret, "[redacted]")
    text = re.sub(r"(://[^\s:/]+:)[^\s@]+@", r"\1[redacted]@", text)
    return re.sub(
        r"(?i)((?:password|token|secret|authorization)\s*[:=]\s*)[^\s,;]+",
        r"\1[redacted]",
        text,
    )


class Console:
    def __init__(self, root, command, *, verbose=False, json_mode=False):
        self.root = Path(root)
        self.command = command
        self.verbose = verbose
        self.json_mode = json_mode
        self.steps = []
        self.details = []
        self.fields = {}
        self.secrets = set()
        self.error = None
        self.data = None
        self.has_data = False
        self.delegated = False
        self.started = False
        self.log = None
        self.summary = None
        self.color = sys.stderr.isatty() and "NO_COLOR" not in os.environ

    def __enter__(self):
        self.token = _active.set(self)
        return self

    def __exit__(self, *_):
        _active.reset(self.token)

    def start(self):
        if self.started:
            return
        self.started = True
        if not self.json_mode and self.command != "logs":
            title = {
                "install": "instalace",
                "update": "aktualizace",
                "doctor": "kontrola prostředí",
                "modules": "agendy",
                "backup": "záloha",
                "restore": "obnova",
                "status": "stav instalace",
                "start": "spuštění služeb",
                "stop": "zastavení služeb",
                "restart": "restart služeb",
                "uninstall": "odinstalace",
                "cache": "cache balíčků",
                "verify": "ověření zálohy",
                "export": "offline vydání",
            }.get(self.command, self.command)
            print(f"\nbod: {title}\n", flush=True)

    def line(self, message, *, state=None):
        marker = {"running": "[...]", "ok": "[OK]", "error": "[CHYBA]"}.get(state, "")
        if self.color and state:
            color = {"running": "36", "ok": "32", "error": "31"}[state]
            marker = f"\033[{color}m{marker}\033[0m"
        print(f"  {marker} {clean(message, self.secrets)}", file=sys.stderr, flush=True)

    @contextlib.contextmanager
    def step(self, identifier, label):
        self.start()
        started = time.monotonic()
        record = {"id": identifier, "label": label, "status": "running"}
        self.steps.append(record)
        self.line(label, state="running")
        try:
            yield
        except BaseException:
            record["status"] = "error"
            self.line(label, state="error")
            raise
        else:
            record["status"] = "ok"
            self.line(label, state="ok")
        finally:
            record["seconds"] = round(time.monotonic() - started, 2)

    def notice(self, message):
        safe = clean(message, self.secrets)
        self.details.append(safe)
        if not self.json_mode:
            print(f"  {safe}", flush=True)

    def field(self, name, value, label=None):
        if isinstance(value, list):
            safe = [clean(item, self.secrets) for item in value]
        elif value is None or isinstance(value, (bool, int, float)):
            safe = value
        else:
            safe = clean(value, self.secrets)
        self.fields[name] = safe
        if label and not self.json_mode:
            display = ", ".join(safe) or "žádné" if isinstance(safe, list) else safe
            print(f"  {f'{label}:':<17} {display}", flush=True)

    def result(self, data):
        self.data = data
        self.has_data = True

    def outcome(self, message):
        self.summary = clean(message, self.secrets)

    def table(self, headers, rows):
        if self.json_mode:
            return
        rows = [[clean(value, self.secrets) for value in row] for row in rows]
        widths = [
            max([len(label), *(len(row[i]) for row in rows)])
            for i, label in enumerate(headers)
        ]
        columns = shutil.get_terminal_size(fallback=(80, 24)).columns
        if sum(widths) + 2 * len(headers) + 2 <= columns:
            for row in [headers, *rows]:
                print(
                    "  "
                    + "  ".join(
                        value.ljust(widths[i]) for i, value in enumerate(row)
                    ).rstrip()
                )
        else:
            # uzky terminal zachova vsechny hodnoty ve svislem seznamu
            for row in rows:
                for label, value in zip(headers, row, strict=True):
                    print(f"  {label}: {value}")
                print()

    def fail(self, message, *, code="operation_failed", recovery=None):
        self.start()
        self.error = {"code": code, "message": clean(message, self.secrets)}
        if recovery:
            self.error["recovery_command"] = recovery
        self.line(self.error["message"], state="error")
        if recovery:
            self.line(f"Další krok: {recovery}")

    def finish(self, exit_code):
        if self.delegated:
            return
        payload = {
            "status": "ok" if exit_code == 0 else "error",
            "command": self.command,
            "steps": self.steps,
            "details": self.details,
            **self.fields,
        }
        if self.summary:
            payload["message"] = self.summary
        if self.error:
            payload["error"] = self.error
        # diagnostika uklada jen nase udalosti, nikdy syrove vystupy podprocesu
        if self.root.is_dir() and (self.steps or self.error):
            folder = self.root / "logs"
            try:
                folder.mkdir(mode=0o700, exist_ok=True)
                folder.chmod(0o700)
                name = datetime.now(UTC).strftime("operation-%Y%m%dT%H%M%S%fZ.json")
                path = folder / name
                with path.open("x", encoding="utf-8") as handle:
                    os.chmod(path, 0o600)
                    json.dump(payload, handle, ensure_ascii=False, indent=2)
                self.log = str(path)
                for old in sorted(folder.glob("operation-*.json"))[:-20]:
                    if old.is_file() and not old.is_symlink():
                        old.unlink()
            except OSError:
                self.line("Diagnostiku se nepodařilo uložit.")
        if self.log:
            payload["log"] = self.log
        if self.json_mode:
            print(
                json.dumps(
                    self.data if exit_code == 0 and self.has_data else payload,
                    ensure_ascii=False,
                )
            )
        else:
            if (self.steps or self.summary) and exit_code == 0:
                self.line(self.summary or "Hotovo.", state="ok")
            if self.log and (exit_code or self.verbose):
                self.line(f"Diagnostika: {self.log}")


def notice(message):
    if console := current():
        console.notice(message)
    else:
        print(message)


def field(name, value, label=None):
    if console := current():
        console.field(name, value, label)
    elif label:
        print(f"{label}: {value}")


def result(data):
    if console := current():
        console.result(data)
    else:
        print(json.dumps(data, ensure_ascii=False))


def outcome(message):
    if console := current():
        console.outcome(message)
    else:
        print(message)


def table(headers, rows):
    console = current() or Console(Path.cwd(), "")
    console.table(headers, rows)


@contextlib.contextmanager
def step(identifier, label):
    if console := current():
        with console.step(identifier, label):
            yield
    else:
        yield


def run(command: list[str], **kwargs: Any) -> subprocess.CompletedProcess[Any]:
    console = current()
    if console is None or kwargs.get("capture_output"):
        return subprocess.run(command, **kwargs)
    # explicitni proudy mohou obsahovat binarni zalohu; nikdy je neprepisujeme
    captured = []
    for stream in ("stdout", "stderr"):
        if stream not in kwargs:
            kwargs[stream] = subprocess.PIPE
            captured.append(stream)
    try:
        completed = subprocess.run(command, **kwargs)
    except subprocess.CalledProcessError as error:
        if console.verbose:
            for stream in captured:
                value = getattr(error, "output" if stream == "stdout" else stream, None)
                if value:
                    console.line(decode(value)[-16000:])
        raise
    if console.verbose:
        for stream in captured:
            value = getattr(completed, stream, None)
            if value:
                console.line(decode(value)[-16000:])
    return completed


def decode(value):
    return (
        value.decode("utf-8", errors="replace")
        if isinstance(value, bytes)
        else str(value)
    )


def recovery(root, command="status"):
    return f"bod --root {shlex.quote(str(root))} {command}"
