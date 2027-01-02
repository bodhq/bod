"""provozni prikazy jedne skoly bez plosneho cisteni hostitelskeho dockeru."""

import json
import shutil
import time
from argparse import Namespace
from pathlib import Path

from . import console
from .backup import Backup
from .compose import validate_limits
from .files import TEMPLATES, read_env
from .installation import Installation
from .release import Release
from .scheduled_backup import Archive
from .service_logs import SERVICES as SERVICE_NAMES

SERVICES = tuple(SERVICE_NAMES)


def verify_backup(source: Path, max_age_hours: int | None = None) -> None:
    if max_age_hours is not None and max_age_hours < 1:
        raise ValueError("Stáří zálohy zadej v celých kladných hodinách.")
    _, verified = Backup(source).validate(max_age_hours=max_age_hours)
    console.field("backup", str(source), "Záloha")
    console.field("checksums_verified", verified)
    console.outcome(
        "Záloha je kompletní a kontrolní součty souhlasí."
        if verified
        else "Záloha je kompletní. Starší formát neobsahuje kontrolní součty."
    )


def logs(school: Installation, args: Namespace) -> None:
    if not 1 <= args.tail <= 1000:
        raise ValueError("Počet řádků musí být mezi 1 a 1000.")
    if args.json:
        raise ValueError("Příkaz logs vrací proud logů. Použij ho bez --json.")
    school.compose(
        "logs",
        "--no-color",
        "--no-log-prefix",
        "--tail",
        str(args.tail),
        *(["--follow"] if args.follow else []),
        *(["--timestamps"] if args.timestamps else []),
        *(["--since", args.since] if args.since else []),
        args.service,
        timeout=None if args.follow else 300,
        display=True,
    )


def maintain(school: Installation, args: Namespace) -> None:
    if not school.config.is_file():
        if args.command != "restore":
            raise ValueError("V tomto adresáři není instalace bod. Ověř --root.")
        # na novem serveru vytvorime adresar teprve po kontrole zalohy
        school.validate_backup(args.source)
        school.root.mkdir(parents=True, exist_ok=True, mode=0o700)

    # prubeh udrzby musi byt videt i v dalsim terminalu
    if args.command == "logs":
        logs(school, args)
        return
    if args.command == "backup-health":
        Archive(school).health(args.max_age_hours)
        return
    if args.command == "status":
        status(school, as_json=args.json)
        return

    with school.lock():
        match args.command:
            case "start" | "stop" | "restart":
                lifecycle(school, args.command, args.services)
            case "uninstall":
                uninstall(school, args)
            case "cache":
                clean_cache(school, dry_run=args.dry_run)
            case "archive":
                with console.step("archive", "Oddělená záloha a kontrolní čtení"):
                    Archive(school).capture(args.keep)
                console.outcome("Kopie je uložená a kontrolní součty souhlasí.")
            case "backup":
                with console.step("backup", "Záloha školních dat"):
                    school.backup(args.destination)
                console.outcome("Záloha je dokončená.")
            case "restore":
                confirm("Obnovit školní data ze zálohy?", yes=args.yes)
                with console.step("restore", "Obnova školních dat"):
                    school.restore(args.source, bundle=args.bundle)
                    Archive(school).record(restored=int(time.time()))
            case _:
                raise ValueError(f"Neznámý příkaz: {args.command}")


def confirm(message: str, *, yes: bool = False) -> None:
    console.notice(message)
    if yes:
        return
    if not console.interactive():
        raise ValueError("Bez interaktivního terminálu potvrď operaci pomocí --yes.")
    if input("Pokračovat? [ano/ne]: ").strip().lower() != "ano":
        raise ValueError("Operace nebyla potvrzena.")


def require_recovered(installation: Installation) -> None:
    if recovery := installation.recovery_command():
        raise ValueError(f"Nedokončená aktualizace. Obnov zálohu: {recovery}")


def lifecycle(installation: Installation, command: str, services: list[str]) -> None:
    titles = {
        "start": "Spuštění služeb",
        "stop": "Zastavení služeb",
        "restart": "Restart služeb",
    }
    with console.step(command, titles[command]):
        if command != "stop":
            require_recovered(installation)
            validate_limits(read_env(installation.config))
        if command in {"stop", "restart"}:
            installation.compose("stop", *services)
        if command != "stop":
            # po odinstalaci je treba znovu vytvorit kontejnery z mistnich obrazu
            installation.start_services(*services, offline=True)
    console.field("services", list(services or SERVICES), "Služby")
    console.outcome(
        {
            "start": "Služby jsou spuštěné.",
            "stop": "Služby jsou zastavené.",
            "restart": "Služby jsou restartované.",
        }[command]
    )


