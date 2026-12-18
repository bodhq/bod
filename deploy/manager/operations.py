"""provozni prikazy jedne skoly bez plosneho cisteni hostitelskeho dockeru."""

import json
import shutil
from pathlib import Path

from . import console
from .installation import TEMPLATES, read_env
from .release import Release

SERVICES = ("api", "caddy", "db", "redis")


def confirm(message, *, yes=False):
    console.notice(message)
    if yes:
        return
    if not console.interactive():
        raise ValueError("Bez interaktivního terminálu potvrď operaci pomocí --yes.")
    if input("Pokračovat? [ano/ne]: ").strip().lower() != "ano":
        raise ValueError("Operace nebyla potvrzena.")


def installed_state(installation):
    runtime = Path(read_env(installation.images)["BOD_RUNTIME"])
    return json.loads((runtime / "modules.json").read_text())


def require_recovered(installation):
    if recovery := installation.recovery_command():
        raise ValueError(f"Nedokončená aktualizace. Obnov zálohu: {recovery}")


def lifecycle(installation, command, services):
    if command != "stop":
        require_recovered(installation)
    if command in {"stop", "restart"}:
        installation.compose("stop", *services)
    if command != "stop":
        # prikaz up obnovi kontejnery po odinstalaci a pocka na jejich zavislosti
        installation.compose(
            "up",
            "-d",
            "--wait",
            "--wait-timeout",
            "180",
            "--pull",
            "never",
            *services,
        )
    console.field("services", list(services or SERVICES), "Služby")
    console.outcome(
        {
            "start": "Služby jsou spuštěné.",
            "stop": "Služby jsou zastavené.",
            "restart": "Služby jsou restartované.",
        }[command]
    )


def remove_modules(installation, args):
    require_recovered(installation)
    release = Release(installation.root / "release.json")
    previous = installed_state(installation)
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


def uninstall(installation, args):
    require_recovered(installation)
    message = (
        "Odstraní se kontejnery a sítě této instalace. Data a konfigurace zůstanou; "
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
            "Kontejnery odstraněné. Data zůstala zachovaná; návrat: bod start."
        )


def clean_cache(installation, *, dry_run=False):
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


def status(installation, *, as_json=False):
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
