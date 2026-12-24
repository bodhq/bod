"""Isolated database fixtures; never connect to DATABASE_URL from the application."""

import os
import shutil
from collections.abc import Callable
from contextlib import ExitStack
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import uuid4
from zoneinfo import ZoneInfo

import pytest

os.environ["DATABASE_URL"] = "sqlite://"
os.environ["DEBUG"] = "false"

from bod_core import database
from bod_core.access.catalog import PERMISSIONS
from bod_core.access.models import Role, RolePermission, UserRole
from bod_core.access.repository import AccessRepository
from bod_core.access.services import AccessService
from bod_core.auth.dependencies import get_login_attempt_limiter
from bod_core.auth.models import AuthSession
from bod_core.config import settings
from bod_core.migrations import migrate as migrate_current
from bod_core.security import (
    DUMMY_PASSWORD_HASH,
    get_password_hash,
    hash_session_token,
)
from bod_core.users.models import User
from fastapi.testclient import TestClient
from server import main
from server.compat.migrations import migrate as migrate_legacy
from server.database import convert_legacy
from sqlalchemy import event
from sqlalchemy.schema import CreateSchema, DropSchema
from sqlmodel import Session, SQLModel, create_engine

from tests.api.support.http import HEADERS
from tests.api.support.sqlite import sqlite_support


def normalize_utc(session, flush_context, instances):
    # sqlite zahodi posun casu, proto pred zapisem prevedeme hodnoty na utc
    for entity in session.new | session.dirty:
        for key, value in vars(entity).copy().items():
            if isinstance(value, datetime) and value.tzinfo is not None:
                setattr(entity, key, value.astimezone(UTC))


@pytest.fixture(autouse=True)
def isolated_media(monkeypatch, tmp_path):
    # i zalozeni bezneho testovaciho uctu muze zapsat profilovy obrazek
    monkeypatch.setattr(settings, "media_root", tmp_path / "media")


@pytest.fixture
def isolated_limiter(monkeypatch):
    # overeni cookies je nezavisle na lokalnim nastaveni redis
    monkeypatch.setitem(
        main.app.dependency_overrides, get_login_attempt_limiter, ValidationLimiter
    )


class ValidationLimiter:
    """Validation/login tests are independent of Redis; limiter has its own suite."""

    def assert_allowed(self, username, client_ip):
        pass

    def reset_failed_attempts(self, username, client_ip):
        pass

    def record_failed_attempt(self, username, client_ip):
        return False


def seed_sqlite(path: Path) -> None:
    template = create_engine(f"sqlite:///{path}")
    try:
        with pytest.MonkeyPatch.context() as patch, sqlite_support(template, patch):
            SQLModel.metadata.create_all(template)
            with Session(template) as db:
                AccessService(AccessRepository(db)).seed_catalog()
                db.commit()
    finally:
        template.dispose()


@pytest.fixture(scope="session")
def sqlite_template(tmp_path_factory: pytest.TempPathFactory) -> Path:
    """One closed, seeded database per worker. No test connects to this file."""
    path = tmp_path_factory.mktemp("sqlite-template") / "empty.sqlite3"
    seed_sqlite(path)
    return path


@pytest.fixture
def sqlite_copy(
    tmp_path: Path, request: pytest.FixtureRequest
) -> Callable[[str], Path]:
    # Kazde spojeni jednoho testu vidi jeho commity. Jiny test zacina s cistou kopii.
    def prepare(filename: str) -> Path:
        path = tmp_path / filename
        if os.getenv("BOD_TEST_SQLITE_TEMPLATE") == "false":
            seed_sqlite(path)
        else:
            shutil.copyfile(request.getfixturevalue("sqlite_template"), path)
        return path

    return prepare


