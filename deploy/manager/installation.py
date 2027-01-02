"""konfigurace, sluzby, zalohy a obnova jedne skoly."""

import base64
import contextlib
import fcntl
import json
import os
import re
import secrets
import shlex
import shutil
import subprocess
import sys
from collections.abc import Iterator
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from . import DEPLOY_ROOT, console
from .backup import BACKUP, Backup
from .compose import ComposeProject, validate_limits
from .files import (
    TEMPLATES,
    checksum,
    read_env,
    runtime_files,
    sync_directory,
    write_env,
    write_file,
)
from .release import Release
from .restore import RestoreCandidate

# nastroje pro nasazeni pouzivaji stejny vstup i po rozdeleni spravce
__all__ = [
    "APP",
    "BACKUP",
    "TEMPLATES",
    "Installation",
    "Release",
    "checksum",
    "doctor",
    "prepare",
    "read_env",
    "school_domain",
    "write_env",
]

APP = ("caddy", "api")


def school_domain(value: str) -> str:
    domain = value.strip().rstrip(".").encode("idna").decode("ascii").lower()
    if (
        len(domain) > 253
        or not re.fullmatch(r"[a-z0-9][a-z0-9.-]*", domain)
        or any(
            not part or len(part) > 63 or part.startswith("-") or part.endswith("-")
            for part in domain.split(".")
        )
    ):
        raise ValueError("Zadej doménu bez protokolu, portu a cesty.")
    return domain


def doctor(root: Path) -> None:
    """overime predpoklady bez spousteni skolnich sluzeb."""
    if shutil.which("docker") is None:
        raise ValueError("Chybí Docker Engine. Nainstaluj jej včetně Compose pluginu.")
    for command in (("compose", "version"), ("info", "--format", "{{.ServerVersion}}")):
        console.run(["docker", *command], check=True, capture_output=True, timeout=30)
    disk = root.resolve()
    while not disk.exists():
        disk = disk.parent
    if shutil.disk_usage(disk).free < 3 * 1024**3:
        raise ValueError(
            "Na instalačním disku jsou potřeba alespoň 3 GiB volného místa."
        )
    if console.current() is None:
        print("Docker, Compose a volné místo jsou v pořádku.")


def prepare(root: Path, bundle: Path) -> None:
    """doplnime pouze chybejici sablony, aby zustaly zachovane upravy skoly."""
    for name in TEMPLATES:
        if not (bundle / name).is_file():
            raise ValueError(f"V instalačním balíčku chybí {name}.")
    root.mkdir(parents=True, exist_ok=True, mode=0o700)
    for name in TEMPLATES:
        target = root / name
        if not target.exists():
            with target.open("xb") as output:
                os.chmod(target, 0o600)
                output.write((bundle / name).read_bytes())


