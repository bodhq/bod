"""vstup do spravce, definice prikazu, vypis agend a spolecne hlaseni chyb."""

import contextlib
import os
import subprocess
import sys
import tarfile
import urllib.error
from argparse import SUPPRESS, ArgumentParser, Namespace
from pathlib import Path

from . import DEPLOY_ROOT, console, operations
from .deployment import Deployment
from .files import read_env
from .installation import Installation, doctor
from .operations import SERVICES
from .self_update import refresh

VERSION = (DEPLOY_ROOT / "VERSION").read_text().strip()


def output_options() -> ArgumentParser:
    # volba za prikazem nesmi vychozi hodnotou prepsat volbu pred nim
    options = ArgumentParser(add_help=False, argument_default=SUPPRESS)
    options.add_argument(
        "--verbose", "-v", action="store_true", help="Zobrazit diagnostické detaily"
    )
    options.add_argument(
        "--json", action="store_true", help="Strojově čitelný výsledek"
    )
    return options


class CommandGroup:
    """kazda uroven sdili stejne volby vystupu, vcetne modules a cache."""

    def __init__(self, parent: ArgumentParser, destination: str):
        self.commands = parent.add_subparsers(dest=destination, required=True)
        self.options = output_options()

    def add(self, name: str, description: str) -> ArgumentParser:
        return self.commands.add_parser(
            name, parents=[self.options], help=description, description=description
        )


def deployment_commands(commands: CommandGroup) -> None:
    install = commands.add("install", "Nainstalovat aplikaci")
    update = commands.add("update", "Aktualizovat sestavu")
    for command in (install, update):
        command.add_argument("--modules", help="Čárkou oddělené moduly, all nebo none")
        command.add_argument("--bundle", type=Path, help="Offline vydání s OCI balíčky")
        command.add_argument(
            "--release", type=Path, help="Cesta ke katalogu release.json"
        )

    install.add_argument("--domain", help="Doména školy bez protokolu")
    https = install.add_mutually_exclusive_group()
    https.add_argument(
        "--proxy", action="store_true", default=None, help="HTTPS zajistí školní proxy"
    )
    https.add_argument(
        "--direct", action="store_false", dest="proxy", help="HTTPS zajistí Caddy"
    )
    install.add_argument("--yes", action="store_true", help="Potvrdit instalaci")
    # pri predani nove binarce uz dalsi kontrolu vydani nespoustime
    update.add_argument("--use-installed-release", action="store_true", help=SUPPRESS)

    export = commands.add("export", "Připravit offline vydání na počítači s Dockerem")
    export.add_argument("destination", type=Path, help="Prázdný cílový adresář")
    export.add_argument(
        "--modules", default="all", help="Výchozí výběr zahrnuje všechny agendy"
    )
    export.add_argument("--release", type=Path, help="Cesta ke katalogu release.json")


def service_commands(commands: CommandGroup) -> None:
    commands.add("doctor", "Ověřit Docker, Compose a volné místo")
    commands.add("status", "Zobrazit stav všech služeb")
    for name, action in (
        ("start", "Spustit"),
        ("stop", "Zastavit"),
        ("restart", "Restartovat"),
    ):
        command = commands.add(name, f"{action} celou instalaci nebo vybrané služby")
        command.add_argument(
            "services",
            nargs="*",
            choices=SERVICES,
            help="Bez výběru se příkaz vztahuje na všechny služby",
        )

    logs = commands.add("logs", "Zobrazit nebo sledovat logy služby")
    logs.add_argument("service", choices=SERVICES)
    logs.add_argument("--tail", type=int, default=100, help="Počet posledních řádků")
    logs.add_argument("--follow", "-f", action="store_true", help="Sledovat nové řádky")
    logs.add_argument("--since", help="Například 30m nebo čas RFC3339")
    logs.add_argument("--timestamps", action="store_true", help="Zobrazit čas záznamu")


