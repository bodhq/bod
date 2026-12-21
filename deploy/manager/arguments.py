import argparse
import os
from pathlib import Path

from .operations import SERVICES


def parse_arguments(argv, version: str) -> argparse.Namespace:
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
        default=Path(os.environ.get("BOD_ROOT", Path.home() / ".local/share/bod")),
    )
    parser.add_argument("--version", action="version", version=f"bod {version}")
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
            choices=SERVICES,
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
    restore.add_argument(
        "--bundle",
        type=Path,
        help="Obnovit bez stahování obrazů z odpovídajícího offline vydání",
    )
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
    return args
