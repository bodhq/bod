"""prehled dostupnych a nainstalovanych agend pro konzoli i JSON."""

from . import console
from .deployment import Deployment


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
