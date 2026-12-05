#!/usr/bin/env python3
"""Instalace a správa bod na školním Linux serveru s Docker Compose."""

import argparse
import contextlib
import fcntl
import hashlib
import json
import os
import platform
import re
import secrets
import shlex
import shutil
import subprocess
import sys
import tarfile
import tempfile
import urllib.error
import urllib.request
from datetime import UTC, datetime
from pathlib import Path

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
ASSETS = TEMPLATES
RELEASES = "https://github.com/bodhq/bod/releases"
VERSION = (
    Path(__file__).with_name("VERSION").read_text().strip()
    if Path(__file__).with_name("VERSION").exists()
    else "development"
)


from release import Release, unpack  # noqa: E402


def choose_modules(release):
    catalog = release.modules
    identifiers = release.selection("all")
    print("Dostupné agendy:")
    for number, name in enumerate(identifiers, start=1):
        print(f"  {number}. {catalog[name]['title']}")
    answer = input("Vyber čísla oddělená čárkou; 0 = jádro, Enter = vše: ").strip()
    if not answer:
        return "all"
    if answer == "0":
        return "none"
    values = [part.strip() for part in answer.split(",")]
    if any(
        not value.isdigit() or not 1 <= int(value) <= len(identifiers)
        for value in values
    ):
        raise ValueError("Zvol čísla dostupných agend.")
    return ",".join(identifiers[int(value) - 1] for value in values)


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
    temporary = path.with_suffix(path.suffix + ".partial")
    with temporary.open("wb") as output:
        os.chmod(temporary, 0o600)
        output.write(data)
    temporary.replace(path)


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


def installation_options(school, args):
    if school.config.exists():
        print("Pokračuji se stávající konfigurací instalace.")
        return
    interactive = sys.stdin.isatty()
    if not args.domain:
        if not interactive:
            raise ValueError("Bez interaktivního terminálu zadej doménu přes --domain.")
        args.domain = input("Doména školy, například bod.skola.cz: ")
    args.domain = school_domain(args.domain)
    if args.proxy is None and interactive:
        choice = (
            input("HTTPS: [1] automaticky přes Caddy, [2] školní proxy (1): ").strip()
            or "1"
        )
        if choice not in {"1", "2"}:
            raise ValueError("Zvol 1 pro automatické HTTPS nebo 2 pro školní proxy.")
        args.proxy = choice == "2"
    print(f"Adresa: https://{args.domain}\nInstalace: {school.root}")
    print(
        "HTTPS zajišťuje školní proxy."
        if args.proxy
        else "HTTPS zajistí Caddy na portech 80/443."
    )
    if (
        interactive
        and not args.yes
        and input("Pokračovat? [ano/ne]: ").strip().lower() != "ano"
    ):
        raise ValueError("Instalace nebyla potvrzena.")


def doctor(root):
    """Check prerequisites without starting or changing school services."""
    if shutil.which("docker") is None:
        raise ValueError("Chybí Docker Engine. Nainstaluj jej včetně Compose pluginu.")
    for command in (("compose", "version"), ("info", "--format", "{{.ServerVersion}}")):
        subprocess.run(
            ["docker", *command], check=True, capture_output=True, timeout=30
        )
    disk = root.resolve()
    while not disk.exists():
        disk = disk.parent
    if shutil.disk_usage(disk).free < 3 * 1024**3:
        raise ValueError(
            "Na instalačním disku jsou potřeba alespoň 3 GiB volného místa."
        )
    print("Docker, Compose a volné místo jsou v pořádku.")


def prepare(root, bundle):
    """Seed a new installation; never replace an existing school's configuration."""
    for name in ASSETS:
        if not (bundle / name).is_file():
            raise ValueError(f"V instalačním balíčku chybí {name}.")
    root.mkdir(parents=True, exist_ok=True, mode=0o700)
    for name in ASSETS:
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


