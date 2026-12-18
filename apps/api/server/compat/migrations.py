"""Frozen historical conversions; new schema changes belong to owned upgrades."""

from bod_core.access.repository import AccessRepository
from bod_core.access.service import AccessService
from sqlalchemy import Connection, Engine, inspect, text
from sqlmodel import Session, SQLModel

from server.compat.domain.migration import migrate_er, migrate_rooms_permission
from server.compat.domain.planning_migration import migrate_planning
from server.compat.domain.school_layout_migration import migrate_school_layout
from server.compat.domain.workflow_migration import (
    migrate_annual_intervals,
    migrate_domain_locks,
    migrate_role_scopes,
)

VERSION = "20261022_01_access"


def migrate(engine: Engine) -> None:
    """Historical fixture entry point; application startup uses core.migrations."""
    with engine.begin() as connection:
        if "users" in inspect(connection).get_table_names():
            from bod_core.people.migrations import prepare_legacy_people

            prepare_legacy_people(connection)
        upgrade_legacy(connection)


def upgrade_legacy(connection: Connection) -> None:
    """Frozen bridge to the current baseline. Add new changes to owned upgrades."""
    connection.execute(text("SELECT pg_advisory_xact_lock(7463812041)"))
    connection.execute(
        text(
            "CREATE TABLE IF NOT EXISTS schema_migrations "
            "(version varchar(100) PRIMARY KEY, applied_at timestamptz "
            "NOT NULL DEFAULT CURRENT_TIMESTAMP)"
        )
    )
    for version, upgrade in (
        (VERSION, _migrate_access),
        ("20261022_02_user_avatars", _migrate_avatars),
        ("20261022_03_avatar_urls", _migrate_avatar_urls),
        ("20261023_04_audit_actor_delete", _migrate_audit_actor_delete),
        ("20261102_05_school_er_model", migrate_er),
        ("20261102_06_rooms_permission", migrate_rooms_permission),
        ("20261113_07_annual_intervals", migrate_annual_intervals),
        ("20261113_08_domain_locks", migrate_domain_locks),
        ("20261113_09_role_scopes", migrate_role_scopes),
        ("20261120_10_school_layout", migrate_school_layout),
        ("20261203_11_timetable_planning", migrate_planning),
        ("20261204_12_student_gender", _migrate_gender),
    ):
        applied = connection.execute(
            text("SELECT 1 FROM schema_migrations WHERE version = :version"),
            {"version": version},
        ).scalar()
        if not applied:
            upgrade(connection)
            connection.execute(
                text("INSERT INTO schema_migrations (version) VALUES (:version)"),
                {"version": version},
            )


def _migrate_avatars(connection: Connection) -> None:
    connection.execute(
        text("ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_key varchar(64)")
    )


def _migrate_avatar_urls(connection: Connection) -> None:
    connection.execute(
        text("ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url varchar(512)")
    )
    columns = {column["name"] for column in inspect(connection).get_columns("users")}
    if "avatar_key" not in columns:
        return
    invalid = connection.execute(
        text(
            "SELECT 1 FROM users WHERE avatar_key IS NOT NULL "
            "AND avatar_key !~ '^[0-9a-f]{32}[.]png$' LIMIT 1"
        )
    ).first()
    if invalid:
        raise RuntimeError("Původní profilová fotka obsahuje neplatný klíč.")
    conflict = connection.execute(
        text(
            "SELECT 1 FROM users WHERE avatar_key IS NOT NULL "
            "AND avatar_url IS NOT NULL AND avatar_url <> "
            "'/api/v1/users/' || id::text || '/avatar/' || avatar_key "
            "LIMIT 1"
        )
    ).first()
    if conflict:
        raise RuntimeError("URL profilové fotky neodpovídá původnímu klíči.")
    connection.execute(
        text(
            "UPDATE users SET avatar_url = '/api/v1/users/' || id::text || '/avatar/' "
            "|| avatar_key WHERE avatar_key IS NOT NULL AND avatar_url IS NULL"
        )
    )
    connection.execute(text("ALTER TABLE users DROP COLUMN avatar_key"))


