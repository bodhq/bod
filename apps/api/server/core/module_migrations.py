"""Transactional schema ownership for fresh modular installations.

Existing complete installations retain their original migration chain. A module
may be added, but omitting an installed module never silently discards its data.
"""

import re
from collections.abc import Callable
from importlib import import_module
from importlib.util import find_spec
from pathlib import Path

from sqlalchemy import Connection, Engine, inspect, text
from sqlmodel import Session, SQLModel

from server.core.access.repository import AccessRepository
from server.core.access.services import AccessService
from server.core.modules import definitions, installed

EXCLUSIONS = {
    "class_enrollments": (
        "ex_student_enrollment",
        "student_id WITH =, daterange(valid_from, valid_to, '[)') WITH &&",
    ),
    "teaching_group_memberships": (
        "ex_group_membership",
        "group_id WITH =, student_id WITH =, "
        "daterange(valid_from, valid_to, '[)') WITH &&",
    ),
    "school_years": ("ex_school_year", "daterange(starts_on, ends_on, '[)') WITH &&"),
    "time_slots": (
        "ex_time_slots",
        "time_grid_id WITH =, numrange(extract(epoch FROM start_time), "
        "extract(epoch FROM end_time), '[)') WITH &&",
    ),
    "timetable_versions": (
        "ex_published_versions",
        "daterange(valid_from, valid_to, '[)') WITH &&",
    ),
}


def record_modules(connection: Connection) -> None:
    connection.execute(
        text(
            "CREATE TABLE IF NOT EXISTS bod_modules (module varchar(64) PRIMARY KEY, "
            "revision integer NOT NULL, "
            "installed_at timestamptz NOT NULL DEFAULT now())"
        )
    )
    for module in ("core", *installed):
        connection.execute(
            text(
                "INSERT INTO bod_modules (module, revision) VALUES (:module, 1) "
                "ON CONFLICT DO NOTHING"
            ),
            {"module": module},
        )