class School:
    def __init__(self, root):
        self.root = root.resolve()
        self.config = self.root / "config.env"
        self.images = self.root / "images.env"

    def compose(
        self, *args, project=None, config=None, images=None, definition=None, **kwargs
    ):
        # Ambient development variables must never override the school's files.
        env = dict(os.environ)
        env.pop("COOKIE_SECURE", None)
        for path in (config or self.config, images or self.images):
            for key in read_env(path):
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
        return subprocess.run(command + list(args), env=env, check=True, **kwargs)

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
            "ps", "--status", "running", "--services", capture_output=True, text=True
        )
        return [name for name in result.stdout.splitlines() if name in APP]

    def require_space(self):
        if shutil.disk_usage(self.root).free < 3 * 1024**3:
            raise ValueError(
                "Před změnou instalace uvolni alespoň 3 GiB na instalačním disku."
            )

    def load_images(self, archive):
        if not archive.is_file():
            raise ValueError("Chybí images.tar z instalačního balíčku.")
        subprocess.run(
            ["docker", "image", "load", "--input", str(archive)],
            check=True,
            timeout=300,
        )

    def install(self, domain, proxy, offline=False, archive=None):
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
        if not offline:
            self.compose("pull", "--policy", "missing")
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
            self.compose(
                "exec", "-T", "api", "python", "-m", "server.scripts.bootstrap_admin"
            )
            marker.touch(mode=0o600)
        origins = json.loads(read_env(self.config).get("ALLOWED_ORIGINS", "[]"))
        print(f"Instalace běží: {origins[0]}" if origins else "Instalace běží.")
        print("Dočasné heslo správce změň při prvním přihlášení.")

    def backup(self, destination):
        destination = destination.resolve()
        destination.mkdir(parents=True, exist_ok=True, mode=0o700)
        if any(destination.iterdir()):
            raise ValueError("Cílový adresář zálohy musí být prázdný.")
        os.chmod(destination, 0o700)
        running = self.running()
        try:
            if running:
                self.compose("stop", *running)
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
            runtime = Path(read_env(self.images)["BOD_RUNTIME"])
            with tarfile.open(destination / "runtime.tar.gz", "w:gz") as archive:
                archive.add(runtime, arcname=".")
            names = (*BACKUP, *(path.name for path in templates))
            for name in names:
                os.chmod(destination / name, 0o600)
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
        finally:
            if running:
                self.compose("start", *running)
        print(f"Záloha: {destination}")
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
        if set(images) != {"API_IMAGE", "BOD_RUNTIME"}:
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
        Release(source / "release.json")
        runtime = self.root / "runtimes" / ("restore-" + secrets.token_hex(8))
        unpack(source / "runtime.tar.gz", runtime)
        restored_images = read_env(source / "images.env")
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
        print(f"Projekt obnovy: {candidate}")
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
        print("Obnova dokončena. Původní volumes zůstaly zachované.")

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
        if (
            not (runtime / ".complete").is_file()
            or not (runtime / "modules.json").is_file()
        ):
            raise ValueError(
                "Runtime není kompletně připravený. Instalace se nezměnila."
            )
        refs = {"API_IMAGE": release.api_image, "BOD_RUNTIME": str(runtime)}
        if updating and self.images.exists() and read_env(self.images) == refs:
            write_file(
                self.root / "release.json", json.dumps(release.data, indent=2).encode()
            )
            print("Verze i instalované moduly jsou aktuální.")
            return
        backup = None
        if updating:
            backup = self.backup(
                self.root / "backups" / datetime.now(UTC).strftime("%Y%m%dT%H%M%S%fZ")
            )
        try:
            if updating:
                self.compose("stop", *APP)
            write_env(self.images, refs)
            write_file(
                self.root / "release.json", json.dumps(release.data, indent=2).encode()
            )
            for path in runtime_files(Path(__file__).parent):
                write_file(self.root / path.name, path.read_bytes())
            if updating:
                self.compose(
                    "up",
                    "-d",
                    "--wait",
                    "--wait-timeout",
                    "180",
                    "--force-recreate",
                    *(["--pull", "never"] if offline else []),
                    *APP,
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
        print(
            "Instalované moduly: "
            + (
                ", ".join(json.loads((runtime / "modules.json").read_text())["modules"])
                or "samotné jádro"
            )
        )


def main(argv=None, *, default_root=None):
    os.umask(0o077)
    if getattr(sys, "frozen", False):
        # Portable Python builds must use the school's CA store, including custom CAs.
        if not os.environ.get("SSL_CERT_FILE"):
            for certificates in (
                "/etc/ssl/certs/ca-certificates.crt",
                "/etc/pki/tls/certs/ca-bundle.crt",
                "/etc/ssl/ca-bundle.pem",
                "/etc/ssl/cert.pem",
            ):
                if Path(certificates).is_file():
                    os.environ["SSL_CERT_FILE"] = certificates
                    break
        original = os.environ.get("LD_LIBRARY_PATH_ORIG")
        if original is None:
            os.environ.pop("LD_LIBRARY_PATH", None)
        else:
            os.environ["LD_LIBRARY_PATH"] = original
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--root", type=Path, default=default_root or Path(__file__).parent
    )
    parser.add_argument("--version", action="version", version=f"bod {VERSION}")
    commands = parser.add_subparsers(dest="command", required=True)
    for name in ("install", "update"):
        command = commands.add_parser(name)
        command.add_argument("--modules", help="Čárkou oddělené moduly, all nebo none")
        command.add_argument("--bundle", type=Path, help="Offline vydání s OCI balíčky")
        command.add_argument(
            "--release", type=Path, help="release.json; výchozí je vydání instalátoru"
        )
        if name == "install":
            command.add_argument("--domain")
            https = command.add_mutually_exclusive_group()
            https.add_argument("--proxy", action="store_true", default=None)
            https.add_argument("--direct", action="store_false", dest="proxy")
            command.add_argument("--yes", action="store_true")
        else:
            command.add_argument(
                "--use-installed-release", action="store_true", help=argparse.SUPPRESS
            )
    commands.add_parser("doctor")
    commands.add_parser("status")
    logs = commands.add_parser("logs")
    logs.add_argument("service", choices=("api", "caddy", "db", "redis"))
    logs.add_argument("--tail", type=int, default=100)
    commands.add_parser("backup").add_argument("destination", type=Path)
    commands.add_parser("verify").add_argument("source", type=Path)
    restore = commands.add_parser("restore")
    restore.add_argument("source", type=Path)
    restore.add_argument("--yes", action="store_true")
    modules = commands.add_parser("modules").add_subparsers(
        dest="module_action", required=True
    )
    modules.add_parser("list")
    add = modules.add_parser("add")
    add.add_argument("names", nargs="+")
    add.add_argument("--bundle", type=Path)
    export = commands.add_parser(
        "export", help="Připravit offline vydání na připojeném stroji s Dockerem"
    )
    export.add_argument("destination", type=Path)
    export.add_argument("--modules", default="all")
    export.add_argument("--release", type=Path)
    args = parser.parse_args(argv)
    school = School(args.root)
    try:
        if (
            school.images.exists()
            and "BOD_RUNTIME" not in read_env(school.images)
            and args.command not in {"doctor", "verify", "status", "logs"}
        ):
            raise ValueError(
                "Tato instalace používá původní distribuční kontrakt. "
                "Nejprve uchovej její zálohu; automatický převod "
                "není podporovaný."
            )
        if (
            args.command == "update"
            and getattr(sys, "frozen", False)
            and not args.bundle
            and not args.release
            and not args.use_installed_release
        ):
            if not school.config.is_file():
                raise ValueError("Nejprve spusť bod install.")
            result = refresh(school.root, args.modules)
            if result is not None:
                return result
        if args.command == "doctor":
            doctor(school.root)
            return 0
        if args.command in {"install", "update", "modules", "export"}:
            bundle = getattr(args, "bundle", None)
            path = getattr(args, "release", None) or (
                bundle / "release.json"
                if bundle
                else Path(__file__).with_name("release.json")
            )
            adding = args.command == "modules" and args.module_action == "add"
            if (
                args.command == "modules"
                and not bundle
                and (school.root / "release.json").exists()
            ):
                path = school.root / "release.json"
            release = Release(path)
            existing = school.root / "release.json"
            current_runtime = (
                read_env(school.images).get("BOD_RUNTIME")
                if school.images.exists()
                else None
            )
            previous = (
                list(
                    json.loads((Path(current_runtime) / "modules.json").read_text())[
                        "modules"
                    ]
                )
                if current_runtime
                else []
            )
            if args.command == "modules" and args.module_action == "list":
                for name, definition in release.modules.items():
                    print(
                        f"{name}: {definition['title']} — "
                        f"{'nainstalováno' if name in previous else 'k dispozici'}"
                    )
                return 0
            value = (
                ",".join([*previous, *args.names])
                if adding
                else getattr(args, "modules", None)
            )
            if args.command == "install" and value is None and sys.stdin.isatty():
                value = choose_modules(release)
            names = release.selection(
                value
                if value is not None
                else (",".join(previous) or "none")
                if existing.exists()
                else "all"
            )
            if args.command == "export":
                release.export(args.destination, names, school.root / "cache/oras")
                print(f"Offline vydání: {args.destination}")
                return 0
            updating = args.command == "update" or adding
            if updating and not school.config.is_file():
                raise ValueError("Nejprve spusť bod install.")
            if not set(previous).issubset(names):
                raise ValueError("Instalované moduly nelze touto operací odebrat.")
            if args.command == "install":
                if (school.root / ".initialized").exists():
                    raise ValueError("Instalace už existuje; použij update.")
                installation_options(school, args)
            doctor(school.root)
            prepare(school.root, Path(__file__).parent)
            with school.lock():
                runtime = release.prepare(school.root, names, offline=bundle)
                school.activate(
                    release,
                    runtime,
                    offline=bool(bundle),
                    updating=updating,
                    domain=getattr(args, "domain", None),
                    proxy=getattr(args, "proxy", None),
                )
            return 0
        if args.command == "verify":
            school.validate_backup(args.source)
            print("Záloha je kompletní a kontrolní součty souhlasí.")
            return 0
        if not school.config.is_file():
            raise ValueError("V tomto adresáři není instalace bod; ověř --root.")
        with school.lock():
            if args.command == "status":
                school.compose("ps")
            elif args.command == "logs":
                if not 1 <= args.tail <= 1000:
                    raise ValueError("Počet řádků musí být mezi 1 a 1000.")
                school.compose("logs", "--tail", str(args.tail), args.service)
            elif args.command == "backup":
                school.backup(args.destination)
            elif args.command == "restore":
                if (
                    not args.yes
                    and input("Obnovit školní data? [ano/ne]: ").strip().lower()
                    != "ano"
                ):
                    raise ValueError("Obnova nebyla potvrzena.")
                school.restore(args.source)
        return 0
    except KeyboardInterrupt:
        print(
            "Operace byla přerušena. Ověř stav služeb příkazem status.", file=sys.stderr
        )
        return 130
    except EOFError:
        print(
            "Chybí interaktivní odpověď. Použij --domain, "
            "--direct nebo --proxy a --yes.",
            file=sys.stderr,
        )
        return 1
    except (
        ValueError,
        OSError,
        KeyError,
        subprocess.CalledProcessError,
        subprocess.TimeoutExpired,
        tarfile.TarError,
        urllib.error.URLError,
    ) as error:
        # Never include a subprocess command or school secrets in the operator message.
        print(
            str(error)
            if isinstance(error, ValueError)
            else "Operace selhala. Ověř Docker, soubory a volné místo.",
            file=sys.stderr,
        )
        return 1


