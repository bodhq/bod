"""Installed module boundaries, shared with the distribution builder."""

import json
from importlib import import_module
from pathlib import Path
from typing import Any

packaged = Path(__file__).with_name("module-manifest.json")
source = Path(__file__).resolve().parents[4] / "packages/modules/manifest.json"
manifest: dict[str, Any] = json.loads(
    (packaged if packaged.exists() else source).read_text()
)
definitions: dict[str, Any] = manifest["modules"]
installed: tuple[str, ...] = tuple(manifest.get("selected", definitions))


for module in installed:
    if module not in definitions:
        raise RuntimeError(f"Neznámý instalovaný modul: {module}")
    if not set(definitions[module]["requires"]).issubset(installed):
        raise RuntimeError(f"Chybí závislost modulu: {module}")


def enabled(module: str) -> bool:
    return module in installed


def permission_available(code: str) -> bool:
    prefix = code.partition(".")[0]
    owner = "classbook" if prefix == "attendance" else prefix
    return owner not in definitions or enabled(owner)


def table_available(name: str) -> bool:
    return all(
        enabled(module)
        for module, data in definitions.items()
        if name in data["tables"]
    )


def register_models() -> None:
    for module in installed:
        import_module(f"server.modules.{module}.models")


def routers() -> list[Any]:
    return [
        import_module(f"server.modules.{module}.{name}").router
        for module in installed
        for name in definitions[module]["routers"]
    ]
