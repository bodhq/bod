"""oddeleny repozitar skoly, overeni kopie a dohled nezavisly na casovaci."""

import json
import os
import re
import subprocess
import tempfile
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from . import console
from .backup import Backup
from .files import read_env, write_file
from .installation import Installation


@dataclass(frozen=True)
class Archive:
    school: Installation

    @property
    def state(self) -> Path:
        return self.school.root / ".backup-status.json"

    def read(self) -> dict[str, Any]:
        if not self.state.exists():
            return {}
        value = json.loads(self.state.read_bytes())
        if not isinstance(value, dict):
            raise ValueError("Chybí platný záznam záloh.")
        return value

    def record(self, **fields: object) -> None:
        write_file(self.state, json.dumps(self.read() | fields).encode())

    def run(self, *args: str, folder: Path | None = None) -> str:
        # repozitar i pristupove udaje predava spravce mimo argumenty a log
        try:
            result = subprocess.run(
                ["restic", "--no-cache", "--json", *args],
                cwd=folder,
                stdin=subprocess.DEVNULL,
                capture_output=True,
                timeout=7200,
                check=True,
            )
        except (OSError, subprocess.SubprocessError):
            raise ValueError(
                "Restic nedokončil operaci. Ověř úložiště a klíč."
            ) from None
        return result.stdout.decode()

    def repository(self) -> str:
        if not os.environ.get("RESTIC_REPOSITORY") or not os.environ.get(
            "RESTIC_PASSWORD_FILE"
        ):
            raise ValueError("Nastav RESTIC_REPOSITORY a RESTIC_PASSWORD_FILE.")
        repo = json.loads(self.run("cat", "config"))["id"]
        if not re.fullmatch("[0-9a-f]{64}", repo):
            raise ValueError("Neplatná identita úložiště.")
        return str(repo)

    def verify_copy(self, snapshot: str, target: Path, expected: bytes) -> None:
        self.run("restore", snapshot, "--target", str(target), "--verify")
        _, sealed = Backup(target).validate()
        if not sealed or (target / ".complete").read_bytes() != expected:
            raise ValueError("Obnovená kopie neodpovídá zdroji.")

    def capture(self, keep: int) -> None:
        if keep < 2:
            raise ValueError("Ponech nejméně dvě ověřené kopie.")
        if self.school.recovery_command():
            raise ValueError("Nejdřív dokonči obnovu po aktualizaci.")
        self.record(attempt=int(time.time()), status="running")
        try:
            repo = self.repository()
            previous = self.read()
            if previous.get("repository", repo) != repo:
                raise ValueError("Úložiště se změnilo. Ověř konfiguraci zálohování.")
            with tempfile.TemporaryDirectory(
                dir=self.school.root, prefix=".archive-"
            ) as work:
                source = Path(work) / "source"
                self.school.backup(source)
                Backup(source).validate()
                marker = (source / ".complete").read_bytes()
                started = json.loads(marker)["started_at"]
                tag = "bod-" + read_env(self.school.config)["BOD_PROJECT"]
                output = self.run("backup", "--tag", tag, ".", folder=source)
                summary = json.loads(output.splitlines()[-1])
                snapshot = summary.get("snapshot_id", "")
                if not re.fullmatch("[0-9a-f]{64}", snapshot):
                    raise ValueError("Úložiště nepotvrdilo uložení zálohy.")
                self.verify_copy(snapshot, Path(work) / "check", marker)
            # rotace jen vlastnich overenych snimku, bez zasahu do zaloh aktualizace
            verified = [snapshot, *previous.get("verified", [])]
            self.record(
                repository=repo,
                verified=verified,
                started=started,
                checked=int(time.time()),
                status="rotating",
            )
            expired = verified[keep:]
            if any(not re.fullmatch("[0-9a-f]{64}", item) for item in verified) or len(
                set(verified)
            ) != len(verified):
                raise ValueError("Poškozený seznam ověřených kopií.")
            if expired:
                self.run("forget", *expired)
            self.record(verified=verified[:keep], status="ok")
        except Exception:
            self.record(status="failed")
            raise

    def health(self, max_age_hours: int) -> None:
        state = self.read()
        labels = {
            "attempt": "Poslední pokus",
            "started": "Čas zálohy",
            "checked": "Ověření kopie",
            "restored": "Obnova školy",
        }
        for key, label in labels.items():
            value = state.get(key)
            if type(value) is int:
                console.field(key, value)
                console.notice(
                    f"{label} {time.strftime('%Y-%m-%d %H:%M UTC', time.gmtime(value))}"
                )
        console.field("archive_status", state.get("status", "missing"))
        age = int(time.time()) - state.get("started", 0)
        if (
            state.get("status") != "ok"
            or max_age_hours < 1
            or not 0 <= age <= max_age_hours * 3600
        ):
            raise ValueError("Záloha chybí, je příliš stará nebo běh nebyl dokončen.")
        if self.repository() != state["repository"]:
            raise ValueError("Jiné úložiště záloh.")
        snapshot = state["verified"][0]
        if not re.fullmatch("[0-9a-f]{64}", snapshot):
            raise ValueError("Chybná identita snímku.")
        rows = json.loads(self.run("snapshots", snapshot))
        if not any(row["id"] == snapshot for row in rows):
            raise ValueError("Ověřená kopie už není v úložišti.")
        console.outcome("Ověřená kopie je dostupná a splňuje limit stáří.")
