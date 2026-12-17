"""Database primitives for module-owned schema rules; no agenda tables belong here."""

import re
from pathlib import Path

from sqlalchemy import Connection, text


def exclusion(
    connection: Connection, table: str, name: str, expression: str, condition: str = ""
) -> None:
    connection.execute(
        text("CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public")
    )
    exists = connection.execute(
        text(
            "SELECT 1 FROM pg_constraint WHERE conname=:name "
            "AND conrelid=to_regclass(:table)"
        ),
        {"name": name, "table": table},
    ).scalar()
    if not exists:
        connection.execute(
            text(
                f"ALTER TABLE {table} ADD CONSTRAINT {name} "
                f"EXCLUDE USING gist ({expression}){condition}"
            )
        )


def history(
    connection: Connection, source: Path, function: str, tables: list[str]
) -> None:
    if not re.fullmatch(r"[a-z_]+", function) or any(
        not re.fullmatch(r"[a-z_]+", table) for table in tables
    ):
        raise ValueError("Invalid database identifier")
    connection.execute(text(source.read_text()))
    for table in tables:
        connection.execute(text(f"DROP TRIGGER IF EXISTS guard_er_history ON {table}"))
        connection.execute(
            text(
                f"CREATE TRIGGER guard_er_history BEFORE INSERT OR UPDATE OR DELETE "
                f"ON {table} FOR EACH ROW EXECUTE FUNCTION {function}()"
            )
        )
