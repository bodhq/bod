"""Kontrola revizí uvnitř API zkoušené instalace."""

import json
import sys
from importlib import import_module

from bod_core.database import engine
from bod_core.migrations import CORE_UPGRADES
from bod_core.modules import installed, namespace
from sqlalchemy import inspect, text
from sqlmodel import SQLModel


def main() -> None:
    if sorted(installed) != sorted(sys.argv[1:]):
        raise SystemExit(f"Neočekávané aktivní agendy {installed}")
    expected = {"core": 1 + len(CORE_UPGRADES)}
    for name in installed:
        expected[name] = 1 + len(
            import_module(f"{namespace(name)}.migrations").UPGRADES
        )
    with engine.connect() as connection:
        connection.execute(text("SET TRANSACTION READ ONLY"))
        revisions: dict[str, int] = dict(
            connection.execute(text("SELECT module, revision FROM bod_modules"))
            .tuples()
            .all()
        )
        tables = set(inspect(connection).get_table_names())
    missing = set(SQLModel.metadata.tables) - tables
    if "rooms" in revisions:
        missing.update(
            {"rooms", "room_transfer_times", "room_fixed_equipment"} - tables
        )
    if missing or any(revisions.get(key) != value for key, value in expected.items()):
        raise SystemExit(
            f"Chybějící tabulky {missing}, revize {revisions}, očekáváno {expected}"
        )
    print(json.dumps(revisions, sort_keys=True))


if __name__ == "__main__":
    main()
