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
from collections.abc import Iterable, Iterator, Sequence
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

_active: contextvars.ContextVar["Console | None"] = contextvars.ContextVar(
    "bod_console", default=None
)


def current() -> "Console | None":
    return _active.get()


def interactive() -> bool:
    output = current()
    return sys.stdin.isatty() and not (output and output.json_mode)


def clean(value: object, secrets: Iterable[str] = ()) -> str:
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
    def __init__(
        self,
        root: Path,
        command: str,
        *,
        verbose: bool = False,
        json_mode: bool = False,
    ) -> None:
        self.root = Path(root)
        self.command = command
        self.verbose = verbose
        self.json_mode = json_mode
        self.steps: list[dict[str, str | float]] = []
        self.details: list[str] = []
        self.fields: dict[str, object] = {}
        self.secrets: set[str] = set()
        self.error: dict[str, str] | None = None
        self.data: object = None
        self.has_data = False
        self.delegated = False
        self.started = False
        self.log: str | None = None
        self.summary: str | None = None
        self.color = sys.stderr.isatty() and "NO_COLOR" not in os.environ

    def __enter__(self) -> "Console":
        self.token = _active.set(self)
        return self

    def __exit__(self, *_: object) -> None:
        _active.reset(self.token)

    def start(self) -> None:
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

    def line(self, message: str, *, state: str = "") -> None:
        marker = {"running": "[...]", "ok": "[OK]", "error": "[CHYBA]"}.get(state, "")
        if self.color and state:
            color = {"running": "36", "ok": "32", "error": "31"}[state]
            marker = f"\033[{color}m{marker}\033[0m"
        print(f"  {marker} {clean(message, self.secrets)}", file=sys.stderr, flush=True)

    @contextlib.contextmanager
    def step(self, identifier: str, label: str) -> Iterator[None]:
        self.start()
        started = time.monotonic()
        record: dict[str, str | float] = {
            "id": identifier,
            "label": label,
            "status": "running",
        }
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

    def notice(self, message: str) -> None:
        safe = clean(message, self.secrets)
        self.details.append(safe)
        if not self.json_mode:
            print(f"  {safe}", flush=True)

    def field(self, name: str, value: object, label: str | None = None) -> None:
        safe: str | list[str] | int | float | None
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

    def result(self, data: object) -> None:
        self.data = data
        self.has_data = True

    def outcome(self, message: str) -> None:
        self.summary = clean(message, self.secrets)

    def table(self, headers: Sequence[str], rows: Iterable[Sequence[object]]) -> None:
        if self.json_mode:
            return
        lines = [[clean(value, self.secrets) for value in row] for row in rows]
        widths = [
            max([len(label), *(len(row[i]) for row in lines)])
            for i, label in enumerate(headers)
        ]
        columns = shutil.get_terminal_size(fallback=(80, 24)).columns
        if sum(widths) + 2 * len(headers) + 2 <= columns:
            for row in [headers, *lines]:
                print(
                    "  "
                    + "  ".join(
                        value.ljust(widths[i]) for i, value in enumerate(row)
                    ).rstrip()
                )
        else:
            # uzky terminal zachova vsechny hodnoty ve svislem seznamu
            for row in lines:
                for label, value in zip(headers, row, strict=True):
                    print(f"  {label}: {value}")
                print()

    def fail(
        self,
        message: str,
        *,
        code: str = "operation_failed",
        recovery: str | None = None,
    ) -> None:
        self.start()
        self.error = {"code": code, "message": clean(message, self.secrets)}
        if recovery:
            self.error["recovery_command"] = recovery
        self.line(self.error["message"], state="error")
        if recovery:
            self.line(f"Další krok: {recovery}")

    def finish(self, exit_code: int) -> None:
        if self.delegated:
            return
        payload: dict[str, object] = {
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
        self._save_log(payload)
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

    def _save_log(self, payload: dict[str, object]) -> None:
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


def notice(message: str) -> None:
    if console := current():
        console.notice(message)
    else:
        print(message)


def field(name: str, value: object, label: str | None = None) -> None:
    if console := current():
        console.field(name, value, label)
    elif label:
        print(f"{label}: {value}")


def result(data: object) -> None:
    if console := current():
        console.result(data)
    else:
        print(json.dumps(data, ensure_ascii=False))


def outcome(message: str) -> None:
    if console := current():
        console.outcome(message)
    else:
        print(message)


def table(headers: Sequence[str], rows: Iterable[Sequence[object]]) -> None:
    console = current() or Console(Path.cwd(), "")
    console.table(headers, rows)


@contextlib.contextmanager
def step(identifier: str, label: str) -> Iterator[None]:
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


def decode(value: object) -> str:
    return (
        value.decode("utf-8", errors="replace")
        if isinstance(value, bytes)
        else str(value)
    )


def recovery(root: Path, command: str = "status") -> str:
    return f"bod --root {shlex.quote(str(root))} {command}"
