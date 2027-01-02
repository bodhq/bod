"""Read-only PostgreSQL checks for the installed module versions and schemas."""

import json
from typing import Any

from bod_core.database import engine
from bod_core.migrations import module_upgrades
from bod_core.modules import core_version, definitions, installed, plugins
from sqlalchemy import inspect, select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlmodel import Session, SQLModel


def module_status(db: Session) -> dict[str, Any]:
    db.execute(text("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY"))
    db.execute(text("SET LOCAL lock_timeout = '2s'"))
    tables = SQLModel.metadata.tables
    available = set(inspect(db.connection()).get_table_names())
    revisions = (
        dict(
            db.execute(text("SELECT module, revision FROM bod_modules")).tuples().all()
        )
        if "bod_modules" in available
        else {}
    )
    owned = {name: set(definitions[name]["tables"]) for name in installed}
    core = set(tables).difference(*owned.values())
    result: dict[str, dict[str, Any]] = {}
    for name in ("core", *installed):
        expected = 1 + len(module_upgrades(name))
        required = core if name == "core" else owned[name]
        reasons: list[str] = []
        if revisions.get(name) != expected:
            reasons.append("revision_mismatch")
        if required - available:
            reasons.append("missing_tables")
        elif required - tables.keys():
            reasons.append("missing_models")
        else:
            try:
                # A failed SELECT must not abort the checks of other modules.
                with db.begin_nested():
                    for table in sorted(required):
                        db.execute(select(tables[table]).limit(0))
            except SQLAlchemyError:
                reasons.append("schema_unreadable")
        result[name] = dict(
            version=core_version if name == "core" else plugins[name].version,
            revision=revisions.get(name),
            expected_revision=expected,
            reasons=reasons,
            available=not reasons,
        )
    for name in installed:
        dependencies = ["core", *definitions[name]["requires"]]
        blocked = [dep for dep in dependencies if not result[dep]["available"]]
        if blocked:
            result[name]["available"] = False
            result[name]["reasons"].append("dependency_unavailable")
            result[name]["blocked_by"] = blocked
    return {"ok": all(row["available"] for row in result.values()), "modules": result}


def main() -> int:
    try:
        with Session(engine) as db:
            report = module_status(db)
    except SQLAlchemyError:
        print(json.dumps({"ok": False, "error": "database_unavailable"}))
        return 2
    print(json.dumps(report, sort_keys=True))
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
