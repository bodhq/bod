"""Command-line interface for installing and maintaining bod."""

import argparse
import json
import os
import platform
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import urllib.error
import urllib.request
from pathlib import Path

from .installation import (
    Installation,
    checksum,
    doctor,
    prepare,
    read_env,
    school_domain,
)
from .release import Release

RELEASES = "https://github.com/bodhq/bod/releases"
VERSION = Path(__file__).with_name("VERSION").read_text().strip()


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


def installation_options(installation, args):
    if installation.config.exists():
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
    print(f"Adresa: https://{args.domain}\nInstalace: {installation.root}")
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
    parser = argparse.ArgumentParser(prog="bod", description=__doc__)
    parser.add_argument(
        "--root",
        type=Path,
        default=default_root
        or Path(os.environ.get("BOD_ROOT", Path.home() / ".local/share/bod")),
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
    installation = Installation(args.root)
    try:
        if (
            installation.images.exists()
            and "BOD_RUNTIME" not in read_env(installation.images)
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
            if not installation.config.is_file():
                raise ValueError("Nejprve spusť bod install.")
            result = refresh(installation.root, args.modules)
            if result is not None:
                return result
        if args.command == "doctor":
            doctor(installation.root)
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
                and (installation.root / "release.json").exists()
            ):
                path = installation.root / "release.json"
            release = Release(path)
            existing = installation.root / "release.json"
            current_runtime = (
                read_env(installation.images).get("BOD_RUNTIME")
                if installation.images.exists()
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
                release.export(
                    args.destination, names, installation.root / "cache/oras"
                )
                print(f"Offline vydání: {args.destination}")
                return 0
            updating = args.command == "update" or adding
            if updating and not installation.config.is_file():
                raise ValueError("Nejprve spusť bod install.")
            if args.command == "install":
                if (installation.root / ".initialized").exists():
                    raise ValueError("Instalace už existuje; použij update.")
                installation_options(installation, args)
            doctor(installation.root)
            prepare(installation.root, Path(__file__).parent)
            with installation.lock():
                if installation.images.exists():
                    active = Path(read_env(installation.images)["BOD_RUNTIME"])
                    release.check_upgrade(
                        json.loads((active / "modules.json").read_text()), names
                    )
                runtime = release.prepare(installation.root, names, offline=bundle)
                installation.activate(
                    release,
                    runtime,
                    offline=bool(bundle),
                    updating=updating,
                    domain=getattr(args, "domain", None),
                    proxy=getattr(args, "proxy", None),
                )
            return 0
        if args.command == "verify":
            installation.validate_backup(args.source)
            print("Záloha je kompletní a kontrolní součty souhlasí.")
            return 0
        if not installation.config.is_file():
            raise ValueError("V tomto adresáři není instalace bod; ověř --root.")
        with installation.lock():
            if args.command == "status":
                if recovery := installation.recovery_command():
                    print(f"Nedokončená aktualizace. Obnov zálohu: {recovery}")
                installation.compose("ps")
            elif args.command == "logs":
                if not 1 <= args.tail <= 1000:
                    raise ValueError("Počet řádků musí být mezi 1 a 1000.")
                installation.compose("logs", "--tail", str(args.tail), args.service)
            elif args.command == "backup":
                installation.backup(args.destination)
            elif args.command == "restore":
                if (
                    not args.yes
                    and input("Obnovit školní data? [ano/ne]: ").strip().lower()
                    != "ano"
                ):
                    raise ValueError("Obnova nebyla potvrzena.")
                installation.restore(args.source)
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
    if tuple(map(int, version[1:].split("."))) <= tuple(
        map(int, VERSION[1:].split("."))
    ):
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
