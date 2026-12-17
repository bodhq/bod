"""The module contract: metadata, ownership and dependency order, without
agenda code."""

import json
import re
from dataclasses import dataclass
from importlib.metadata import version
from importlib.resources import files
from pathlib import Path
from typing import Any


def read_manifest(path: Path) -> dict[str, Any]:
    value: dict[str, Any] = json.loads(path.read_text())
    if value.get("format") != 1 or not re.fullmatch(
        r"[a-z][a-z0-9_]*", value.get("id", "")
    ):
        raise ValueError(f"Neplatný manifest modulu: {path}")
    if not isinstance(value.get("requires"), list) or not isinstance(
        value.get("tables"), list
    ):
        raise ValueError(f"Modul nemá deklarované závislosti a tabulky: {path}")
    return value


def discover(root: Path) -> dict[str, dict[str, Any]]:
    result = {}
    for path in sorted(root.glob("*/module.json")):
        manifest = read_manifest(path)
        if manifest["id"] != path.parent.name:
            raise ValueError(f"Identita modulu neodpovídá adresáři: {path}")
        result[manifest["id"]] = manifest
    validate(result)
    return result


def validate(catalog: dict[str, dict[str, Any]]) -> None:
    tables: dict[str, str] = {}
    permissions: dict[str, str] = {}
    for identifier, manifest in catalog.items():
        if (
            identifier in {"core", "bod"}
            or manifest.get("id") != identifier
            or manifest.get("format") != 1
            or not re.fullmatch(r"[a-z][a-z0-9_]*", identifier)
        ):
            raise ValueError(f"Neplatná nebo rezervovaná identita modulu: {identifier}")
        for target in manifest.get("api", {}).get("hooks", {}).values():
            if not isinstance(target, str) or not re.fullmatch(
                r"[a-z_][a-z0-9_]*(?:\.[a-z_][a-z0-9_]*)+", target
            ):
                raise ValueError(f"Neplatný validační hook modulu: {identifier}")
        for table in manifest["tables"]:
            if not re.fullmatch(r"[a-z][a-z0-9_]*", table) or table in tables:
                raise ValueError(f"Tabulka {table} nemá jediného vlastníka.")
            tables[table] = identifier
        for permission in manifest.get("permissions", {}):
            if permission in permissions:
                raise ValueError(f"Oprávnění {permission} nemá jediného vlastníka.")
            permissions[permission] = identifier
    resolve(list(catalog), catalog)


def resolve(requested: list[str], catalog: dict[str, dict[str, Any]]) -> list[str]:
    ordered: list[str] = []
    visiting: set[str] = set()

    def add(identifier: str) -> None:
        if identifier in visiting:
            raise ValueError(f"Cyklus závislostí modulů: {identifier}")
        if identifier in ordered:
            return
        if identifier not in catalog:
            raise ValueError(f"Neznámý modul: {identifier}")
        visiting.add(identifier)
        for dependency in catalog[identifier]["requires"]:
            add(dependency)
        visiting.remove(identifier)
        ordered.append(identifier)

    for identifier in requested:
        add(identifier)
    return ordered


def select(value: str, catalog: dict[str, dict[str, Any]]) -> list[str]:
    if value in {"none", "core"}:
        return []
    if value in {"all", "full"}:
        return resolve(list(catalog), catalog)
    requested = [
        identifier.strip() for identifier in value.split(",") if identifier.strip()
    ]
    if not requested:
        raise ValueError("Zvol alespoň jeden modul nebo none pro samotné jádro.")
    return resolve(requested, catalog)


@dataclass(frozen=True)
class Plugin:
    namespace: str
    version: str
    manifest: dict[str, Any]


def load_plugin(namespace: str, distribution: str, source: str) -> Plugin:
    resource = files(namespace).joinpath("module.json")
    if resource.is_file():
        manifest = json.loads(resource.read_text(encoding="utf-8"))
    else:
        manifest = read_manifest(Path(source).resolve().parents[2] / "module.json")
    return Plugin(namespace=namespace, version=version(distribution), manifest=manifest)