class Installation:
    def __init__(self, root: Path) -> None:
        self.root = root.resolve()
        self.pending_update = self.root / ".pending-update"
        self.config = self.root / "config.env"
        self.images = self.root / "images.env"

    def installed_state(self) -> dict[str, Any]:
        runtime = Path(read_env(self.images)["BOD_RUNTIME"])
        state: dict[str, Any] = json.loads((runtime / "modules.json").read_text())
        return state

    def restore_command(self, backup: str) -> str:
        return console.recovery(self.root, f"restore {shlex.quote(backup)}")

    def recovery_command(self) -> str | None:
        if self.pending_update.is_file():
            return self.restore_command(self.pending_update.read_text().strip())
        return None

    def compose(
        self,
        *args: str,
        project: str | None = None,
        config: Path | None = None,
        images: Path | None = None,
        definition: Path | None = None,
        display: bool = False,
        **kwargs: Any,
    ) -> subprocess.CompletedProcess[Any]:
        target = ComposeProject(
            root=self.root,
            config=config or self.config,
            images=images or self.images,
            definition=definition or self.root / "compose.yml",
        )
        return target.run(*args, project=project, display=display, **kwargs)

    @contextlib.contextmanager
    def lock(self) -> Iterator[None]:
        with (self.root / ".lock").open("a") as handle:
            try:
                fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                raise ValueError("Jiná údržba této instalace už běží.") from None
            yield

    def start_services(
        self, *services: str, offline: bool = False, **options: Any
    ) -> None:
        # nejdriv musi projit zdravotni kontroly, teprve pak je sestava pripravena
        pull = ("--pull", "never") if offline else ()
        self.compose(
            "up", "-d", "--wait", "--wait-timeout", "180", *pull, *services, **options
        )

    def running(self, services: tuple[str, ...] = APP) -> list[str]:
        result = self.compose(
            "ps",
            "--all",
            "--format",
            "{{.Service}} {{.State}}",
            capture_output=True,
            text=True,
        )
        active = []
        for line in result.stdout.splitlines():
            name, state = line.split(maxsplit=1)
            if name in services and state in {"running", "restarting"}:
                active.append(name)
        return active

    def require_space(self) -> None:
        if shutil.disk_usage(self.root).free < 3 * 1024**3:
            raise ValueError(
                "Před změnou instalace uvolni alespoň 3 GiB na instalačním disku."
            )

    def ensure_identity_key(self) -> None:
        if not self.config.exists():
            return
        values = read_env(self.config)
        if not values.get("CREDENTIAL_ENCRYPTION_KEY"):
            values["CREDENTIAL_ENCRYPTION_KEY"] = base64.urlsafe_b64encode(
                secrets.token_bytes(32)
            ).decode()
            write_env(self.config, values)

    def install(
        self, domain: str | None, proxy: bool | None, offline: bool = False
    ) -> None:
        self.require_space()
        if (self.root / "installation.json").exists():
            raise ValueError("Starší offline instalace vyžaduje samostatný převod.")
        if not self.config.exists():
            if not domain:
                raise ValueError(
                    "Doména školy není zadaná. Spusť bod install s --domain."
                )
            domain = school_domain(domain)
            password = secrets.token_hex(24)
            write_env(
                self.config,
                {
                    "BOD_PROJECT": "bod-" + secrets.token_hex(6),
                    "BOD_BIND": "127.0.0.1" if proxy else "0.0.0.0",
                    "BOD_HTTP_PORT": "8080" if proxy else "80",
                    "BOD_HTTPS_PORT": "8443" if proxy else "443",
                    "CADDY_DEFAULT_SNI": domain,
                    "SITE_ADDRESS": "http://:80" if proxy else domain,
                    "POSTGRES_USER": "bod",
                    "POSTGRES_DB": "bod",
                    "POSTGRES_PASSWORD": password,
                    "DOCKER_DATABASE_URL": f"postgresql://bod:{password}@db:5432/bod",
                    "ALLOWED_ORIGINS": json.dumps(
                        ["https://" + domain], separators=(",", ":")
                    ),
                },
            )
        self.ensure_identity_key()
        if not offline:
            self.compose("pull", "--policy", "missing")
        with console.step("services", "Spuštění služeb"):
            self.start_services(offline=offline)
        marker = self.root / ".initialized"
        if not marker.exists():
            with console.step("admin", "Příprava správce"):
                credentials = self.compose(
                    "exec",
                    "-T",
                    "api",
                    "python",
                    "-m",
                    "server.scripts.bootstrap_admin",
                    capture_output=True,
                    text=True,
                )
            if reporter := console.current():
                destination = self.root / ".first-admin.txt"
                write_file(destination, credentials.stdout.encode())
                reporter.field("credentials_file", str(destination), "Přihlášení")
                if sys.stdout.isatty() and not reporter.json_mode:
                    print(credentials.stdout, end="", flush=True)
            else:
                print(credentials.stdout, end="")
            marker.touch(mode=0o600)
        origins = json.loads(read_env(self.config).get("ALLOWED_ORIGINS", "[]"))
        if origins:
            console.field("url", origins[0], "Otevřít")
        console.notice("Dočasné heslo správce změňte při prvním přihlášení.")

    def backup(
        self, destination: Path, *, resume: bool = True, offline: bool = False
    ) -> Path:
        with self._snapshot(destination, resume=resume, offline=offline) as folder:
            return folder

    @contextlib.contextmanager
    def _snapshot(
        self, destination: Path, *, resume: bool, offline: bool
    ) -> Iterator[Path]:
        backup = Backup(destination.resolve())
        runtime = backup.prepare(self, offline=offline)
        running = self.running()
        complete = False
        try:
            self.compose("stop", *APP)
            backup.capture(self, runtime, offline=offline)
            console.field("backup", str(backup.folder), "Záloha")
            yield backup.folder
            complete = True
        finally:
            # pri chybe pred predanim zalohy aktualizaci stale plati puvodni sestava
            if running and (resume or not complete):
                self.compose("start", *running)

    def validate_backup(self, source: Path) -> tuple[dict[str, str], bool]:
        return Backup(source).validate()

    def restore(self, source: Path, *, bundle: Path | None = None) -> None:
        self.require_space()
        candidate = RestoreCandidate.prepare(self.root, source, bundle)
        candidate.restore_data(self)
        self._switch_to(candidate)
        self.pending_update.unlink(missing_ok=True)
        sync_directory(self.root)
        console.outcome("Obnova dokončena. Původní datové svazky zůstaly zachované.")

    def _switch_to(self, candidate: RestoreCandidate) -> None:
        # pri selhani vratime soubory vcetne komentaru a poradi radku konfigurace
        previous = read_env(self.config) if self.config.exists() else None
        files = [self.config, self.images, self.root / "release.json"]
        files.extend(self.root / path.name for path in candidate.templates)
        snapshot = {
            path: path.read_bytes() if path.exists() else None for path in files
        }
        # Obnova spouští vlastní ClamAV. Původní skener nesmí po přepnutí
        # zůstat v paměti, při neúspěchu ho vrátíme spolu s aplikací.
        running = self.running((*APP, "clamav")) if self.config.exists() else []
        marker = self.root / ".initialized"
        initialized = marker.exists()
        try:
            if running:
                self.compose("stop", *running)
            for path in candidate.templates:
                write_file(self.root / path.name, path.read_bytes())
            self.start_services(offline=candidate.offline, **candidate.options)
            write_env(self.images, candidate.images)
            write_env(self.config, candidate.config)
            marker.touch(mode=0o600)
            write_file(
                self.root / "release.json",
                (candidate.source / "release.json").read_bytes(),
            )
        except BaseException:
            try:
                self.compose("stop", **candidate.options)
            finally:
                for path, content in snapshot.items():
                    if content is None:
                        path.unlink(missing_ok=True)
                    else:
                        write_file(path, content)
                if not initialized:
                    marker.unlink(missing_ok=True)
                if running:
                    self.compose("start", *running)
            raise
        # puvodni databazi odstavime az po uspesnem spusteni obnovene skoly
        if previous:
            try:
                self.compose("stop", "db", "redis", project=previous["BOD_PROJECT"])
            except (OSError, subprocess.CalledProcessError, subprocess.TimeoutExpired):
                console.notice(
                    "Obnova je dokončená. Původní databázový projekt "
                    "ještě ručně zastav."
                )

    def activate(
        self,
        release: Release,
        runtime: Path,
        *,
        offline: bool = False,
        updating: bool = False,
        domain: str | None = None,
        proxy: bool | None = None,
    ) -> bool:
        recovery = self.recovery_command()
        if recovery:
            raise ValueError(f"Nedokončená aktualizace. Obnov zálohu: {recovery}")
        if (
            not (runtime / ".complete").is_file()
            or not (runtime / "modules.json").is_file()
        ):
            raise ValueError(
                "Runtime není kompletně připravený. Instalace se nezměnila."
            )
        # pri prvni instalaci vytvori config.env az install
        if updating or self.config.exists():
            validate_limits(read_env(self.config))
        templates = runtime_files(DEPLOY_ROOT)
        # starsi balicek vyzaduje odpovidajici sablonu
        if "CLAMAV_IMAGE" not in release.service_images and any(
            path.name == "compose.yml" and "${CLAMAV_IMAGE:" in path.read_text()
            for path in templates
        ):
            raise ValueError(
                "Balíček neobsahuje obraz ClamAV vyžadovaný touto verzí správce. "
                "Použij správce odpovídajícího vydání. Instalace se nezměnila."
            )
        self.ensure_identity_key()
        refs = {
            "API_IMAGE": release.api_image,
            "BOD_RUNTIME": str(runtime),
            **release.service_images,
        }
        same_templates = all(
            (self.root / path.name).is_file()
            and (self.root / path.name).read_bytes() == path.read_bytes()
            for path in templates
        )
        if (
            updating
            and self.images.exists()
            and read_env(self.images) == refs
            and same_templates
        ):
            console.field("changed", False)
            console.field("core_version", release.data["core"]["version"])
            with console.step("health", "Kontrola běžících služeb"):
                self.start_services(offline=offline)
            write_file(
                self.root / "release.json", json.dumps(release.data, indent=2).encode()
            )
            console.outcome("Verze i instalované moduly jsou aktuální.")
            return False
        backup = None
        if updating:
            destination = (
                self.root / "backups" / datetime.now(UTC).strftime("%Y%m%dT%H%M%S%fZ")
            )
            with (
                console.step("backup", "Záloha před změnou"),
                self._snapshot(destination, resume=False, offline=offline) as backup,
            ):
                write_file(self.pending_update, str(backup).encode())
        try:
            write_env(self.images, refs)
            write_file(
                self.root / "release.json", json.dumps(release.data, indent=2).encode()
            )
            for path in templates:
                write_file(self.root / path.name, path.read_bytes())
            if updating:
                with console.step("services", "Spuštění nové sestavy"):
                    self.start_services(offline=offline)
            else:
                self.install(domain, proxy, offline)
        except Exception:
            if backup:
                raise ValueError(
                    "Aktualizace selhala. Data mohou mít nové schéma. "
                    f"Obnov zálohu příkazem {self.restore_command(str(backup))}."
                ) from None
            raise
        self.pending_update.unlink(missing_ok=True)
        sync_directory(self.root)
        console.outcome(
            "Aktualizace je dokončená." if updating else "Instalace je připravená."
        )
        console.field("changed", True)
        console.field("core_version", release.data["core"]["version"])
        console.field(
            "modules",
            list(json.loads((runtime / "modules.json").read_text())["modules"]),
            "Moduly",
        )
        return True
