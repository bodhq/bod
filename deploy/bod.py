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

APP = ("caddy", "web", "api")
BACKUP = ("config.env", "images.env", "database.dump", "media.tar.gz")
TEMPLATES = ("compose.yml", "Caddyfile")
ASSETS = TEMPLATES
RELEASES = "https://github.com/bodhq/bod/releases"
VERSION = (
    Path(__file__).with_name("VERSION").read_text().strip()
    if Path(__file__).with_name("VERSION").exists()
    else "development"
)


def module_manifest():
    packaged = Path(__file__).with_name("module-manifest.json")
    source = Path(__file__).resolve().parent.parent / "packages/modules/manifest.json"
    return json.loads((packaged if packaged.exists() else source).read_text())


def module_selection(value):
    manifest = module_manifest()
    definitions = manifest["modules"]
    if value in {"all", "full"}:
        requested = list(definitions)
    elif value in {"none", "core"}:
        requested = []
    else:
        requested = [name.strip() for name in value.split(",") if name.strip()]
        if not requested:
            raise ValueError("Zvol alespoň jeden modul, nebo none pro samotné jádro.")
    selected, visiting = set(), set()

    def add(module):
        if module not in definitions:
            raise ValueError(f"Neznámý modul: {module}")
        if module in visiting:
            raise ValueError("Registr modulů obsahuje cyklus závislostí.")
        if module in selected:
            return
        visiting.add(module)
        for dependency in definitions[module]["requires"]:
            add(dependency)
        visiting.remove(module)
        selected.add(module)

    for module in requested:
        add(module)
    for profile, modules in manifest["profiles"].items():
        if selected == set(modules):
            return profile, modules
    raise ValueError("Pro tuto kombinaci není připravená distribuční sestava.")


def release_images(directory, profile, modules, image_file=None):
    descriptor = directory / "modules.json"
    if descriptor.is_file():
        if set(json.loads(descriptor.read_text())["modules"]) != set(modules):
            raise ValueError("Offline balíček obsahuje jinou sestavu modulů.")
        return read_env(image_file or directory / "images.env")
    if image_file and image_file.is_file():
        if profile != "full":
            raise ValueError("Dílčí offline sestava vyžaduje modules.json.")
        return read_env(image_file)
    if (
        directory.resolve() != Path(__file__).resolve().parent
        and not descriptor.exists()
    ):
        raise ValueError("Vydání musí obsahovat modules.json a images.env.")
    suffix = "" if profile == "full" else "-" + profile
    return {
        f"{service.upper()}_IMAGE": f"ghcr.io/bodhq/bod/{service}:{VERSION}{suffix}"
        for service in ("api", "web")
    }


