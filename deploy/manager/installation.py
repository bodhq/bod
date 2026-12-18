"""One school installation: configuration, service lifecycle and recoverable backups."""

import base64
import contextlib
import fcntl
import hashlib
import json
import os
import re
import secrets
import shlex
import shutil
import subprocess
import sys
import tarfile
import tempfile
from datetime import UTC, datetime
from pathlib import Path

from . import DEPLOY_ROOT, console
from .images import SERVICE_IMAGES
from .release import Release, unpack

APP = ("caddy", "api")
BACKUP = (
    "config.env",
    "images.env",
    "database.dump",
    "media.tar.gz",
    "runtime.tar.gz",
    "release.json",
)
TEMPLATES = ("compose.yml", "Caddyfile")


def runtime_files(folder):
    paths = [folder / name for name in TEMPLATES]
    if not any(path.exists() for path in paths):
        return []  # Older image-only updates and backups.
    if any(
        path.is_symlink() or not path.is_file() or not path.stat().st_size
        for path in paths
    ):
        raise ValueError("Vydání musí obsahovat platné compose.yml i Caddyfile.")
    return paths


def write_file(path, data):
    descriptor, temporary = tempfile.mkstemp(prefix=f".{path.name}-", dir=path.parent)
    try:
        with os.fdopen(descriptor, "wb") as output:
            output.write(data)
            output.flush()
            os.fsync(output.fileno())
        os.replace(temporary, path)
        sync_directory(path.parent)
    finally:
        Path(temporary).unlink(missing_ok=True)


