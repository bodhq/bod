"""Command-line interface for installing and maintaining bod."""

import contextlib
import json
import os
import subprocess
import sys
import tarfile
import urllib.error
import urllib.request
from pathlib import Path

from . import DEPLOY_ROOT, console, operations
from .arguments import parse_arguments
from .installation import (
    Installation,
    doctor,
    prepare,
    read_env,
    school_domain,
)
from .release import Release
from .self_update import refresh

VERSION = (DEPLOY_ROOT / "VERSION").read_text().strip()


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


def main(argv=None):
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
    args = parse_arguments(argv, VERSION)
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
                current_version=VERSION,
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
                bundle / "release.json" if bundle else DEPLOY_ROOT / "release.json"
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
            prepare(installation.root, DEPLOY_ROOT)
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
            _, checksums_verified = installation.validate_backup(args.source)
            console.field("backup", str(args.source), "Záloha")
            console.field("checksums_verified", checksums_verified)
            console.outcome(
                "Záloha je kompletní a kontrolní součty souhlasí."
                if checksums_verified
                else "Záloha je kompletní. Starší formát neobsahuje kontrolní součty."
            )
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
                    installation.restore(args.source, bundle=args.bundle)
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