def refresh(root, modules):
    """Use the latest manager for online updates; keep the old binary on failure."""
    with urllib.request.urlopen(
        f"{RELEASES}/latest/download/version.txt", timeout=30
    ) as response:
        version = response.read(128).decode().strip()
    if not re.fullmatch(r"v[0-9]+\.[0-9]+\.[0-9]+", version):
        raise ValueError("Vydání nemá platnou verzi.")
    if version == VERSION:
        return None
    architecture = {"x86_64": "amd64", "aarch64": "arm64", "arm64": "arm64"}.get(
        platform.machine()
    )
    if architecture is None or sys.platform != "linux":
        raise ValueError("Automatická aktualizace podporuje Linux amd64 a arm64.")
    suffix = "-musl" if any(Path("/lib").glob("ld-musl-*.so.1")) else ""
    name = f"bod-linux-{architecture}{suffix}"
    url = f"{RELEASES}/download/{version}/{name}"
    target = Path(sys.executable).resolve()
    with urllib.request.urlopen(url + ".sha256", timeout=30) as response:
        record = response.read(1024).decode().split()
    if len(record) != 2 or record[1] != name:
        raise ValueError("Vydání nemá platný kontrolní součet.")
    expected = record[0]
    if not re.fullmatch(r"[0-9a-f]{64}", expected):
        raise ValueError("Vydání nemá platný kontrolní součet.")
    descriptor, temporary = tempfile.mkstemp(prefix=".bod-", dir=target.parent)
    candidate = Path(temporary)
    try:
        with (
            os.fdopen(descriptor, "wb") as output,
            urllib.request.urlopen(url, timeout=60) as response,
        ):
            shutil.copyfileobj(response, output)
        if checksum(candidate) != expected:
            raise ValueError("Kontrolní součet nového správce nesouhlasí.")
        candidate.chmod(0o755)
        command = [
            str(candidate),
            "--root",
            str(root),
            "update",
            "--use-installed-release",
        ]
        if modules:
            command += ["--modules", modules]
        env = os.environ | {"PYINSTALLER_RESET_ENVIRONMENT": "1"}
        # Do not pass bundled libraries to the new executable or host Docker.
        if "LD_LIBRARY_PATH_ORIG" in env:
            env["LD_LIBRARY_PATH"] = env["LD_LIBRARY_PATH_ORIG"]
        else:
            env.pop("LD_LIBRARY_PATH", None)
        result = subprocess.run(command, env=env, check=False).returncode
        if result == 0:
            candidate.replace(target)
        return result
    finally:
        candidate.unlink(missing_ok=True)


def cli():
    """Keep school data outside the executable and its temporary runtime."""
    root = Path(os.environ.get("BOD_ROOT", Path.home() / ".local/share/bod"))
    return main(default_root=root)


if __name__ == "__main__":
    raise SystemExit(cli())
