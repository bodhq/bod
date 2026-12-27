"""spolecna prezentace cli a oddelene vystupy provoznich nastroju."""

import contextlib
import contextvars
import json
import os
import re
import select
import shlex
import shutil
import stat
import subprocess
import sys
import threading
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
    # hodnoty hlavicek mohou obsahovat mezery i vice cookies
    text = re.sub(
        r"(?im)(\b(?:authorization|cookie|set-cookie)[ \t]*[:=])[^\r\n]*",
        r"\1 [redacted]",
        text,
    )
    return re.sub(
        r"(?i)((?:password|token|secret|authorization)\s*[:=]\s*)[^\s,;]+",
        r"\1[redacted]",
        text,
    )


# Ukládají se pouze pevné názvy operací. Texty CLI mohou obsahovat cesty,
# názvy modulů, hodnoty nastavení nebo obsah výjimky.
COMMAND_TITLES = {
    "install": "instalace",
    "update": "aktualizace",
    "doctor": "kontrola prostředí",
    "modules": "agendy",
    "backup": "záloha",
    "archive": "oddělená záloha",
    "backup-health": "kontrola dostupnosti zálohy",
    "restore": "obnova",
    "status": "stav instalace",
    "start": "spuštění služeb",
    "stop": "zastavení služeb",
    "restart": "restart služeb",
    "uninstall": "odinstalace",
    "cache": "cache balíčků",
    "verify": "ověření zálohy",
    "export": "offline vydání",
    "logs": "logy",
}
LOG_STEPS = COMMAND_TITLES.keys() | {
    "environment",
    "purge",
    "web",
    "module",
    "runtime",
    "services",
    "admin",
    "health",
    "manager",
    "images",
}
LOG_ERRORS = {"operation_failed", "interrupted", "input_required", "invalid_request"}
LOG_FILENAME = re.compile(r"operation-[0-9]{8}T[0-9]{12}Z\.json")
LOG_LIMIT = 20


