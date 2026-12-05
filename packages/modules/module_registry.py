"""Shared module selection for distribution builds and the standalone manager."""

import json
from pathlib import Path


def module_manifest():
    directory = Path(__file__).resolve().parent
    source = directory / "manifest.json"
    return json.loads(
        (source if source.exists() else directory / "module-manifest.json").read_text()
    )


def module_selection(value):
    manifest = module_manifest()
    definitions = manifest["modules"]
    requested = (
        list(definitions)
        if value in {"all", "full"}
        else []
        if value in {"none", "core"}
        else [name.strip() for name in value.split(",") if name.strip()]
    )
    if not requested and value not in {"none", "core"}:
        raise ValueError("Zvol alespoň jeden modul, nebo none pro samotné jádro.")
    selected, visiting = set(), set()

    def add(module):
        if module not in definitions:
            raise ValueError(f"Neznámý modul: {module}")
        if module in visiting:
            raise ValueError(f"Cyklus závislostí modulů: {module}")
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