def selected_release(school, args, directory, updating=False):
    current = read_env(school.config) if school.config.exists() else {}
    value = args.modules
    if value is None:
        if "BOD_MODULES" in current or (school.root / ".initialized").exists():
            value = current.get("BOD_MODULES", "all")
        elif (directory / "modules.json").exists():
            value = (
                ",".join(
                    json.loads((directory / "modules.json").read_text())["modules"]
                )
                or "none"
            )
        elif sys.stdin.isatty() and not updating:
            manifest = module_manifest()
            choices = list(manifest["profiles"].items())
            print("Co chceš ve škole používat?")
            for number, (profile, names) in enumerate(choices, start=1):
                label = " + ".join(manifest["modules"][name]["title"] for name in names)
                print(f"  {number}. {label or 'Pouze účty a přístupy'}")
            default = next(
                i for i, (name, _) in enumerate(choices, start=1) if name == "full"
            )
            choice = input(f"Vyber sestavu ({default}): ").strip() or str(default)
            if not choice.isdigit() or not 1 <= int(choice) <= len(choices):
                raise ValueError("Zvol číslo nabídnuté sestavy.")
            value = ",".join(choices[int(choice) - 1][1]) or "none"
        else:
            value = "all"
    profile, modules = module_selection(value)
    if current and (updating or "BOD_MODULES" in current):
        _, previous = module_selection(current.get("BOD_MODULES", "all"))
        if not set(previous).issubset(modules):
            raise ValueError(
                "Instalovaný modul nelze odebrat aktualizací. Data zůstávají zachovaná."
            )
        if not updating and set(previous) != set(modules):
            raise ValueError("Další modul přidej pomocí update --modules.")
    print("Výsledná sestava: " + (", ".join(modules) or "samotné jádro"))
    return profile, modules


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

    def install(self, domain, proxy, offline=False, archive=None, module_ids=None):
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
        if offline:
            self.load_images(archive or self.root / "images.tar")
        else:
            self.compose("pull", "--policy", "missing")
        if module_ids is not None:
            self.verify_modules(read_env(self.images), module_ids)
            config = read_env(self.config)
            config["BOD_MODULES"] = ",".join(module_ids) or "none"
            write_env(self.config, config)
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
            for name in ("config.env", "images.env"):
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
        if set(images) != {"API_IMAGE", "WEB_IMAGE"}:
            raise ValueError("Záloha obsahuje neplatné odkazy na obrazy.")
        return read_env(source / "config.env")

    def restore(self, source):
        self.require_space()
        source = source.resolve()
        config = self.validate_backup(source)
        candidate = config["BOD_PROJECT"][:30] + "-r-" + secrets.token_hex(6)
        arguments = {
            "project": candidate,
            "config": source / "config.env",
            "images": source / "images.env",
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
                    'exec pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --exit-on-error --no-owner',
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
            write_env(self.images, read_env(source / "images.env"))
            write_env(self.config, config)
            marker.touch(mode=0o600)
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
                    "Obnova je dokončená; původní databázový projekt ještě ručně zastav.",
                    file=sys.stderr,
                )
        print("Obnova dokončena. Původní volumes zůstaly zachované.")

    def verify_modules(self, refs, modules):
        if set(refs) != {"API_IMAGE", "WEB_IMAGE"} or any(
            not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_./:@-]*", value)
            for value in refs.values()
        ):
            raise ValueError("Neplatné odkazy na obrazy API a webu.")
        commands = {
            "API_IMAGE": [
                "python",
                "-c",
                "import json; from server.core.modules import installed; print(json.dumps(list(installed)))",
            ],
            "WEB_IMAGE": [
                "node",
                "-e",
                "console.log(JSON.stringify(require('/app/modules.json').modules))",
            ],
        }
        for key, command in commands.items():
            result = subprocess.run(
                [
                    "docker",
                    "run",
                    "--rm",
                    "--network",
                    "none",
                    "--entrypoint",
                    command[0],
                    refs[key],
                    *command[1:],
                ],
                capture_output=True,
                text=True,
                check=True,
                timeout=30,
            )
            if set(json.loads(result.stdout)) != set(modules):
                raise ValueError(
                    "Obrazy API a webu neodpovídají vybrané sestavě modulů."
                )

    def update(self, images, offline=False, module_ids=None):
        self.require_space()
        images = images.resolve()
        if images == self.images:
            raise ValueError(
                "Nové obrazy předej jako jiný soubor; původní images.env nepřepisuj."
            )
        refs = read_env(images)
        if set(refs) != {"API_IMAGE", "WEB_IMAGE"}:
            raise ValueError("images.env musí obsahovat pouze API_IMAGE a WEB_IMAGE.")
        templates = runtime_files(images.parent)
        if templates:
            try:
                self.compose(
                    "config",
                    "--quiet",
                    images=images,
                    definition=images.parent / "compose.yml",
                    capture_output=True,
                )
            except subprocess.CalledProcessError:
                raise ValueError(
                    "Nová Compose konfigurace není platná. Instalace se nezměnila."
                ) from None
        if offline:
            self.load_images(images.parent / "images.tar")
        else:
            self.compose("pull", "--policy", "missing", "api", "web", images=images)
        if module_ids is not None:
            self.verify_modules(refs, module_ids)
        folder = self.root / "backups" / datetime.now(UTC).strftime("%Y%m%dT%H%M%S%fZ")
        self.backup(folder)
        try:
            for path in templates:
                write_file(self.root / path.name, path.read_bytes())
            write_env(self.images, refs)
            if module_ids is not None:
                config = read_env(self.config)
                config["BOD_MODULES"] = ",".join(module_ids) or "none"
                write_env(self.config, config)
            self.compose(
                "up",
                "-d",
                "--wait",
                "--wait-timeout",
                "180",
                *(["--pull", "never"] if offline else []),
                "api",
                "web",
            )
            # Compose cannot detect changes to the contents of a bind-mounted file.
            self.compose(
                "up",
                "-d",
                "--wait",
                "--wait-timeout",
                "180",
                "--no-deps",
                "--force-recreate",
                *(["--pull", "never"] if offline else []),
                "caddy",
            )
        except (OSError, subprocess.CalledProcessError, subprocess.TimeoutExpired):
            command = (
                ["bod"]
                if __package__ or getattr(sys, "frozen", False)
                else [sys.executable, str(Path(__file__).resolve())]
            )
            recovery = shlex.join(
                [*command, "--root", str(self.root), "restore", str(folder)]
            )
            raise ValueError(
                f"Aktualizace selhala. Nové obrazy mohou zůstat zvolené; záloha: {folder}. "
                f"Pro obnovu spusť: {recovery}"
            ) from None
        print(f"Aktualizace dokončena. Předchozí stav: {folder}")