def maintenance_commands(commands: CommandGroup) -> None:
    backup = commands.add("backup", "Zálohovat data a sestavu")
    backup.add_argument("destination", type=Path)
    archive = commands.add("archive", "Zálohovat školu do odděleného úložiště Restic")
    archive.add_argument(
        "--keep", type=int, required=True, help="Počet ověřených kopií"
    )
    health = commands.add("backup-health", "Ověřit dostupnost a stáří poslední kopie")
    health.add_argument("--max-age-hours", type=int, required=True)
    verify = commands.add("verify", "Ověřit zálohu")
    verify.add_argument("source", type=Path)
    verify.add_argument(
        "--max-age-hours", type=int, help="Nejvyšší přípustné stáří zálohy v hodinách"
    )

    restore = commands.add("restore", "Obnovit data a sestavu ze zálohy")
    restore.add_argument("source", type=Path)
    restore.add_argument(
        "--bundle", type=Path, help="Obnovit obrazy z odpovídajícího offline vydání"
    )
    restore.add_argument("--yes", action="store_true", help="Potvrdit obnovu")

    uninstall = commands.add("uninstall", "Odinstalovat se zachováním dat")
    uninstall.add_argument("--purge", action="store_true", help="Smazat i školní data")
    uninstall.add_argument("--yes", action="store_true", help="Potvrdit odinstalaci")
    uninstall.add_argument("--dry-run", action="store_true", help="Pouze zobrazit plán")

    cache = commands.add("cache", "Spravovat cache stažených balíčků")
    clean = CommandGroup(cache, "cache_action").add("clean", "Vyčistit cache balíčků")
    clean.add_argument("--dry-run", action="store_true", help="Pouze zobrazit plán")


def module_commands(commands: CommandGroup) -> None:
    modules = commands.add("modules", "Spravovat školní agendy")
    actions = CommandGroup(modules, "module_action")
    actions.add("list", "Vypsat agendy")
    info = actions.add("info", "Zobrazit verzi a závislosti agendy")
    info.add_argument("name")

    add = actions.add("add", "Přidat agendy včetně závislostí")
    remove = actions.add("remove", "Odebrat agendy se zachováním záznamů")
    for command in (add, remove):
        command.add_argument("names", nargs="+", help="Identifikátory agend")
        command.add_argument("--bundle", type=Path, help="Offline vydání s OCI balíčky")
    remove.add_argument(
        "--cascade", action="store_true", help="Odebrat také závislé agendy"
    )
    remove.add_argument("--dry-run", action="store_true", help="Pouze zobrazit plán")
    remove.add_argument("--yes", action="store_true", help="Potvrdit odebrání")


def parse_arguments(argv: list[str] | None, version: str) -> Namespace:
    parser = ArgumentParser(
        prog="bod",
        description="Instalace a správa školního systému bod.",
        parents=[output_options()],
    )
    parser.add_argument(
        "--root",
        type=Path,
        default=Path(os.environ.get("BOD_ROOT", Path.home() / ".local/share/bod")),
        help="Adresář školní instalace",
    )
    parser.add_argument("--version", action="version", version=f"bod {version}")
    commands = CommandGroup(parser, "command")
    deployment_commands(commands)
    service_commands(commands)
    maintenance_commands(commands)
    module_commands(commands)
    return parser.parse_args(argv, namespace=Namespace(verbose=False, json=False))


def show_modules(deployment: Deployment, name: str | None = None) -> None:
    installed = deployment.installed_modules()
    records = {
        key: {
            "id": key,
            "title": module["title"],
            "version": module["version"],
            "requires": module["requires"],
            "installed": key in installed,
            "web_enabled": deployment.release.web_enabled(key),
        }
        for key, module in deployment.release.modules.items()
    }
    if name is None:
        console.result(list(records.values()))
        console.table(
            ["Agenda", "Identifikátor", "Verze", "Web v balíčku", "Stav"],
            [
                [
                    item["title"],
                    item["id"],
                    item["version"],
                    "ano" if item["web_enabled"] else "ne",
                    "nainstalováno" if item["installed"] else "k dispozici",
                ]
                for item in records.values()
            ],
        )
        return

    if name not in records:
        raise ValueError(f"Neznámý modul: {name}")
    record = records[name]
    # zobrazime pouze agendy, ktere na modulu zavisi v teto skole
    required_by = [key for key in installed if name in records[key]["requires"]]
    console.result({**record, "required_by": required_by})
    output = console.current()
    if output and output.json_mode:
        return
    console.field("module_id", name, "Identifikátor")
    console.field("title", record["title"], "Agenda")
    console.field("version", record["version"], "Verze")
    console.field("installed", record["installed"])
    console.notice("Web v balíčku: " + ("ano" if record["web_enabled"] else "ne"))
    state = "Nainstalováno" if record["installed"] else "K dispozici"
    console.notice(f"Stav: {state}")
    console.field("requires", record["requires"], "Vyžaduje")
    if required_by:
        console.field("required_by", required_by, "Využívají")