@pytest.fixture
def engine(monkeypatch, request, isolated_limiter, sqlite_copy):
    schema_mode = getattr(request, "param", "legacy")
    postgres_url = (
        None if schema_mode == "sqlite" else os.environ.get("TEST_POSTGRES_URL")
    )
    if request.node.get_closest_marker("postgres") and not postgres_url:
        pytest.skip("Set TEST_POSTGRES_URL to an isolated PostgreSQL test server.")
    schema = "bod_api_test_" + uuid4().hex
    if postgres_url:
        control = create_engine(postgres_url, connect_args={"connect_timeout": 5})
        with control.begin() as connection:
            connection.execute(CreateSchema(schema))
        current = create_engine(
            postgres_url,
            connect_args={
                "connect_timeout": 5,
                "options": f"-c search_path={schema} "
                "-c statement_timeout=30000 -c lock_timeout=15000",
            },
            execution_options={"schema_translate_map": {None: schema}},
        )

        def cleanup_database():
            current.dispose()
            with control.begin() as connection:
                connection.execute(DropSchema(schema, cascade=True))
            control.dispose()

        # uklid registrujeme pred migraci i pro pripad jejiho selhani
        request.addfinalizer(cleanup_database)
        # historicke scenare konci pred prevodem na modulove migrace
        if schema_mode in ("legacy", "upgrade"):
            migrate_legacy(current)
        if schema_mode in ("fresh", "upgrade"):
            migrate_current(current, legacy_upgrade=convert_legacy)
    else:
        path = sqlite_copy("api.sqlite3")
        current = create_engine(
            f"sqlite:///{path}",
            connect_args={"check_same_thread": False},
        )

        @event.listens_for(current, "connect")
        def setup(connection, record):
            connection.create_function(
                "school_date",
                1,
                lambda value: (
                    datetime.fromisoformat(value)
                    .replace(tzinfo=UTC)
                    .astimezone(ZoneInfo("Europe/Prague"))
                    .date()
                    .isoformat()
                ),
            )

        stack = ExitStack()
        request.addfinalizer(stack.close)
        stack.callback(current.dispose)
        stack.enter_context(sqlite_support(current, monkeypatch, all_models=True))
        event.listen(Session, "before_flush", normalize_utc)
        stack.callback(event.remove, Session, "before_flush", normalize_utc)
    monkeypatch.setattr(database, "engine", current)
    monkeypatch.setattr(main, "engine", current)
    monkeypatch.setattr(main, "init_db", lambda: None)
    monkeypatch.setattr(settings, "cookie_secure", False)
    if postgres_url:
        with Session(current) as db:
            AccessService(AccessRepository(db)).seed_catalog()
            db.commit()
    try:
        yield current
    finally:
        main.app.dependency_overrides.clear()


@pytest.fixture
def clients(engine):
    with ExitStack() as stack:

        def create(
            role="school_manager", permissions=None, *, username=None, password=None
        ):
            if permissions is None:
                permissions = (
                    set(PERMISSIONS) if role == "school_manager" else {"timetable.read"}
                )
            token = uuid4().hex
            with Session(engine) as db:
                if db.get(Role, role) is None:
                    db.add(Role(code=role, name=role))
                    db.flush()
                existing = AccessRepository(db).permission_codes(role)
                for permission in set(permissions) - existing:
                    db.add(RolePermission(role_code=role, permission_code=permission))
                user = User(
                    username=username or "u" + uuid4().hex,
                    hashed_password=get_password_hash(password)
                    if password
                    else DUMMY_PASSWORD_HASH,
                    must_change_password=False,
                )
                db.add(user)
                db.flush()
                db.add(UserRole(user_id=user.id, role_code=role))
                db.flush()
                db.add(
                    AuthSession(
                        user_id=user.id,
                        active_role_code=role,
                        token_hash=hash_session_token(token),
                        expires_at=datetime.now(UTC) + timedelta(days=1),
                    )
                )
                user_id = user.id
                db.commit()
            client = stack.enter_context(TestClient(main.app, headers=HEADERS))
            client.cookies.set("session_id", token)
            client.actor_id = user_id
            return client

        yield create


@pytest.fixture
def api(clients):
    return clients()


@pytest.fixture
def anonymous_client(engine):
    with TestClient(main.app, headers=HEADERS) as client:
        yield client


@pytest.fixture
def school_admin(clients):
    return clients("admin", set(), username="root", password="NoveHesloProAdmina2026!")


@pytest.fixture
def teacher(clients):
    return clients(
        "teacher",
        {
            "timetable.read",
            "classbook.read",
            "classbook.write",
            "classbook.correct",
            "attendance.mark",
            "attendance.excuse",
        },
    )


@pytest.fixture
def student(clients):
    return clients(
        "student", {"timetable.read", "classbook.read", "attendance.request"}
    )