def _migrate_access(connection: Connection) -> None:
    inspector = inspect(connection)
    tables = set(inspector.get_table_names())
    legacy_role = False
    if "users" in tables:
        columns = {column["name"] for column in inspector.get_columns("users")}
        legacy_role = "role" in columns
        if "must_change_password" not in columns:
            # Stávající účty si ponechávají své heslo bez nuceného resetu.
            connection.execute(
                text(
                    "ALTER TABLE users ADD COLUMN must_change_password "
                    "boolean NOT NULL DEFAULT false"
                )
            )
        for name, definition in {
            "first_name": "varchar(100)",
            "last_name": "varchar(100)",
            "display_name": "varchar(100)",
            "email": "varchar(254)",
            "phone": "varchar(32)",
            "created_at": "timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP",
            "updated_at": "timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP",
        }.items():
            if name not in columns:
                # Názvy a typy jsou pevné konstanty, nikoliv vstup uživatele.
                connection.execute(
                    text(f'ALTER TABLE users ADD COLUMN "{name}" {definition}')
                )
        collision = connection.execute(
            text(
                "SELECT lower(btrim(username)) FROM users "
                "GROUP BY lower(btrim(username)) HAVING count(*) > 1 LIMIT 1"
            )
        ).first()
        if collision:
            raise RuntimeError("Uživatelé mají kolidující přihlašovací jména.")
        connection.execute(text("UPDATE users SET username = lower(btrim(username))"))
        # Nové účty mají dočasné heslo; převedené účty si ponechávají své heslo.
        connection.execute(
            text("ALTER TABLE users ALTER COLUMN must_change_password DROP DEFAULT")
        )

    if "auth_sessions" in tables:
        session_columns = {
            column["name"]: column for column in inspector.get_columns("auth_sessions")
        }
        if "active_role_code" not in session_columns:
            connection.execute(
                text(
                    "ALTER TABLE auth_sessions ADD COLUMN active_role_code varchar(64)"
                )
            )
        for name in ("created_at", "last_seen_at", "expires_at"):
            if not getattr(session_columns[name]["type"], "timezone", False):
                connection.execute(
                    text(
                        f'ALTER TABLE auth_sessions ALTER COLUMN "{name}" '
                        f"TYPE timestamptz USING \"{name}\" AT TIME ZONE 'UTC'"
                    )
                )

    SQLModel.metadata.create_all(connection)
    with Session(bind=connection) as session:
        AccessService(AccessRepository(session)).seed_catalog()
        session.commit()

    if legacy_role:
        invalid = connection.execute(
            text(
                "SELECT 1 FROM users WHERE lower(role::text) NOT IN "
                "('student', 'teacher', 'parent', 'admin') LIMIT 1"
            )
        ).first()
        if invalid:
            raise RuntimeError("Původní účet obsahuje neznámou roli.")
        connection.execute(
            text(
                "INSERT INTO user_roles (user_id, role_code) "
                "SELECT id, lower(role::text) FROM users ON CONFLICT DO NOTHING"
            )
        )
        connection.execute(
            text(
                "UPDATE auth_sessions s SET active_role_code = lower(u.role::text) "
                "FROM users u WHERE u.id = s.user_id"
            )
        )
        connection.execute(text("ALTER TABLE users DROP COLUMN role"))

    if "auth_sessions" in tables:
        constraints = inspect(connection).get_foreign_keys("auth_sessions")
        if not any(
            fk["constrained_columns"] == ["user_id", "active_role_code"]
            for fk in constraints
        ):
            connection.execute(
                text(
                    "ALTER TABLE auth_sessions "
                    "ADD CONSTRAINT fk_auth_session_active_role "
                    "FOREIGN KEY (user_id, active_role_code) "
                    "REFERENCES user_roles(user_id, role_code)"
                )
            )


def _migrate_audit_actor_delete(connection: Connection) -> None:
    # Auditní historie zůstává i po odstranění účtu, který změnu provedl.
    for foreign_key in inspect(connection).get_foreign_keys("audit_events"):
        if foreign_key["constrained_columns"] != ["actor_user_id"]:
            continue
        if foreign_key.get("options", {}).get("ondelete") == "SET NULL":
            return
        name = foreign_key["name"]
        if name is not None:
            quoted = connection.dialect.identifier_preparer.quote(name)
            connection.execute(
                text(f"ALTER TABLE audit_events DROP CONSTRAINT {quoted}")
            )
    connection.execute(
        text(
            "ALTER TABLE audit_events ADD CONSTRAINT fk_audit_events_actor_user "
            "FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL"
        )
    )


def _migrate_gender(connection: Connection) -> None:
    connection.execute(
        text("ALTER TABLE users ADD COLUMN IF NOT EXISTS gender varchar(16)")
    )
    exists = connection.execute(
        text(
            "SELECT 1 FROM pg_constraint WHERE conname = 'ck_users_gender' "
            "AND conrelid = 'users'::regclass"
        )
    ).scalar()
    if not exists:
        connection.execute(
            text(
                "ALTER TABLE users ADD CONSTRAINT ck_users_gender "
                "CHECK (gender IS NULL OR gender IN ('female', 'male', 'other'))"
            )
        )