def remove_modules(installation: Installation, args: Namespace) -> None:
    require_recovered(installation)
    release = Release(installation.root / "release.json")
    previous = installation.installed_state()
    if tuple(map(int, previous["core_version"].split("."))) < (0, 1, 2):
        raise ValueError(
            "Odebrání modulů vyžaduje jádro 0.1.2 nebo novější. "
            "Nejdřív spusť bod update."
        )
    installed = release.selection(",".join(previous["modules"]) or "none")
    names = release.removal(installed, args.names, cascade=args.cascade)
    removed = [name for name in installed if name not in names]
    message = (
        "Odebrat moduly: "
        + ", ".join(removed)
        + ". Závislosti, které už nejsou potřeba, se automaticky nemažou.\n"
        "Školní záznamy zůstanou v databázi. Před změnou vznikne záloha."
    )
    console.field("root", str(installation.root), "Instalace")
    console.field("removed_modules", removed, "Odebrat")
    console.field("remaining_modules", names, "Zůstanou")
    if not names:
        console.notice("Zůstane nainstalované samotné jádro.")
    console.field("preserve_data", True)
    console.field("dry_run", args.dry_run)
    if args.dry_run:
        console.field("changed", False)
        console.notice(message)
        console.outcome("Náhled dokončen. Sestava se nezměnila.")
        return
    confirm(message, yes=args.yes)
    release.check_upgrade(previous, names, allow_removal=True)
    runtime = release.prepare(installation.root, names, offline=args.bundle)
    installation.activate(release, runtime, updating=True, offline=bool(args.bundle))
    console.outcome("Agendy jsou odebrané. Školní záznamy zůstaly zachované.")


def uninstall(installation: Installation, args: Namespace) -> None:
    require_recovered(installation)
    message = (
        "Odstraní se kontejnery a sítě této instalace. Data a konfigurace zůstanou. "
        "bod start instalaci znovu spustí."
    )
    if args.purge:
        message = (
            "Nenávratně se smažou kontejnery, volumes s databází, médii a certifikáty "
            "aktuálního projektu i konfigurace, runtime a cache této instalace.\n"
            "Zálohy, binárka bod, sdílené Docker obrazy "
            "a staré projekty obnovy zůstanou. "
            "Před smazáním si vytvoř zálohu pomocí bod backup."
        )
    console.field("root", str(installation.root), "Instalace")
    console.field("purge", args.purge)
    console.field("preserve_data", not args.purge)
    console.field("dry_run", args.dry_run)
    if args.dry_run:
        console.field("changed", False)
        console.notice(message)
        console.outcome("Náhled dokončen. Instalace se nezměnila.")
        return
    confirm(message, yes=args.yes)
    with console.step("uninstall", "Odstranění kontejnerů"):
        installation.compose(
            "down", "--remove-orphans", *(["--volumes"] if args.purge else [])
        )
    console.field("changed", True)
    if args.purge:
        with console.step("purge", "Odstranění konfigurace a balíčků"):
            # vlastni root muze byt sdileny adresar; mazeme jen cesty spravovane
            # instalatorem, nikdy cely adresar nebo zalohy vedle runtime
            for name in ("runtimes", "cache"):
                path = installation.root / name
                if path.is_symlink():
                    path.unlink()
                elif path.exists():
                    shutil.rmtree(path)
            for name in (
                *TEMPLATES,
                "config.env",
                "images.env",
                "release.json",
                ".initialized",
                ".first-admin.txt",
            ):
                (installation.root / name).unlink(missing_ok=True)
        console.outcome(
            "Instalace byla smazána. Zálohy a správce bod zůstaly zachované."
        )
    else:
        console.outcome(
            "Kontejnery odstraněné. Data zůstala zachovaná. Pro návrat spusť bod start."
        )


def clean_cache(installation: Installation, *, dry_run: bool = False) -> None:
    path = installation.root / "cache"
    console.field("cache", str(path), "Cache")
    console.field("dry_run", dry_run)
    if dry_run:
        console.field("changed", False)
        console.outcome("Náhled dokončen. Cache se nezměnila.")
        return
    existed = path.exists() or path.is_symlink()
    with console.step("cache", "Čištění stažených balíčků"):
        if path.is_symlink():
            path.unlink()
        elif path.exists():
            shutil.rmtree(path)
    console.field("changed", existed)
    console.outcome(
        "Cache je vyčištěná. Runtime, zálohy i Docker obrazy zůstaly zachované."
        if existed
        else "Cache je prázdná. Není co čistit."
    )


def status(installation: Installation, *, as_json: bool = False) -> None:
    recovery = installation.recovery_command()
    result = installation.compose(
        "ps", "--all", "--format", "json", capture_output=True, text=True
    )
    output = result.stdout.strip()
    # compose muze vracet jedno json pole nebo samostatne objekty po radcich
    services = (
        json.loads(output)
        if output.startswith("[")
        else [json.loads(line) for line in output.splitlines() if line.strip()]
    )
    console.result({"services": services, "recovery_command": recovery})
    if as_json:
        return
    console.field("root", str(installation.root), "Instalace")
    origins = json.loads(read_env(installation.config).get("ALLOWED_ORIGINS", "[]"))
    if origins:
        console.field("url", origins[0], "Adresa")
    if recovery:
        console.notice(f"Nedokončená aktualizace. Obnovte zálohu: {recovery}")
    if not services:
        console.notice(
            "Kontejnery nejsou vytvořené. Instalaci spustíte příkazem bod start."
        )
        return
    states = {
        "running": "Běží",
        "exited": "Zastaveno",
        "restarting": "Restartuje se",
        "created": "Vytvořeno",
        "paused": "Pozastaveno",
        "dead": "Selhalo",
    }
    health = {
        "healthy": "V pořádku",
        "unhealthy": "Nezdravá služba",
        "starting": "Probíhá kontrola",
        "": "Bez kontroly",
    }
    console.table(
        ["Služba", "Stav", "Kontrola"],
        [
            [
                item.get("Service", item.get("Name", "")),
                states.get(item.get("State"), item.get("State", "Neznámý stav")),
                health.get(item.get("Health") or "", item.get("Health"))
                if item.get("State") == "running"
                else "Neprobíhá",
            ]
            for item in services
        ],
    )
