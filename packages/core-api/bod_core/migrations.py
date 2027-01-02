"""Transactional schema ownership for fresh modular installations.

Historical schemas are converted once into the shared baseline. Disabled modules
retain their tables and revision history so they can be enabled again safely.
"""

from collections.abc import Callable
from importlib import import_module
from importlib.util import find_spec

from sqlalchemy import Connection, Engine, inspect, text
from sqlmodel import Session, SQLModel

from bod_core.access.repository import AccessRepository
from bod_core.access.service import AccessService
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


def sync_access_catalog(connection: Connection) -> None:
    with Session(bind=connection) as session:
        AccessService(AccessRepository(session)).seed_catalog()
        session.commit()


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
        # bod_modules eviduje vytvorena schemata vcetne neaktivnich agend
        # pri opetovnem pridani zachovame tabulky i dokoncene migrace
        # A registered baseline has already completed all historical conversions.
        if not previous and ("users" in tables or "schema_migrations" in tables):
            if legacy_upgrade is None:
                raise RuntimeError(
                    "Historické schéma vyžaduje převod dodaný hostitelskou aplikací."
                )
            if "users" in tables:
                from .people.migrations import prepare_legacy_people

                prepare_legacy_people(connection)
            legacy_upgrade(connection)
            record_modules(connection)
            previous = desired
        new = desired - previous
        if not new:
            upgrade_modules(connection)
            # nova opravneni mohou pribyt i pri aktualizaci existujici agendy
            sync_access_catalog(connection)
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
        sync_access_catalog(connection)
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


def operational_contracts(connection: Connection) -> None:
    for name in (
        "core_commands",
        "core_operation_plans",
        "notification_events",
        "notifications",
        "notification_preferences",
        "media_files",
        "media_links",
        "school_configuration",
        "data_policies",
    ):
        SQLModel.metadata.tables[name].create(connection, checkfirst=True)


def backfill_generated_avatars(connection: Connection) -> None:
    from uuid import UUID

    from bod_core.users.generated_avatar import generated_url

    for identity in connection.execute(
        text("SELECT id FROM users WHERE avatar_url IS NULL")
    ).scalars():
        connection.execute(
            text(
                "UPDATE users SET avatar_url=:url WHERE id=:id AND avatar_url IS NULL"
            ),
            {"url": generated_url(UUID(str(identity)), 1), "id": identity},
        )


def identity_lifecycle(connection: Connection) -> None:
    connection.execute(
        text("ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at timestamptz")
    )
    for name in (
        "identity_tokens",
        "identity_rate_buckets",
        "mfa_credentials",
        "identity_deliveries",
    ):
        SQLModel.metadata.tables[name].create(connection, checkfirst=True)


def finalize_api_contracts(connection: Connection) -> None:
    operational_contracts(connection)
    identity_lifecycle(connection)


def stored_generated_avatars(connection: Connection) -> None:
    from uuid import UUID

    from bod_core.users.generated_avatar import generated_url, materialize_avatar

    connection.execute(
        text(
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_kind varchar(16) "
            "NOT NULL DEFAULT 'generated', "
            "ADD COLUMN IF NOT EXISTS avatar_style_version integer DEFAULT 1"
        )
    )
    for row in connection.execute(text("SELECT id, avatar_url FROM users")).mappings():
        identity = UUID(str(row["id"]))
        generated = row["avatar_url"] is None or row["avatar_url"] == generated_url(
            identity, 1
        )
        if generated:
            url = materialize_avatar(identity, 1)
            connection.execute(
                text(
                    "UPDATE users SET avatar_url=:url, avatar_kind='generated', "
                    "avatar_style_version=1 WHERE id=:id"
                ),
                {"url": url, "id": identity},
            )
        else:
            connection.execute(
                text(
                    "UPDATE users SET avatar_kind='uploaded', "
                    "avatar_style_version=NULL WHERE id=:id"
                ),
                {"id": identity},
            )
    if not any(
        c["name"] == "ck_users_avatar_source"
        for c in inspect(connection).get_check_constraints("users")
    ):
        connection.execute(
            text(
                "ALTER TABLE users ADD CONSTRAINT ck_users_avatar_source CHECK ("
                "(avatar_kind = 'generated' AND avatar_style_version IS NOT NULL "
                "AND avatar_style_version > 0) OR "
                "(avatar_kind = 'uploaded' AND avatar_style_version IS NULL))"
            )
        )


def monogram_avatars(connection: Connection, version: int = 4) -> None:
    from uuid import UUID

    from bod_core.users.generated_avatar import avatar_name, materialize_avatar

    # pevna verze zachovava reprodukovatelnost migrace pri budoucich zmenach
    for row in connection.execute(
        text(
            "SELECT id, first_name, last_name, display_name, username FROM users "
            "WHERE avatar_kind='generated'"
        )
    ).mappings():
        identity = UUID(str(row["id"]))
        name = avatar_name(
            row["first_name"], row["last_name"], row["display_name"], row["username"]
        )
        url = materialize_avatar(identity, version, name=name)
        connection.execute(
            text(
                "UPDATE users SET avatar_url=:url, avatar_style_version=:version "
                "WHERE id=:id"
            ),
            {"url": url, "version": version, "id": identity},
        )


def uniform_monogram_avatars(connection: Connection) -> None:
    monogram_avatars(connection, 5)


def notification_push_devices(connection: Connection) -> None:
    SQLModel.metadata.tables["notification_push_devices"].create(
        connection, checkfirst=True
    )


def notification_push_delivery(connection: Connection) -> None:
    SQLModel.metadata.tables["notification_push_deliveries"].create(
        connection, checkfirst=True
    )


from .people.migrations import person_identity  # noqa: E402


def login_methods(connection: Connection) -> None:
    for name in ("auth_passkeys", "auth_school_logins"):
        SQLModel.metadata.tables[name].create(connection, checkfirst=True)


def login_security(connection: Connection) -> None:
    connection.execute(
        text(
            "ALTER TABLE auth_sessions ADD COLUMN IF NOT EXISTS "
            "login_method varchar(16) NOT NULL DEFAULT 'password'"
        )
    )
    for name in ("auth_login_policies", "auth_login_history"):
        SQLModel.metadata.tables[name].create(connection, checkfirst=True)


CORE_UPGRADES: tuple[Callable[[Connection], None], ...] = (
    add_user_locale,
    operational_contracts,
    backfill_generated_avatars,
    identity_lifecycle,
    finalize_api_contracts,
    stored_generated_avatars,
    monogram_avatars,
    uniform_monogram_avatars,
    notification_push_devices,
    person_identity,
    notification_push_delivery,
    login_methods,
    login_security,
)


def module_upgrades(module: str) -> tuple[Callable[[Connection], None], ...]:
    if module == "core":
        return CORE_UPGRADES
    path = f"{namespace(module)}.migrations"
    return tuple(import_module(path).UPGRADES) if find_spec(path) is not None else ()


def upgrade_modules(connection: Connection) -> None:
    for module in ("core", *installed):
        upgrades = module_upgrades(module)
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