def sync_directory(path):
    descriptor = os.open(path, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(descriptor)
    finally:
        os.close(descriptor)


def checksum(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def school_domain(value):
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


def doctor(root):
    """Check prerequisites without starting or changing school services."""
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


def prepare(root, bundle):
    """Seed a new installation; never replace an existing school's configuration."""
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


def read_env(path):
    result = {}
    for line in path.read_text().splitlines():
        if line and not line.startswith("#"):
            if "=" not in line:
                raise ValueError("Neplatný konfigurační soubor.")
            key, value = line.split("=", 1)
            if key in result:
                raise ValueError("Konfigurace obsahuje opakovaný klíč.")
            result[key] = value
    return result


def write_env(path, values):
    write_file(
        path, "".join(f"{key}={value}\n" for key, value in values.items()).encode()
    )


class Installation:
    def __init__(self, root):
        self.root = root.resolve()
        self.config = self.root / "config.env"
        self.images = self.root / "images.env"

    def recovery_command(self):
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
        *args,
        project=None,
        config=None,
        images=None,
        definition=None,
        display=False,
        **kwargs,
    ):
        # promenne vyvojoveho prostredi nesmeji prepsat konfiguraci skoly
        env = dict(os.environ)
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
    def lock(self):
        with (self.root / ".lock").open("a") as handle:
            try:
                fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                raise ValueError("Jiná údržba této instalace už běží.") from None
            yield

    def running(self):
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

    def require_space(self):
        if shutil.disk_usage(self.root).free < 3 * 1024**3:
            raise ValueError(
                "Před změnou instalace uvolni alespoň 3 GiB na instalačním disku."
            )

    def ensure_identity_key(self):
        if not self.config.exists():
            return
        values = read_env(self.config)
        if not values.get("CREDENTIAL_ENCRYPTION_KEY"):
            values["CREDENTIAL_ENCRYPTION_KEY"] = base64.urlsafe_b64encode(
                secrets.token_bytes(32)
            ).decode()
            write_env(self.config, values)

    def install(self, domain, proxy, offline=False):
        self.require_space()
        if (self.root / "installation.json").exists():
            raise ValueError("Starší offline instalace vyžaduje samostatný převod.")
        if not self.config.exists():
            domain = school_domain(domain or input("Doména, například bod.skola.cz: "))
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
            self.compose(
                "up",
                "-d",
                "--wait",
                "--wait-timeout",
                "180",
                *(["--pull", "never"] if offline else []),
            )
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

    def backup(self, destination, *, resume=True):
        destination = destination.resolve()
        runtime = Path(read_env(self.images)["BOD_RUNTIME"]).resolve()
        if destination.is_relative_to(runtime):
            raise ValueError("Zálohu ukládej mimo aktivní runtime aplikace.")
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
            names = (*BACKUP, *(path.name for path in templates))
            for name in names:
                os.chmod(destination / name, 0o600)
                with (destination / name).open("rb") as source:
                    os.fsync(source.fileno())
            write_file(
                destination / ".complete",
                json.dumps(
                    {
                        "format": 1,
                        "sha256": {
                            name: checksum(destination / name) for name in names
                        },
                    }
                ).encode(),
            )
            complete = True
        finally:
            if running and (resume or not complete):
                self.compose("start", *running)
        console.field("backup", str(destination), "Záloha")
        return destination

    def validate_backup(self, source):
        if not (source / ".complete").is_file():
            raise ValueError("Záloha není dokončená.")
        for name in BACKUP:
            path = source / name
            if path.is_symlink() or not path.is_file() or not path.stat().st_size:
                raise ValueError(f"Chybí platná část zálohy: {name}")
        templates = runtime_files(source)
        marker = (source / ".complete").read_text()
        if marker:  # Empty markers belong to the original backup format.
            try:
                manifest = json.loads(marker)
            except json.JSONDecodeError:
                raise ValueError(
                    "Záloha má neplatný záznam kontrolních součtů."
                ) from None
            expected = {*BACKUP, *(path.name for path in templates)}
            if (
                not isinstance(manifest, dict)
                or manifest.get("format") != 1
                or not isinstance(manifest.get("sha256"), dict)
                or set(manifest["sha256"]) != expected
                or any(
                    checksum(source / name) != digest
                    for name, digest in manifest["sha256"].items()
                )
            ):
                raise ValueError(
                    "Kontrolní součty zálohy nesouhlasí. Použij nepoškozenou zálohu."
                )
        for archive_name in ("media.tar.gz", "runtime.tar.gz"):
            self.validate_archive(source / archive_name)
        with tarfile.open(source / "media.tar.gz") as archive:
            for member in archive:
                parts = Path(member.name).parts
                if (
                    member.name.startswith("/")
                    or ".." in parts
                    or not (member.isfile() or member.isdir())
                ):
                    raise ValueError(
                        "Archiv médií obsahuje nebezpečnou cestu nebo odkaz."
                    )
        images = read_env(source / "images.env")
        required = {"API_IMAGE", "BOD_RUNTIME"}
        if set(images) not in (required, required | SERVICE_IMAGES.keys()):
            raise ValueError("Záloha obsahuje neplatné odkazy na obrazy.")
        return read_env(source / "config.env")

    def validate_archive(self, path):
        with tarfile.open(path) as archive:
            for member in archive:
                if (
                    member.name.startswith("/")
                    or ".." in Path(member.name).parts
                    or not (member.isfile() or member.isdir())
                ):
                    raise ValueError("Záloha obsahuje nebezpečnou cestu nebo odkaz.")

    def restore(self, source):
        self.require_space()
        source = source.resolve()
        config = self.validate_backup(source)
        release = Release(source / "release.json")
        runtime = self.root / "runtimes" / ("restore-" + secrets.token_hex(8))
        unpack(source / "runtime.tar.gz", runtime)
        restored_images = read_env(source / "images.env")
        restored_images = release.service_images | restored_images
        origins = {"API_IMAGE": release.api_image, **release.service_images}
        for key, reference in origins.items():
            if restored_images[key].startswith("sha256:"):
                present = console.run(
                    ["docker", "image", "inspect", restored_images[key]],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
                if present.returncode != 0:
                    restored_images[key] = reference
        restored_images["BOD_RUNTIME"] = str(runtime)
        image_file = runtime / "restore-images.env"
        write_env(image_file, restored_images)
        candidate = config["BOD_PROJECT"][:30] + "-r-" + secrets.token_hex(6)
        arguments = {
            "project": candidate,
            "config": source / "config.env",
            "images": image_file,
        }
        templates = runtime_files(source)
        if templates:
            arguments["definition"] = source / "compose.yml"
        console.field("restored_project", candidate, "Obnova")
        try:
            self.compose("pull", "--policy", "missing", **arguments)
            self.compose("up", "-d", "--wait", "db", "redis", **arguments)
            with (source / "database.dump").open("rb") as data:
                self.compose(
                    "exec",
                    "-T",
                    "db",
                    "sh",
                    "-c",
                    'exec pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" '
                    "--exit-on-error --no-owner",
                    stdin=data,
                    **arguments,
                )
            with (source / "media.tar.gz").open("rb") as data:
                self.compose(
                    "run",
                    "--rm",
                    "--no-deps",
                    "-T",
                    "--entrypoint",
                    "tar",
                    "api",
                    "-C",
                    "/var/lib/bod/media",
                    "-xzf",
                    "-",
                    stdin=data,
                    **arguments,
                )
        except BaseException:
            with contextlib.suppress(
                OSError, subprocess.CalledProcessError, subprocess.TimeoutExpired
            ):
                self.compose("stop", "db", "redis", **arguments)
            raise
        previous = {
            path: read_env(path) if path.exists() else None
            for path in (self.config, self.images)
        }
        previous_templates = {
            self.root / path.name: (self.root / path.name).read_bytes()
            if (self.root / path.name).exists()
            else None
            for path in templates
        }
        running = self.running() if self.config.exists() else []
        marker = self.root / ".initialized"
        initialized = marker.exists()
        try:
            if running:
                self.compose("stop", *running)
            for path in templates:
                write_file(self.root / path.name, path.read_bytes())
            self.compose("up", "-d", "--wait", "--wait-timeout", "180", **arguments)
            config["BOD_PROJECT"] = candidate
            write_env(self.images, restored_images)
            write_env(self.config, config)
            marker.touch(mode=0o600)
            write_file(
                self.root / "release.json", (source / "release.json").read_bytes()
            )
        except BaseException:
            try:
                self.compose("stop", **arguments)
            finally:
                for path, values in previous.items():
                    if values is None:
                        path.unlink(missing_ok=True)
                    else:
                        write_env(path, values)
                for path, data in previous_templates.items():
                    if data is None:
                        path.unlink(missing_ok=True)
                    else:
                        write_file(path, data)
                if not initialized:
                    marker.unlink(missing_ok=True)
                if running:
                    self.compose("start", *running)
            raise
        if previous[self.config]:
            try:
                self.compose(
                    "stop", "db", "redis", project=previous[self.config]["BOD_PROJECT"]
                )
            except (OSError, subprocess.CalledProcessError, subprocess.TimeoutExpired):
                print(
                    "Obnova je dokončená; původní databázový projekt "
                    "ještě ručně zastav.",
                    file=sys.stderr,
                )
        (self.root / ".pending-update").unlink(missing_ok=True)
        sync_directory(self.root)
        console.outcome("Obnova dokončena. Původní volumes zůstaly zachované.")

    def activate(
        self,
        release,
        runtime,
        *,
        offline=False,
        updating=False,
        domain=None,
        proxy=None,
    ):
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
                self.compose(
                    "up",
                    "-d",
                    "--wait",
                    "--wait-timeout",
                    "180",
                    *(["--pull", "never"] if offline else []),
                )
            write_file(
                self.root / "release.json", json.dumps(release.data, indent=2).encode()
            )
            console.outcome("Verze i instalované moduly jsou aktuální.")
            return
        backup = None
        if updating:
            with console.step("backup", "Záloha před změnou"):
                backup = self.backup(
                    self.root
                    / "backups"
                    / datetime.now(UTC).strftime("%Y%m%dT%H%M%S%fZ"),
                    resume=False,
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
                    self.compose(
                        "up",
                        "-d",
                        "--wait",
                        "--wait-timeout",
                        "180",
                        *(["--pull", "never"] if offline else []),
                    )
            else:
                self.install(domain, proxy, offline)
        except BaseException:
            if backup:
                raise ValueError(
                    "Aktualizace selhala. Data mohou mít nové schéma; "
                    f"obnov zálohu příkazem bod --root {shlex.quote(str(self.root))} "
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
