#!/usr/bin/env python3
"""Assemble real module sources before building a distribution image."""

import argparse
import json
import shutil
from pathlib import Path

MANIFEST = Path(__file__).resolve().parents[1] / "packages/modules/manifest.json"


def resolve(requested, definitions):
    selected = set()
    visiting = set()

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
    return [module for module in definitions if module in selected]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--modules", default="all")
    parser.add_argument("--kind", choices=("api", "web"), required=True)
    parser.add_argument("--root", type=Path, required=True)
    args = parser.parse_args()
    manifest = json.loads(MANIFEST.read_text())
    definitions = manifest["modules"]
    selected = resolve(
        list(definitions)
        if args.modules == "all"
        else []
        if args.modules == "none"
        else args.modules.split(","),
        definitions,
    )
    root = args.root.resolve()
    for module in definitions:
        if module not in selected:
            path = (
                root
                / ("server/modules" if args.kind == "api" else "src/modules")
                / module
            )
            if path.exists():
                shutil.rmtree(path)
    features = root / ("server/modules" if args.kind == "api" else "src/modules")
    for path in features.iterdir():
        if path.is_dir() and path.name not in definitions:
            if any(child.is_file() for child in path.rglob("*")):
                raise ValueError(f"Neregistrovaný modul ve zdrojích: {path.name}")
            shutil.rmtree(path)
    if args.kind == "api":
        manifest["selected"] = selected
        (root / "server/core/module-manifest.json").write_text(json.dumps(manifest))
    else:
        content = 'import type { ModuleDefinition } from "@/core/modules/contracts";\n'
        order = [
            m for m in ("timetable", "classbook", "school", "rooms") if m in selected
        ]
        for module in order:
            content += f'import {{ definition as {module} }} from "@/modules/{module}/module";\n'
        content += f"export const installedModules: ModuleDefinition[] = [{', '.join(order)}];\n"
        (root / "src/application/installed-modules.ts").write_text(content)
        (root / "modules.json").write_text(json.dumps({"modules": selected}))
        for module in definitions:
            if module not in selected:
                path = root / "src/app/(protected)/app" / module
                if path.exists():
                    shutil.rmtree(path)
        if set(selected) != set(definitions):
            shutil.rmtree(root / "src/application/overview")
            (root / "src/app/(protected)/app/page.tsx").write_text(
                'export { default } from "@/application/ModuleOverview";\n'
            )
    print("Assembly:", ",".join(selected) or "core")


if __name__ == "__main__":
    main()
