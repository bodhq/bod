"""Command-line interface for installing and maintaining bod."""

import argparse
import contextlib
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

from . import console, operations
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
    console.notice("Dostupné agendy:")
    for number, name in enumerate(identifiers, start=1):
        console.notice(f"  {number}. {catalog[name]['title']}")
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
        console.notice("Pokračuji se stávající konfigurací instalace.")
        return
    interactive = console.interactive()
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
    console.field("url", f"https://{args.domain}", "Adresa")
    console.notice(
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
        # prenosny python pouziva uloziste certifikatu serveru vcetne skolnich autorit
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
    output_options = argparse.ArgumentParser(add_help=False)
    output_options.add_argument(
        "--verbose",
        "-v",
        action="store_true",
        default=argparse.SUPPRESS,
        help="Zobrazit diagnostické detaily",
    )
    output_options.add_argument(
        "--json",
        action="store_true",
        default=argparse.SUPPRESS,
        help="Strojově čitelný výsledek",
    )
    parser = argparse.ArgumentParser(
        prog="bod",
        description="Instalace a správa školního systému bod.",
        parents=[output_options],
    )
    parser.add_argument(
        "--root",
        type=Path,
        default=default_root
        or Path(os.environ.get("BOD_ROOT", Path.home() / ".local/share/bod")),
    )
    parser.add_argument("--version", action="version", version=f"bod {VERSION}")
    commands = parser.add_subparsers(dest="command", required=True)
    for name in ("install", "update"):
        command = commands.add_parser(
            name,
            parents=[output_options],
            help="Nainstalovat aplikaci"
            if name == "install"
            else "Aktualizovat sestavu",
        )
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
    commands.add_parser(
        "doctor", parents=[output_options], help="Ověřit Docker, Compose a volné místo"
    )
    commands.add_parser(
        "status", parents=[output_options], help="Zobrazit stav všech služeb"
    )
    for name in ("start", "stop", "restart"):
        command = commands.add_parser(
            name,
            parents=[output_options],
            help={"start": "Spustit", "stop": "Zastavit", "restart": "Restartovat"}[
                name
            ]
            + " celou instalaci nebo vybrané služby",
        )
        command.add_argument(
            "services",
            nargs="*",
            choices=operations.SERVICES,
            help="Bez výběru se příkaz vztahuje na všechny služby",
        )
    uninstall = commands.add_parser(
        "uninstall", parents=[output_options], help="Odinstalovat se zachováním dat"
    )
    uninstall.add_argument("--purge", action="store_true", help="Smazat i školní data")
    uninstall.add_argument("--yes", action="store_true")
    uninstall.add_argument("--dry-run", action="store_true", help="Pouze zobrazit plán")
    cache = commands.add_parser(
        "cache", parents=[output_options], help="Spravovat cache stažených balíčků"
    ).add_subparsers(dest="cache_action", required=True)
    cache.add_parser("clean", parents=[output_options]).add_argument(
        "--dry-run", action="store_true"
    )
    logs = commands.add_parser(
        "logs", parents=[output_options], help="Zobrazit nebo sledovat logy služby"
    )
    logs.add_argument("service", choices=("api", "caddy", "db", "redis"))
    logs.add_argument("--tail", type=int, default=100)
    logs.add_argument("--follow", "-f", action="store_true")
    logs.add_argument("--since", help="Například 30m nebo čas RFC3339")
    logs.add_argument("--timestamps", action="store_true")
    commands.add_parser(
        "backup", parents=[output_options], help="Zálohovat data a sestavu"
    ).add_argument("destination", type=Path)
    commands.add_parser(
        "verify", parents=[output_options], help="Ověřit zálohu"
    ).add_argument("source", type=Path)
    restore = commands.add_parser(
        "restore", parents=[output_options], help="Obnovit data a sestavu ze zálohy"
    )
    restore.add_argument("source", type=Path)
    restore.add_argument("--yes", action="store_true")
    modules = commands.add_parser(
        "modules", parents=[output_options], help="Spravovat školní agendy"
    ).add_subparsers(dest="module_action", required=True)
    modules.add_parser("list", parents=[output_options], help="Vypsat agendy")
    info = modules.add_parser(
        "info", parents=[output_options], help="Zobrazit verzi a závislosti agendy"
    )
    info.add_argument("name")
    add = modules.add_parser(
        "add", parents=[output_options], help="Přidat agendy včetně závislostí"
    )
    add.add_argument("names", nargs="+")
    add.add_argument("--bundle", type=Path)
    remove = modules.add_parser(
        "remove", parents=[output_options], help="Odebrat agendy se zachováním záznamů"
    )
    remove.add_argument("names", nargs="+")
    remove.add_argument(
        "--cascade", action="store_true", help="Odebrat také závislé agendy"
    )
    remove.add_argument("--dry-run", action="store_true", help="Pouze zobrazit plán")
    remove.add_argument("--yes", action="store_true")
    remove.add_argument("--bundle", type=Path)
    export = commands.add_parser(
        "export",
        parents=[output_options],
        help="Připravit offline vydání na připojeném stroji s Dockerem",
    )
    export.add_argument("destination", type=Path)
    export.add_argument("--modules", default="all")
    export.add_argument("--release", type=Path)
    args = parser.parse_args(argv)
    args.verbose = getattr(args, "verbose", False)
    args.json = getattr(args, "json", False)
    installation = Installation(args.root)
    with console.Console(
        installation.root, args.command, verbose=args.verbose, json_mode=args.json
    ) as output:
        code = execute(args, installation)
        output.finish(code)
        return code


def execute(args, installation):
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
            result = refresh(
                installation.root,
                args.modules,
                verbose=args.verbose,
                json_mode=args.json,
            )
            if result is not None:
                console.current().delegated = True
                return result
        console.current().start()
        if args.command == "doctor":
            with console.step("environment", "Ověření prostředí"):
                doctor(installation.root)
            return 0
        if args.command == "modules" and args.module_action == "remove":
            if not installation.config.is_file():
                raise ValueError("Nejprve spusť bod install.")
            with installation.lock():
                operations.remove_modules(installation, args)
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
            previous = release.selection(",".join(previous) or "none")
            if args.command == "modules" and args.module_action in {"list", "info"}:
                records = {
                    name: {
                        "id": name,
                        "title": definition["title"],
                        "version": definition["version"],
                        "requires": definition["requires"],
                        "installed": name in previous,
                    }
                    for name, definition in release.modules.items()
                }
                if args.module_action == "info":
                    if args.name not in records:
                        raise ValueError(f"Neznámý modul: {args.name}")
                    record = records[args.name]
                    record["required_by"] = [
                        name
                        for name in previous
                        if args.name in release.modules[name]["requires"]
                    ]
                    console.result(record)
                    if not args.json:
                        console.field("module_id", args.name, "Identifikátor")
                        console.field("title", record["title"], "Agenda")
                        console.field("version", record["version"], "Verze")
                        console.field("installed", record["installed"])
                        console.notice(
                            "Stav: "
                            + (
                                "Nainstalováno"
                                if record["installed"]
                                else "K dispozici"
                            )
                        )
                        console.field("requires", record["requires"], "Vyžaduje")
                        if record["required_by"]:
                            console.field(
                                "required_by", record["required_by"], "Využívají"
                            )
                    return 0
                console.result(list(records.values()))
                console.table(
                    ["Agenda", "Identifikátor", "Verze", "Stav"],
                    [
                        [
                            item["title"],
                            name,
                            item["version"],
                            "nainstalováno" if item["installed"] else "k dispozici",
                        ]
                        for name, item in records.items()
                    ],
                )
                return 0
            value = (
                ",".join([*previous, *args.names])
                if adding
                else getattr(args, "modules", None)
            )
            if args.command == "install" and value is None and console.interactive():
                value = choose_modules(release)
            names = release.selection(
                value
                if value is not None
                else (",".join(previous) or "none")
                if existing.exists()
                else "all"
            )
            if args.command == "install" or adding:
                console.field("root", str(installation.root), "Instalace")
                requested_value = ",".join(args.names) if adding else value
                requested = (
                    names
                    if requested_value in {None, "all"}
                    else []
                    if requested_value == "none"
                    else list(
                        dict.fromkeys(
                            part.strip()
                            for part in requested_value.split(",")
                            if part.strip()
                        )
                    )
                )
                console.field("requested_modules", requested, "Vybráno")
                console.field(
                    "dependencies",
                    [
                        name
                        for name in names
                        if name not in requested and name not in previous
                    ],
                    "Nové závislosti",
                )
                if not names:
                    console.notice("Instaluje se samotné jádro.")
            if args.command == "export":
                with console.step("export", "Příprava offline vydání"):
                    release.export(
                        args.destination, names, installation.root / "cache/oras"
                    )
                console.field("bundle", str(args.destination), "Vydání")
                console.outcome("Offline vydání je připravené.")
                return 0
            updating = args.command == "update" or adding
            if updating and not installation.config.is_file():
                raise ValueError("Nejprve spusť bod install.")
            if args.command == "install":
                if args.json and (
                    not args.yes or not args.domain or args.modules is None
                ):
                    raise ValueError(
                        "Instalace s --json vyžaduje --yes, --domain a --modules."
                    )
                if (installation.root / ".initialized").exists():
                    raise ValueError("Instalace už existuje; použij update.")
                installation_options(installation, args)
            with console.step("environment", "Ověření prostředí"):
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
                if adding:
                    console.outcome(
                        "Agendy jsou přidané."
                        if console.current().fields.get("changed")
                        else "Vybrané agendy už jsou nainstalované."
                    )
            return 0
        if args.command == "verify":
            installation.validate_backup(args.source)
            console.field("backup", str(args.source), "Záloha")
            console.outcome("Záloha je kompletní a kontrolní součty souhlasí.")
            return 0
        if args.command == "restore" and not installation.config.is_file():
            installation.validate_backup(args.source)
            installation.root.mkdir(parents=True, exist_ok=True, mode=0o700)
        elif not installation.config.is_file():
            raise ValueError("V tomto adresáři není instalace bod; ověř --root.")
        if args.command == "logs":
            if not 1 <= args.tail <= 1000:
                raise ValueError("Počet řádků musí být mezi 1 a 1000.")
            if args.json:
                raise ValueError("Příkaz logs vrací proud logů; použij ho bez --json.")
            installation.compose(
                "logs",
                "--tail",
                str(args.tail),
                *(["--follow"] if args.follow else []),
                *(["--timestamps"] if args.timestamps else []),
                *(["--since", args.since] if args.since else []),
                args.service,
                timeout=None if args.follow else 300,
                display=True,
            )
            return 0
        if args.command == "status":
            operations.status(installation, as_json=args.json)
            return 0
        with installation.lock():
            if args.command in {"start", "stop", "restart"}:
                with console.step(
                    args.command,
                    {
                        "start": "Spuštění služeb",
                        "stop": "Zastavení služeb",
                        "restart": "Restart služeb",
                    }[args.command],
                ):
                    operations.lifecycle(installation, args.command, args.services)
            elif args.command == "uninstall":
                operations.uninstall(installation, args)
            elif args.command == "cache":
                operations.clean_cache(installation, dry_run=args.dry_run)
            elif args.command == "backup":
                with console.step("backup", "Záloha školních dat"):
                    installation.backup(args.destination)
                console.outcome("Záloha je dokončená.")
            elif args.command == "restore":
                operations.confirm("Obnovit školní data ze zálohy?", yes=args.yes)
                with console.step("restore", "Obnova školních dat"):
                    installation.restore(args.source)
        return 0
    except KeyboardInterrupt:
        console.current().fail(
            "Operace byla přerušena.",
            code="interrupted",
            recovery=console.recovery(installation.root),
        )
        return 130
    except EOFError:
        console.current().fail(
            "Chybí interaktivní odpověď. Použij úplné volby a --yes.",
            code="input_required",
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
        recovery = console.recovery(
            installation.root, "status" if installation.config.is_file() else "doctor"
        )
        with contextlib.suppress(OSError):
            recovery = installation.recovery_command() or recovery
        message = (
            str(error)
            if isinstance(error, ValueError)
            else ("Operace selhala. Podrobnosti zobrazíte pomocí --verbose.")
        )
        code = (
            "invalid_request" if isinstance(error, ValueError) else "operation_failed"
        )
        console.current().fail(message, code=code, recovery=recovery)
        return 1


def refresh(root, modules, *, verbose=False, json_mode=False):
    """Use the latest manager for online updates; keep the old binary on failure."""
    with console.step("manager", "Kontrola správce"):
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
        if verbose:
            command.append("--verbose")
        if json_mode:
            command.append("--json")
        env = os.environ | {"PYINSTALLER_RESET_ENVIRONMENT": "1"}
        # pribalene knihovny nepredavame novemu procesu ani hostitelskemu dockeru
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
