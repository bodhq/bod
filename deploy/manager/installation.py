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
import tarfile
from collections.abc import Iterator
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from . import DEPLOY_ROOT, console
from .backup import BACKUP, Backup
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
        self.config = self.root / "config.env"
        self.images = self.root / "images.env"

    def installed_state(self) -> dict[str, Any]:
        runtime = Path(read_env(self.images)["BOD_RUNTIME"])
        state: dict[str, Any] = json.loads((runtime / "modules.json").read_text())
        return state

    def recovery_command(self) -> str | None:
        pending = self.root / ".pending-update"
        if pending.is_file():
            backup = pending.read_text().strip()
            return (
                f"bod --root {shlex.quote(str(self.root))} "
                f"restore {shlex.quote(backup)}"
            )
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
        # promenne vyvojoveho prostredi nesmeji prepsat konfiguraci skoly
        env = dict(os.environ)
        env.pop("BOD_REGISTRY_REPORT_ACCESS", None)
        env.pop("COOKIE_SECURE", None)
        for path in (config or self.config, images or self.images):
            values = read_env(path)
            if reporter := console.current():
                reporter.secrets.update(
                    value
                    for key, value in values.items()
                    if any(
                        token in key
                        for token in ("PASSWORD", "SECRET", "TOKEN", "URL", "KEY")
                    )
                    and len(value) > 3
                )
            for key in values:
                env.pop(key, None)
        command = [
            "docker",
            "compose",
            "--project-directory",
            str(self.root),
            "--env-file",
            str(config or self.config),
            "--env-file",
            str(images or self.images),
            "-f",
            str(definition or self.root / "compose.yml"),
        ]
        command += ["-p", project or read_env(config or self.config)["BOD_PROJECT"]]
        kwargs.setdefault("timeout", 300)
        runner = subprocess.run if display else console.run
        return runner(command + list(args), env=env, check=True, **kwargs)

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

    def running(self) -> list[str]:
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
            if name in APP and state in {"running", "restarting"}:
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
        destination = destination.resolve()
        runtime = Path(read_env(self.images)["BOD_RUNTIME"]).resolve()
        if destination.is_relative_to(runtime):
            raise ValueError("Zálohu ukládej mimo aktivní runtime aplikace.")
        if offline:
            # zaloha pouziva dosavadni obraz i pri prechodu na jinou verzi jadra
            image = read_env(self.images)["API_IMAGE"]
            if console.run(
                ["docker", "image", "inspect", image], capture_output=True
            ).returncode:
                raise ValueError(
                    "Pro zálohu médií chybí obraz stávajícího API. "
                    "Před aktualizací jej obnov z původního vydání."
                )
        destination.mkdir(parents=True, exist_ok=True, mode=0o700)
        if any(destination.iterdir()):
            raise ValueError("Cílový adresář zálohy musí být prázdný.")
        os.chmod(destination, 0o700)
        running = self.running()
        complete = False
        try:
            # zastavime i restartujici sluzby, aby behem zalohy nevznikaly dalsi zapisy
            self.compose("stop", *APP)
            for name in ("config.env", "images.env", "release.json"):
                shutil.copyfile(self.root / name, destination / name)
            templates = runtime_files(self.root)
            for path in templates:
                shutil.copyfile(path, destination / path.name)
            with (destination / "database.dump").open("wb") as output:
                self.compose(
                    "exec",
                    "-T",
                    "db",
                    "sh",
                    "-c",
                    'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc',
                    stdout=output,
                )
            with (destination / "media.tar.gz").open("wb") as output:
                self.compose(
                    "run",
                    *(["--pull", "never"] if offline else []),
                    "--rm",
                    "--no-deps",
                    "-T",
                    "--entrypoint",
                    "tar",
                    "api",
                    "-C",
                    "/var/lib/bod/media",
                    "-czf",
                    "-",
                    ".",
                    stdout=output,
                )
            with tarfile.open(destination / "runtime.tar.gz", "w:gz") as archive:
                archive.add(runtime, arcname=".")
            Backup(destination).seal()
            complete = True
        finally:
            if running and (resume or not complete):
                self.compose("start", *running)
        console.field("backup", str(destination), "Záloha")
        return destination

    def validate_backup(self, source: Path) -> tuple[dict[str, str], bool]:
        return Backup(source).validate()

    def restore(self, source: Path, *, bundle: Path | None = None) -> None:
        self.require_space()
        candidate = RestoreCandidate.prepare(self.root, source, bundle)
        candidate.restore_data(self)
        self._switch_to(candidate)
        (self.root / ".pending-update").unlink(missing_ok=True)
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
        running = self.running() if self.config.exists() else []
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
                print(
                    "Obnova je dokončená. Původní databázový projekt "
                    "ještě ručně zastav.",
                    file=sys.stderr,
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
        self.ensure_identity_key()
        refs = {
            "API_IMAGE": release.api_image,
            "BOD_RUNTIME": str(runtime),
            **release.service_images,
        }
        templates = runtime_files(DEPLOY_ROOT)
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
            with console.step("backup", "Záloha před změnou"):
                backup = self.backup(
                    self.root
                    / "backups"
                    / datetime.now(UTC).strftime("%Y%m%dT%H%M%S%fZ"),
                    resume=False,
                    offline=offline,
                )
        try:
            if updating:
                write_file(self.root / ".pending-update", str(backup).encode())
                self.compose("stop", *APP)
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
        except BaseException:
            if backup:
                raise ValueError(
                    "Aktualizace selhala. Data mohou mít nové schéma. "
                    f"Obnov zálohu příkazem bod --root {shlex.quote(str(self.root))} "
                    f"restore {shlex.quote(str(backup))}."
                ) from None
            raise
        (self.root / ".pending-update").unlink(missing_ok=True)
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
