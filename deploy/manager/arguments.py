"""strom prikazu spravce a jejich napoveda."""

import os
from argparse import SUPPRESS, ArgumentParser, Namespace
from pathlib import Path

from .operations import SERVICES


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
