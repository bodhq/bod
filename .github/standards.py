"""Kontrola zdrojů bez instalace závislostí. Spouští se i mimo GitHub."""

import hashlib
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RULES = json.loads((ROOT / ".github/standards.json").read_text(encoding="utf-8"))
SOURCE = {".ts", ".tsx", ".mjs", ".css", ".astro", ".py", ".yml", ".yaml", ".tmpl"}


def sources():
    names = subprocess.check_output(
        ["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"],
        cwd=ROOT,
    )
    for name in names.decode().split("\0"):
        path = ROOT / name
        if name and path.is_file() and not path.is_symlink():
            yield name, path


def check_name(name, path):
    if path.suffix == ".py" and not re.fullmatch(r"[a-z0-9_]+[.]py", path.name):
        yield f"{name} používej snake_case pro soubory Pythonu"
    component = re.search(r"/(?:views|components)/", name) and name.endswith(
        (".tsx", ".astro", ".tsx.tmpl")
    )
    if component and not re.fullmatch(
        r"[A-Z][A-Za-z0-9]*(?:[.](?:test|spec|stories))?[.](?:tsx|astro)(?:[.]tmpl)?",
        path.name,
    ):
        yield f"{name} používej PascalCase pro komponenty a pohledy"


def check():
    for name in RULES["required"]:
        if not (ROOT / name).is_file():
            yield f"{name} chybí povinný soubor"
    for name, digest in RULES["assets"].items():
        path = ROOT / name
        if (
            not path.is_file()
            or hashlib.sha256(path.read_bytes()).hexdigest() != digest
        ):
            yield f"{name} neodpovídá schválené podobě, ověř zdroj a synchronizaci"
    for name, path in sources():
        if ".local-notes" in Path(name).parts or path.name in RULES["excluded_names"]:
            yield f"{name} nepatří do repozitáře"
        if path.suffix not in SOURCE or not name.startswith(tuple(RULES["roots"])):
            continue
        yield from check_name(name, path)
        try:
            text = path.read_bytes().decode("utf-8")
        except UnicodeDecodeError:
            yield f"{name} očekává se UTF-8"
            continue
        if text and (
            not text.endswith("\n") or "\r" in text or text.startswith("\ufeff")
        ):
            yield f"{name} použij UTF-8 bez BOM, LF a konec řádku na konci souboru"
        match = re.search(r"^[ ]*\t|[ \t]+$", text, re.MULTILINE)
        if match:
            line = text.count("\n", 0, match.start()) + 1
            yield f"{name}:{line} oprav tabulátor v odsazení nebo mezery na konci řádku"
        for rule in RULES["boundaries"]:
            if re.search(rule["files"], name):
                match = re.search(rule["forbid"], text, re.MULTILINE)
                if match:
                    line = text.count("\n", 0, match.start()) + 1
                    yield f"{name}:{line} {rule['message']}"


if __name__ == "__main__":
    errors = list(check())
    if errors:
        raise SystemExit("\n".join(errors))
    print("Struktura, formát a podklady jsou v pořádku.")
