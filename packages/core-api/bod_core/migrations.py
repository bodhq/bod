"""Transactional schema ownership for fresh modular installations.

Historical schemas are converted once into the shared baseline. A module
may be added, but omitting an installed module never silently discards its data.
"""

from collections.abc import Callable
from importlib import import_module
from importlib.util import find_spec

from sqlalchemy import Connection, Engine, inspect, text
from sqlmodel import Session, SQLModel

from bod_core.access.repository import AccessRepository
from bod_core.access.services import AccessService
from bod_core.modules import installed, namespace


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


def migrate(
    engine: Engine, *, legacy_upgrade: Callable[[Connection], None] | None = None
) -> None:
    """One migration path for every assembly; legacy conversion runs only once."""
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
                "Nová sestava vynechává instalovaný modul. Data se neodstraňují."
            )
        # A registered baseline has already completed all historical conversions.
        if not previous and ("users" in tables or "schema_migrations" in tables):
            if legacy_upgrade is None:
                raise RuntimeError(
                    "Historické schéma vyžaduje převod dodaný hostitelskou aplikací."
                )
            legacy_upgrade(connection)
            record_modules(connection)
            previous = desired
        new = desired - previous
        if not new:
            upgrade_modules(connection)
            return
        SQLModel.metadata.create_all(connection)
        if "core" in new:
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
        for module in installed:
            if module in new:
                path = f"{namespace(module)}.schema"
                if find_spec(path) is not None:
                    import_module(path).initialize(connection)
        with Session(bind=connection) as session:
            AccessService(AccessRepository(session)).seed_catalog()
            session.commit()
        record_modules(connection)
        upgrade_modules(connection)


# Append-only upgrades after revision 1. Module-owned migrations.py files expose
# the same UPGRADES tuple; SQLModel.create_all never alters existing tables.
def add_user_locale(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS locale varchar(2) "
            "NOT NULL DEFAULT 'cs' CHECK (locale IN ('cs', 'en'))"
        )
    )


CORE_UPGRADES: tuple[Callable[[Connection], None], ...] = (add_user_locale,)



def upgrade_modules(connection: Connection) -> None:
    for module in ("core", *installed):
        upgrades = CORE_UPGRADES if module == "core" else ()
        if module != "core":
            path = f"{namespace(module)}.migrations"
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
