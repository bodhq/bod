"""Load installed agendas through the core module contract, never through build
profiles."""

import json
import os
from collections.abc import Callable, Iterator
from importlib import import_module
from importlib.metadata import entry_points, version
from pathlib import Path
from typing import Any
from uuid import UUID

from bod_module_kit import Plugin, select, validate

core_version = version("bod-core")
runtime_file = os.environ.get("BOD_MODULES_FILE")
selected: dict[str, Any] | None = None
if runtime_file:
    descriptor = json.loads(Path(runtime_file).read_text())
    if descriptor.get("core_version") != core_version:
        raise RuntimeError("Instalační lock neodpovídá verzi core.")
    selected = descriptor["modules"]
    if not isinstance(selected, dict):
        raise RuntimeError("Instalační lock neobsahuje seznam modulů.")

# pred importem kodu zkontrolujeme vyber a verze v cele instalaci
entries = {}
for entry in entry_points(group="bod.modules"):
    if selected is not None and entry.name not in selected:
        continue
    if entry.name in entries:
        raise RuntimeError(f"Duplicitní plugin: {entry.name}")
    entries[entry.name] = entry
if selected is not None:
    for identifier, record in selected.items():
        package = entries[identifier].dist if identifier in entries else None
        if package is None or package.version != record["version"]:
            raise RuntimeError(f"Instalovaný balíček neodpovídá locku: {identifier}")

plugins: dict[str, Plugin] = {}
for entry in entries.values():
    plugin = entry.load()()
    if not isinstance(plugin, Plugin) or plugin.manifest.get("id") != entry.name:
        raise RuntimeError(f"Neplatný nebo duplicitní plugin: {entry.name}")
    plugins[entry.name] = plugin
catalog = {identifier: plugin.manifest for identifier, plugin in plugins.items()}
validate(catalog)
if selected is not None:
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

    return name in SQLModel.metadata.tables or (
        name == "people" and "persons" in SQLModel.metadata.tables
    )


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


def _callbacks(event: str) -> Iterator[Callable[..., Any]]:
    for identifier, manifest in definitions.items():
        target = manifest.get("api", {}).get("hooks", {}).get(event)
        if target:
            module, _, function = target.rpartition(".")
            yield getattr(import_module(f"{namespace(identifier)}.{module}"), function)


def run_hooks(event: str, *args: Any) -> None:
    for callback in _callbacks(event):
        callback(*args)


def hook_results(event: str, *args: Any) -> list[Any]:
    return [callback(*args) for callback in _callbacks(event)]


def run_pair_hooks(event: str, context: Any, pairs: list[tuple[UUID, Any]]) -> None:
    """Prefer one call per module while supporting existing single-account hooks."""
    if not pairs:
        return
    for identifier, manifest in definitions.items():
        hooks = manifest.get("api", {}).get("hooks", {})
        batch = hooks.get(event + "_batch")
        target = batch or hooks.get(event)
        if not target:
            continue
        module, _, function = target.rpartition(".")
        callback = getattr(import_module(f"{namespace(identifier)}.{module}"), function)
        if batch:
            callback(context, pairs)
        else:
            for key, value in pairs:
                callback(context, key, value)


def batch_hook_results(
    event: str, repo: Any, identities: set[UUID]
) -> dict[UUID, list[Any]]:
    """Keep single-person hooks working for modules without a batch hook."""
    results: dict[UUID, list[Any]] = {key: [] for key in identities}
    if not results:
        return results
    for identifier, manifest in definitions.items():
        hooks = manifest.get("api", {}).get("hooks", {})
        batch = hooks.get(event + "_batch")
        target = batch or hooks.get(event)
        if not target:
            continue
        module, _, function = target.rpartition(".")
        callback = getattr(import_module(f"{namespace(identifier)}.{module}"), function)
        values = (
            callback(repo, identities)
            if batch
            else {key: callback(repo, key) for key in identities}
        )
        for key in identities:
            results[key].append(values[key])
    return results