def trim_logs(directory: int) -> None:
    records = []
    for name in os.listdir(directory):
        if not LOG_FILENAME.fullmatch(name):
            continue
        try:
            info = os.stat(name, dir_fd=directory, follow_symlinks=False)
        except FileNotFoundError:
            continue
        if stat.S_ISREG(info.st_mode) and info.st_uid == os.geteuid():
            records.append(name)
    for name in sorted(records)[:-LOG_LIMIT]:
        with contextlib.suppress(FileNotFoundError):
            os.unlink(name, dir_fd=directory)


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
        self.color = (
            sys.stderr.isatty() and "NO_COLOR" not in os.environ and not os.getenv("CI")
        )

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
            title = COMMAND_TITLES.get(self.command, self.command)
            print(f"bod {title}", file=sys.stderr, flush=True)

    def line(
        self, message: str, *, state: str = "", duration: int | None = None
    ) -> None:
        text = clean(message, self.secrets)
        if state:
            marker, color = {
                "running": ("Probíhá", "36"),
                "ok": ("Hotovo", "32"),
                "error": ("Selhalo", "31"),
                "interrupted": ("Přerušeno", "33"),
            }[state]
            if self.color:
                marker = f"\033[{color}m{marker}\033[0m"
            text = f"{text}  {marker}"
        if duration is not None:
            text += f"  {duration} ms"
        print(f"  {text}", file=sys.stderr, flush=True)

    @contextlib.contextmanager
    def step(self, identifier: str, label: str) -> Iterator[None]:
        self.start()
        started = time.monotonic()
        record: dict[str, str | float] = {
            "id": identifier,
            "label": clean(label, self.secrets),
            "status": "running",
        }
        self.steps.append(record)
        self.line(label, state="running")
        state = "ok"
        try:
            yield
        except BaseException as error:
            state = "interrupted" if isinstance(error, KeyboardInterrupt) else "error"
            raise
        finally:
            elapsed = time.monotonic() - started
            # puvodni stavy a sekundy zustavaji soucasti rozhrani JSON
            record["status"] = "ok" if state == "ok" else "error"
            record["seconds"] = round(elapsed, 2)
            self.line(label, state=state, duration=round(elapsed * 1000))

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
            self.error["recovery_command"] = clean(recovery, self.secrets)
        state = "interrupted" if code == "interrupted" else "error"
        if self.steps and self.steps[-1]["status"] == "error":
            state = ""
        self.line(self.error["message"], state=state)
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
        self._save_log(exit_code)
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
            if self.summary and exit_code == 0:
                self.line(self.summary)
            if self.log and (exit_code or self.verbose):
                self.line(f"Diagnostika: {self.log}")

    def _diagnostic(self, exit_code: int) -> dict[str, object]:
        steps = []
        for step in self.steps:
            identifier = str(step["id"]).partition(":")[0]
            steps.append(
                {
                    "id": identifier if identifier in LOG_STEPS else "other",
                    "status": step["status"],
                    "seconds": step.get("seconds"),
                }
            )
        record: dict[str, object] = {
            "status": "ok" if exit_code == 0 else "error",
            "command": self.command if self.command in COMMAND_TITLES else "other",
            "steps": steps,
        }
        if self.error:
            code = self.error["code"]
            record["error"] = {
                "code": code if code in LOG_ERRORS else "operation_failed"
            }
        return record

    def _save_log(self, exit_code: int) -> None:
        if not self.root.is_dir() or not (self.steps or self.error):
            return
        folder = self.root / "logs"
        try:
            folder.mkdir(mode=0o700, exist_ok=True)
            # Oprávnění, zápis i rotace patří stále témuž adresáři.
            directory = os.open(folder, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
            try:
                if os.fstat(directory).st_uid != os.geteuid():
                    raise PermissionError
                os.fchmod(directory, 0o700)
                name = datetime.now(UTC).strftime("operation-%Y%m%dT%H%M%S%fZ.json")
                fd = os.open(
                    name, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600, dir_fd=directory
                )
                with os.fdopen(fd, "w", encoding="utf-8") as handle:
                    json.dump(
                        self._diagnostic(exit_code),
                        handle,
                        ensure_ascii=False,
                        indent=2,
                    )
                self.log = str(folder / name)
                trim_logs(directory)
            finally:
                os.close(directory)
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


def tool_name(command: object) -> str:
    if isinstance(command, (list, tuple)) and command and isinstance(command[0], str):
        name = Path(command[0]).name
        if name == "docker":
            return (
                "Docker Compose"
                if len(command) > 1 and command[1] == "compose"
                else "Docker"
            )
        if name == "oras":
            return "ORAS"
    return "Externí nástroj"


def tool_failure(
    error: subprocess.CalledProcessError | subprocess.TimeoutExpired,
) -> str:
    name = tool_name(error.cmd)
    if isinstance(error, subprocess.TimeoutExpired):
        return f"{name} překročil časový limit {error.timeout} s."
    if error.returncode < 0:
        return f"{name} ukončil signál {-error.returncode}."
    return f"{name} skončil s návratovým kódem {error.returncode}."


class ToolStream:
    # pracujeme po blocich i pri dlouhem vystupu bez koncu radku
    def __init__(self) -> None:
        self.warnings = 0
        self.stop = threading.Event()
        self.truncated = False

    def read(self, descriptor: int) -> None:
        poller = select.poll()
        poller.register(descriptor, select.POLLIN)
        tail = b""
        while not self.stop.is_set():
            if not poller.poll(100):
                continue
            chunk = os.read(descriptor, 16384)
            data = tail + chunk
            # posledni slovo muze pokracovat v dalsim bloku
            self.warnings += sum(
                len(tail) <= match.end() and (not chunk or match.end() < len(data))
                for match in re.finditer(rb"(?i)\bwarn(?:ing)?\b", data)
            )
            if not chunk:
                return
            tail = data[-8:]
        self.truncated = True

    @contextlib.contextmanager
    def pipe(self) -> Iterator[int]:
        reader, writer = os.pipe()
        try:
            thread = threading.Thread(target=self.read, args=(reader,), daemon=True)
            try:
                thread.start()
                yield writer
            finally:
                os.close(writer)
                if thread.is_alive():
                    # potomek nastroje mohl zdedit otevrene potrubi
                    thread.join(timeout=1)
                    self.stop.set()
                    thread.join()
        finally:
            os.close(reader)


def run(command: list[str], **kwargs: Any) -> subprocess.CompletedProcess[Any]:
    console = current()
    if console is None:
        return subprocess.run(command, **kwargs)
    started = time.monotonic()
    name = tool_name(command)
    streams = []
    try:
        with contextlib.ExitStack() as stack:
            # nespojovat proudy ani neprepisovat zalohu ci strojova data
            if not kwargs.get("capture_output"):
                for key in ("stdout", "stderr"):
                    if key not in kwargs:
                        stream = ToolStream()
                        kwargs[key] = stack.enter_context(stream.pipe())
                        streams.append(stream)
            completed = subprocess.run(command, **kwargs)
    finally:
        warnings = sum(stream.warnings for stream in streams)
        if warnings:
            console.line(f"{name} hlásí varování ({warnings}).")
        if any(stream.truncated for stream in streams):
            console.line(f"{name}  Čtení výstupu bylo zkráceno.")
    if console.verbose:
        elapsed = round((time.monotonic() - started) * 1000)
        if completed.returncode:
            console.line(
                f"{name}  Návratový kód {completed.returncode}", duration=elapsed
            )
        else:
            console.line(name, state="ok", duration=elapsed)
    return completed


def recovery(root: Path, command: str = "status") -> str:
    return f"bod --root {shlex.quote(str(root))} {command}"
