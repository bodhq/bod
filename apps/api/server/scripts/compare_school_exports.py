"""Read-only comparison of two offline bod-school-1 extracts."""

import argparse
import json
import sqlite3
from contextlib import closing
from itertools import zip_longest
from pathlib import Path
from typing import Any

from .export_school import FIELDS

TABLES = set(FIELDS) | {
    "calendar_batch_history",
    "calendar_impact_lessons",
    "attachment_contents",
}


def manifest(db: sqlite3.Connection) -> dict[str, Any]:
    db.execute("PRAGMA trusted_schema = OFF")
    db.execute("BEGIN")
    if db.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
        raise ValueError("Invalid SQLite file")
    ((document,),) = db.execute("SELECT document FROM manifest LIMIT 2")
    data: dict[str, Any] = json.loads(document)
    if not isinstance(data, dict) or data["format"] != "bod-school-1":
        raise ValueError("Unsupported format")
    del data["generated_at"]
    tables = data["tables"]
    if not isinstance(tables, dict) or not tables or not tables.keys() <= TABLES:
        raise ValueError("Unexpected tables")
    actual = {
        row[0]
        for row in db.execute(
            "SELECT name FROM sqlite_schema WHERE type IN ('table', 'view')"
        )
    }
    if actual != tables.keys() | {"manifest"}:
        raise ValueError("Incomplete manifest")
    return data


def rows(db: sqlite3.Connection, name: str, spec: dict[str, Any]) -> sqlite3.Cursor:
    if name not in TABLES:
        raise ValueError("Unexpected table")
    columns = db.execute(
        "SELECT name, pk, cid FROM pragma_table_info(?) ORDER BY cid", (name,)
    ).fetchall()
    keys = sorted((pk, field, index) for field, pk, index in columns if pk)
    if (
        not isinstance(spec, dict)
        or not keys
        or [column[0] for column in columns] != spec["fields"]
        or [field for _, field, _ in keys] != spec["primary_key"]
    ):
        raise ValueError("Schema mismatch")
    # Only allowlisted table names and numeric column positions reach SQL.
    order = ", ".join(str(index + 1) for _, _, index in keys)
    return db.execute(f'SELECT * FROM "{name}" ORDER BY {order}')  # nosec B608


def compare(source: Path, target: Path) -> dict[str, Any]:
    if source.samefile(target):
        raise ValueError("Two independent files required")
    with (
        closing(sqlite3.connect(source.resolve().as_uri() + "?mode=ro", uri=True)) as a,
        closing(sqlite3.connect(target.resolve().as_uri() + "?mode=ro", uri=True)) as b,
    ):
        first, second = manifest(a), manifest(b)
        left, right = first["tables"], second["tables"]
        changed = []
        for name in sorted(left.keys() & right.keys()):
            old, new = rows(a, name, left[name]), rows(b, name, right[name])
            count = 0
            for count, (x, y) in enumerate(zip_longest(old, new), 1):
                if x != y or count > left[name]["rows"]:
                    changed.append(name)
                    break
            else:
                if left[name] != right[name] or count != left[name]["rows"]:
                    changed.append(name)
        return {
            "matches": first == second and not changed,
            "manifest_matches": first == second,
            "compared_tables": len(left.keys() & right.keys()),
            "missing_tables": sorted(left.keys() - right.keys()),
            "added_tables": sorted(right.keys() - left.keys()),
            "changed_tables": changed,
        }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("target", type=Path)
    args = parser.parse_args()
    try:
        report = compare(args.source, args.target)
    except (OSError, sqlite3.Error, ValueError, KeyError, TypeError):
        print(json.dumps({"matches": False, "error": "invalid_input"}))
        return 2
    print(json.dumps(report, sort_keys=True))
    return 0 if report["matches"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