def main(argv=None, *, default_root=None):
    os.umask(0o077)
    if getattr(sys, "frozen", False):
        original = os.environ.get("LD_LIBRARY_PATH_ORIG")
        if original is None:
            os.environ.pop("LD_LIBRARY_PATH", None)
        else:
            os.environ["LD_LIBRARY_PATH"] = original
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--root",
        type=Path,
        default=default_root or Path(__file__).resolve().parent,
        help="Trvalý adresář instalace, konfigurace a záloh",
    )
    parser.add_argument("--version", action="version", version=f"bod {VERSION}")
    commands = parser.add_subparsers(dest="command", required=True)
    installer = commands.add_parser("install")
    installer.add_argument("--domain")
    installer.add_argument(
        "--modules", help="school,rooms,timetable,classbook; all nebo none"
    )
    https = installer.add_mutually_exclusive_group()
    https.add_argument(
        "--proxy", action="store_true", default=None, help="HTTPS ukončuje školní proxy"
    )
    https.add_argument(
        "--direct",
        action="store_false",
        dest="proxy",
        help="Automatické HTTPS přes Caddy",
    )
    installer.add_argument(
        "--yes", action="store_true", help="Přeskočit potvrzení instalačního souhrnu"
    )
    installer.add_argument("--offline", action="store_true")
    installer.add_argument(
        "--bundle", type=Path, help="Adresář rozbaleného offline vydání"
    )
    commands.add_parser("doctor", help="Ověření Dockeru, Compose a volného místa")
    module_commands = commands.add_parser(
        "modules", help="Dostupné moduly a jejich doinstalování"
    )
    module_actions = module_commands.add_subparsers(dest="module_action", required=True)
    module_actions.add_parser("list")
    add_module = module_actions.add_parser("add")
    add_module.add_argument(
        "names", nargs="+", help="Například timetable nebo classbook"
    )
    add_module.add_argument(
        "--bundle", type=Path, help="Nové offline vydání pro cílovou sestavu"
    )
    add_module.add_argument("--offline", action="store_true")
    commands.add_parser("status")
    logs = commands.add_parser("logs", help="Poslední provozní zprávy vybrané služby")
    logs.add_argument("service", choices=("api", "web", "caddy", "db", "redis"))
    logs.add_argument("--tail", type=int, default=100, metavar="1–1000")
    commands.add_parser("backup").add_argument("destination", type=Path)
    commands.add_parser(
        "verify", help="Ověření souborů zálohy bez Dockeru"
    ).add_argument("source", type=Path)
    updater = commands.add_parser("update")
    updater.add_argument("--modules", help="Zachovat současné moduly nebo přidat další")
    updater.add_argument(
        "images",
        type=Path,
        nargs="?",
        help="Volitelný offline balíček; jinak nejnovější stabilní vydání",
    )
    updater.add_argument("--offline", action="store_true")
    updater.add_argument(
        "--use-installed-release", action="store_true", help=argparse.SUPPRESS
    )
    restorer = commands.add_parser("restore")
    restorer.add_argument("source", type=Path)
    restorer.add_argument("--yes", action="store_true")
    args = parser.parse_args(argv)
    school = School(args.root)
    try:
        if args.command == "modules":
            current = read_env(school.config) if school.config.exists() else {}
            _, previous = module_selection(
                current.get("BOD_MODULES", "all") if current else "none"
            )
            if args.module_action == "list":
                for name, definition in module_manifest()["modules"].items():
                    status = "nainstalováno" if name in previous else "k dispozici"
                    requires = ", ".join(definition["requires"]) or "pouze jádro"
                    print(
                        f"{name}: {definition['title']} — {status}; vyžaduje {requires}"
                    )
                return 0
            args.command = "update"
            args.modules = ",".join([*previous, *args.names])
            args.images = args.bundle
            args.use_installed_release = False
        if (
            args.command not in {"install", "doctor", "verify"}
            and not school.config.is_file()
        ):
            raise ValueError(
                "V tomto adresáři není instalace bod. Ověř --root, nebo spusť install."
            )
        if args.command == "doctor":
            doctor(school.root)
            if school.config.exists():
                school.compose("config", "--quiet", capture_output=True)
                print("Konfigurace instalace je v pořádku.")
        elif args.command == "status":
            school.compose("ps")
        elif args.command == "logs":
            if not 1 <= args.tail <= 1000:
                raise ValueError("Počet řádků musí být mezi 1 a 1000.")
            school.compose("logs", "--tail", str(args.tail), args.service)
        elif args.command == "verify":
            school.validate_backup(args.source)
            print(
                "Záloha je kompletní a kontrolní součty souhlasí."
                if (args.source / ".complete").stat().st_size
                else "Záloha staršího formátu je čitelná; neobsahuje kontrolní součty."
            )
        else:
            if args.command == "update" and args.images is None:
                if (
                    getattr(sys, "frozen", False)
                    and not args.offline
                    and not args.use_installed_release
                ):
                    result = refresh(school.root, args.modules)
                    if result is not None:
                        return result
                args.images = Path(__file__).resolve().parent / "images.env"
            if args.command == "install":
                bundle = (args.bundle or Path(__file__).resolve().parent).resolve()
                if (school.root / ".initialized").exists():
                    raise ValueError(
                        "Instalace už existuje. Pro aktualizaci nebo přidání modulu použij update."
                    )
                profile, module_ids = selected_release(school, args, bundle)
                refs = release_images(bundle, profile, module_ids)
                installation_options(school, args)
                doctor(school.root)
                school.root.mkdir(parents=True, exist_ok=True, mode=0o700)
            with school.lock():
                if args.command == "install":
                    prepare(school.root, bundle)
                    write_env(school.images, refs)
                    school.install(
                        args.domain,
                        args.proxy,
                        args.offline,
                        archive=bundle / "images.tar" if args.bundle else None,
                        module_ids=module_ids,
                    )
                elif args.command == "backup":
                    school.backup(args.destination)
                elif args.command == "update":
                    images = (
                        args.images / "images.env"
                        if args.images.is_dir()
                        else args.images
                    )
                    if images.resolve() == school.images:
                        raise ValueError(
                            "Nové vydání předej jako jiný soubor nebo balíček."
                        )
                    profile, module_ids = selected_release(
                        school, args, images.parent, updating=True
                    )
                    refs = release_images(images.parent, profile, module_ids, images)
                    with tempfile.TemporaryDirectory(prefix="bod-update-") as temporary:
                        candidate = Path(temporary)
                        for path in runtime_files(images.parent):
                            shutil.copyfile(path, candidate / path.name)
                        write_env(candidate / "images.env", refs)
                        if args.offline:
                            # The large image archive stays in its original release directory.
                            (candidate / "images.tar").symlink_to(
                                images.parent / "images.tar"
                            )
                        school.update(
                            candidate / "images.env",
                            args.offline,
                            module_ids=module_ids,
                        )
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
            "Chybí interaktivní odpověď. Použij --domain, --direct nebo --proxy a --yes.",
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
    architecture = {"x86_64": "amd64"}.get(platform.machine())
    if architecture is None or sys.platform != "linux":
        raise ValueError("Automatická aktualizace podporuje Linux amd64.")
    name = f"bod-linux-{architecture}"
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
        with os.fdopen(descriptor, "wb") as output:
            with urllib.request.urlopen(url, timeout=60) as response:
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
    raise SystemExit(cli() if getattr(sys, "frozen", False) else main())