def migrate(engine: Engine) -> None:
    with engine.begin() as connection:
        connection.execute(text("SELECT pg_advisory_xact_lock(7463812041)"))
        tables = set(inspect(connection).get_table_names())
        legacy = "schema_migrations" in tables
        if "bod_modules" in tables:
            previous = set(
                connection.execute(text("SELECT module FROM bod_modules")).scalars()
            )
            if previous - {"core", *installed}:
                raise RuntimeError(
                    "Nová sestava vynechává instalovaný modul. Data se neodstraňují."
                )
    if legacy or (set(installed) == set(definitions) and "bod_modules" not in tables):
        if set(installed) != set(definitions):
            raise RuntimeError(
                "Stávající úplná instalace vyžaduje všechny moduly. "
                "Data se neodstraňují."
            )
        from server.core.migrations import migrate as migrate_legacy

        migrate_legacy(engine)
        with engine.begin() as connection:
            connection.execute(text("SELECT pg_advisory_xact_lock(7463812041)"))
            record_modules(connection)
            upgrade_modules(connection)
        return

    with engine.begin() as connection:
        connection.execute(text("SELECT pg_advisory_xact_lock(7463812041)"))
        tables = set(inspect(connection).get_table_names())
        previous = (
            set(connection.execute(text("SELECT module FROM bod_modules")).scalars())
            if "bod_modules" in tables
            else set()
        )
        desired = {"core", *installed}
        if previous - desired:
            raise RuntimeError(
                "Instalovaný modul nelze odebrat změnou sestavy. "
                "Nejdřív proveď export a řízenou migraci dat."
            )
        new = desired - previous
        if not new:
            upgrade_modules(connection)
            return
        SQLModel.metadata.create_all(connection)
        if "core" in new:
            from server.core.migrations import _migrate_access

            _migrate_access(connection)
            for table, columns in {
                "users": (
                    "ALTER COLUMN id SET DEFAULT gen_random_uuid(), "
                    "ALTER COLUMN is_active SET DEFAULT true, "
                    "ALTER COLUMN must_change_password SET DEFAULT true, "
                    "ALTER COLUMN created_at SET DEFAULT now(), "
                    "ALTER COLUMN updated_at SET DEFAULT now()"
                ),
                "auth_sessions": (
                    "ALTER COLUMN id SET DEFAULT gen_random_uuid(), "
                    "ALTER COLUMN created_at SET DEFAULT now(), "
                    "ALTER COLUMN last_seen_at SET DEFAULT now()"
                ),
                "audit_events": (
                    "ALTER COLUMN id SET DEFAULT gen_random_uuid(), "
                    "ALTER COLUMN created_at SET DEFAULT now()"
                ),
            }.items():
                connection.execute(text(f"ALTER TABLE {table} {columns}"))
            connection.execute(
                text(
                    "ALTER TABLE auth_sessions "
                    "ADD CONSTRAINT auth_sessions_expiry_valid "
                    "CHECK (expires_at > created_at)"
                )
            )
        if installed:
            connection.execute(
                text("CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public")
            )
            for table, (name, expression) in EXCLUSIONS.items():
                if table not in SQLModel.metadata.tables:
                    continue
                if any(
                    c["name"] == name
                    for c in inspect(connection).get_check_constraints(table)
                ):
                    continue
                exists = connection.execute(
                    text(
                        "SELECT 1 FROM pg_constraint WHERE conname = :name "
                        "AND conrelid = to_regclass(:table)"
                    ),
                    {"name": name, "table": table},
                ).scalar()
                if not exists:
                    condition = (
                        " WHERE (status IN ('published', 'archived'))"
                        if table == "timetable_versions"
                        else ""
                    )
                    connection.execute(
                        text(
                            f"ALTER TABLE {table} ADD CONSTRAINT {name} "
                            f"EXCLUDE USING gist ({expression}){condition}"
                        )
                    )
            history = Path(__file__).parent / "domain/history.sql"
            function, remainder = history.read_text().split("DO $$", 1)
            function = function.replace(
                "PERFORM pg_advisory_xact_lock(7463812041);",
                "PERFORM pg_advisory_xact_lock_shared(7463812041);\n"
                "    PERFORM pg_advisory_xact_lock(7463812042);",
            )
            connection.execute(text(function))
            # Only the owning module's tables exist. Keep the historical SQL intact.
            for table in re.findall(r"'([a-z_]+)'", remainder.split("] LOOP", 1)[0]):
                if table in SQLModel.metadata.tables:
                    exists = connection.execute(
                        text(
                            "SELECT 1 FROM pg_trigger WHERE tgname='guard_er_history' "
                            "AND tgrelid=to_regclass(:table)"
                        ),
                        {"table": table},
                    ).scalar()
                    if not exists:
                        connection.execute(
                            text(
                                "CREATE TRIGGER guard_er_history "
                                f"BEFORE INSERT OR UPDATE OR DELETE ON {table} "
                                "FOR EACH ROW EXECUTE FUNCTION bod_guard_er_history()"
                            )
                        )
        with Session(bind=connection) as session:
            AccessService(AccessRepository(session)).seed_catalog()
            session.commit()
        record_modules(connection)
        upgrade_modules(connection)


# Append-only upgrades after revision 1. Module-owned migrations.py files expose
# the same UPGRADES tuple; SQLModel.create_all never alters existing tables.
CORE_UPGRADES: tuple[Callable[[Connection], None], ...] = ()


def upgrade_modules(connection: Connection) -> None:
    for module in ("core", *installed):
        upgrades = CORE_UPGRADES
        if module != "core":
            path = f"server.modules.{module}.migrations"
            if find_spec(path) is not None:
                upgrades = import_module(path).UPGRADES
        revision = connection.execute(
            text("SELECT revision FROM bod_modules WHERE module = :module"),
            {"module": module},
        ).scalar_one()
        if revision > 1 + len(upgrades):
            raise RuntimeError(f"Databáze modulu {module} je novější než aplikace.")
        for number, upgrade in enumerate(upgrades, start=2):
            if number <= revision:
                continue
            upgrade(connection)
            connection.execute(
                text(
                    "UPDATE bod_modules SET revision = :revision WHERE module = :module"
                ),
                {"module": module, "revision": number},
            )
