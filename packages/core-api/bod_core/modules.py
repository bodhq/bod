"""Load installed agendas through the core module contract, never through build
profiles."""

import json
import os
from importlib import import_module
from importlib.metadata import entry_points, version
from pathlib import Path
from typing import Any

from bod_module_kit import Plugin, select, validate

plugins: dict[str, Plugin] = {}
for entry in entry_points(group="bod.modules"):
    plugin = entry.load()()
    if (
        not isinstance(plugin, Plugin)
        or plugin.manifest.get("id") != entry.name
        or entry.name in plugins
    ):
        raise RuntimeError(f"Neplatný nebo duplicitní plugin: {entry.name}")
    plugins[entry.name] = plugin
catalog = {identifier: plugin.manifest for identifier, plugin in plugins.items()}
validate(catalog)
core_version = version("bod-core")
runtime_file = os.environ.get("BOD_MODULES_FILE")
if runtime_file:
    descriptor = json.loads(Path(runtime_file).read_text())
    if descriptor.get("core_version") != core_version:
        raise RuntimeError("Instalační lock neodpovídá verzi core.")
    selected = descriptor["modules"]
    for identifier, record in selected.items():
        if (
            identifier not in plugins
            or record["version"] != plugins[identifier].version
        ):
            raise RuntimeError(f"Instalovaný balíček neodpovídá locku: {identifier}")
    requested = list(selected)
else:
    value = os.environ.get("BOD_MODULES", "all")
    requested = select(value, catalog)
installed: tuple[str, ...] = tuple(select(",".join(requested) or "none", catalog))
if set(installed) != set(requested):
    raise RuntimeError("Instalační lock vynechává závislost.")
definitions = {identifier: catalog[identifier] for identifier in installed}


def namespace(identifier: str) -> str:
    return plugins[identifier].namespace


def enabled(module: str) -> bool:
    return module in installed


def permission_available(code: str) -> bool:
    from bod_core.access.catalog import PERMISSIONS

    return code in PERMISSIONS


def table_available(name: str) -> bool:
    from sqlmodel import SQLModel

    return name in SQLModel.metadata.tables


def register_models() -> None:
    from sqlmodel import SQLModel

    owned: dict[str, str] = {}
    core_tables = set(SQLModel.metadata.tables)
    for identifier in installed:
        for table in definitions[identifier]["tables"]:
            if table in core_tables:
                raise RuntimeError(f"Modul {identifier} přebírá tabulku core: {table}")
            owned[table] = identifier
    for identifier in installed:
        import_module(f"{namespace(identifier)}.models")
    unowned = set(SQLModel.metadata.tables) - core_tables - owned.keys()
    if unowned:
        raise RuntimeError(
            "Modely bez deklarovaného vlastníka: " + ", ".join(sorted(unowned))
        )


def routers() -> list[Any]:
    return [
        import_module(f"{namespace(identifier)}.{name}").router
        for identifier in installed
        for name in definitions[identifier]["routers"]
    ]


def role_scopes() -> list[Any]:
    return [
        import_module(f"{namespace(identifier)}.{manifest['api']['role_scope']}")
        for identifier, manifest in definitions.items()
        if manifest.get("api", {}).get("role_scope")
    ]


def run_hooks(event: str, *args: Any) -> None:
    """Run installed agenda invariants inside the caller's transaction."""
    for identifier, manifest in definitions.items():
        target = manifest.get("api", {}).get("hooks", {}).get(event)
        if target:
            module, _, function = target.rpartition(".")
            callback = getattr(
                import_module(f"{namespace(identifier)}.{module}"), function
            )
            callback(*args)


def hook_results(event: str, *args: Any) -> list[Any]:
    results = []
    for identifier, manifest in definitions.items():
        target = manifest.get("api", {}).get("hooks", {}).get(event)
        if target:
            module, _, function = target.rpartition(".")
            results.append(
                getattr(import_module(f"{namespace(identifier)}.{module}"), function)(
                    *args
                )
            )
    return results