def main(argv: list[str] | None = None) -> int:
    os.umask(0o077)
    if getattr(sys, "frozen", False):
        prepare_environment()
    args = parse_arguments(argv, VERSION)
    school = Installation(args.root)
    with console.Console(
        school.root, args.command, verbose=args.verbose, json_mode=args.json
    ) as output:
        code = execute(args, school, output)
        output.finish(code)
        return code


def prepare_environment() -> None:
    # pouzijeme certifikaty skolniho serveru i pro pribaleneho klienta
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
    # docker musi nacist knihovny hostitele, ne knihovny PyInstalleru
    if "LD_LIBRARY_PATH_ORIG" in os.environ:
        os.environ["LD_LIBRARY_PATH"] = os.environ["LD_LIBRARY_PATH_ORIG"]
    else:
        os.environ.pop("LD_LIBRARY_PATH", None)


def execute(args: Namespace, school: Installation, output: console.Console) -> int:
    try:
        check_installation(args.command, school)
        if args.command == "update":
            result = update_manager(args, school)
            if result is not None:
                # novy proces uz vypsal vysledek, druhy JSON by rozbil automatizaci
                output.delegated = True
                return result
        output.start()
        run_command(args, school)
        return 0
    except KeyboardInterrupt:
        output.fail(
            "Operace byla přerušena.",
            code="interrupted",
            recovery=recovery_hint(school),
        )
        return 130
    except EOFError:
        output.fail(
            "Chybí interaktivní odpověď. Použij úplné volby a --yes.",
            code="input_required",
        )
    except ValueError as error:
        output.fail(str(error), code="invalid_request", recovery=recovery_hint(school))
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as error:
        output.fail(
            console.tool_failure(error),
            code="operation_failed",
            recovery=recovery_hint(school),
        )
    except (
        OSError,
        KeyError,
        tarfile.TarError,
        urllib.error.URLError,
    ):
        output.fail(
            "Operaci se nepodařilo dokončit.",
            code="operation_failed",
            recovery=recovery_hint(school),
        )
    return 1


def check_installation(command: str, school: Installation) -> None:
    if command == "update" and not school.config.is_file():
        raise ValueError("Nejprve spusť bod install.")
    if command in {"doctor", "verify", "status", "logs"}:
        return
    if school.images.exists() and "BOD_RUNTIME" not in read_env(school.images):
        raise ValueError(
            "Tato instalace používá původní distribuční kontrakt. "
            "Nejprve uchovej její zálohu. Automatický převod není podporovaný."
        )


def update_manager(args: Namespace, school: Installation) -> int | None:
    # offline vydani a rucne vybrany katalog nesmeji sahat na GitHub
    if (
        not getattr(sys, "frozen", False)
        or args.bundle
        or args.release
        or args.use_installed_release
    ):
        return None
    return refresh(
        school.root,
        args.modules,
        current_version=VERSION,
        verbose=args.verbose,
        json_mode=args.json,
    )


def run_command(args: Namespace, school: Installation) -> None:
    match args.command:
        case "doctor":
            with console.step("environment", "Ověření prostředí"):
                doctor(school.root)
        case "verify":
            operations.verify_backup(args.source, args.max_age_hours)
        case "export":
            deployment = Deployment.open(school, catalog=args.release)
            deployment.export(args.destination, args.modules)
        case "install":
            if args.json and (not args.yes or not args.domain or args.modules is None):
                raise ValueError(
                    "Instalace s --json vyžaduje --yes, --domain a --modules."
                )
            deployment = Deployment.open(
                school, catalog=args.release, bundle=args.bundle
            )
            deployment.install(
                args.modules, domain=args.domain, proxy=args.proxy, yes=args.yes
            )
        case "update":
            deployment = Deployment.open(
                school, catalog=args.release, bundle=args.bundle
            )
            deployment.update(args.modules)
        case "modules":
            run_module_command(args, school)
        case _:
            operations.maintain(school, args)


def run_module_command(args: Namespace, school: Installation) -> None:
    if args.module_action in {"list", "info"}:
        show_modules(Deployment.for_modules(school), getattr(args, "name", None))
        return
    if not school.config.is_file():
        raise ValueError("Nejprve spusť bod install.")
    if args.module_action == "add":
        Deployment.for_modules(school, args.bundle).add_modules(args.names)
    elif args.module_action == "remove":
        with school.lock():
            operations.remove_modules(school, args)


def recovery_hint(school: Installation) -> str:
    with contextlib.suppress(OSError):
        if recovery := school.recovery_command():
            return recovery
    return console.recovery(
        school.root, "status" if school.config.is_file() else "doctor"
    )
