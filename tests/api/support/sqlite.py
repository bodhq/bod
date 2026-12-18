"""Adaptér PostgreSQL modelů pro rychlé API testy na SQLite.

Neověřuje PostgreSQL SQL ani jeho advisory locky. Souběžné změny v testech
serializuje lokálním zámkem drženým až do konce databázové transakce.
"""

from collections.abc import Generator
from contextlib import contextmanager
from datetime import UTC, datetime
from threading import Lock

import pytest
from bod_core.access.repository import AccessRepository
from bod_core.audit.models import AuditEvent
from bod_core.auth.models import AuthSession
from bod_core.users.models import User
from sqlalchemy import DefaultClause, Engine, event, func, inspect, select, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import attributes
from sqlalchemy.sql.elements import TextClause
from sqlmodel import Session, SQLModel


@compiles(JSONB, "sqlite")
def compile_jsonb_for_sqlite(type_, compiler, **kwargs):
    # JSONB používá stejné Python serializéry jako JSON; liší se SQL typ.
    return "JSON"


def adapt_json_defaults(monkeypatch: pytest.MonkeyPatch) -> None:
    # sqlite nema postgresql cast, hodnota json vychoziho nastaveni zustava stejna
    for table in SQLModel.metadata.tables.values():
        for column in table.columns:
            default = column.server_default
            if isinstance(default, DefaultClause) and isinstance(
                default.arg, TextClause
            ):
                value = str(default.arg)
                if "::jsonb" in value:
                    monkeypatch.setattr(
                        column,
                        "server_default",
                        DefaultClause(text(value.replace("::jsonb", ""))),
                    )


def fill_identity_columns(session, flush_context, instances):
    # sqlite negeneruje hodnoty identity mimo integer primarni klic
    pending = {}
    for entity in session.new:
        for column in inspect(entity).mapper.columns:
            if column.identity is None or getattr(entity, column.key) is not None:
                continue
            key = (column.table.name, column.key)
            if key not in pending:
                pending[key] = (
                    session.connection().scalar(select(func.max(column))) or 0
                )
            pending[key] += 1
            setattr(entity, column.key, pending[key])


def restore_utc(target, context, attrs=None):
    # SQLite driver nevrací timezone, PostgreSQL timestamptz ano.
    for name, value in list(vars(target).items()):
        if isinstance(value, datetime) and value.tzinfo is None:
            attributes.set_committed_value(target, name, value.replace(tzinfo=UTC))


@contextmanager
def sqlite_support(
    engine: Engine, monkeypatch: pytest.MonkeyPatch, *, all_models: bool = False
) -> Generator[None, None, None]:
    adapt_json_defaults(monkeypatch)
    lock = Lock()
    lock_key = "sqlite_test_management_lock"

    def configure_connection(connection, record):
        connection.execute("PRAGMA foreign_keys = ON")
        connection.create_function("btrim", 1, lambda value: value.strip(" "))
        connection.create_function(
            "greatest",
            -1,
            lambda *values: max((v for v in values if v is not None), default=None),
        )
        connection.create_function(
            "least",
            -1,
            lambda *values: min((v for v in values if v is not None), default=None),
        )

    def acquire_management(repository: AccessRepository) -> None:
        if not repository.db.info.get(lock_key):
            lock.acquire()
            repository.db.info[lock_key] = True

    def release_management(session, transaction):
        if transaction.parent is None and session.info.pop(lock_key, False):
            lock.release()

    event.listen(engine, "connect", configure_connection)
    event.listen(Session, "before_flush", fill_identity_columns)
    event.listen(Session, "after_transaction_end", release_management)
    models = (
        tuple(mapper.class_ for mapper in SQLModel._sa_registry.mappers)
        if all_models
        else (User, AuthSession, AuditEvent)
    )
    for model in models:
        event.listen(model, "load", restore_utc)
        event.listen(model, "refresh", restore_utc)
    monkeypatch.setattr(AccessRepository, "lock_management", acquire_management)
    try:
        yield
    finally:
        for model in models:
            event.remove(model, "load", restore_utc)
            event.remove(model, "refresh", restore_utc)
        event.remove(Session, "before_flush", fill_identity_columns)
        event.remove(Session, "after_transaction_end", release_management)
        event.remove(engine, "connect", configure_connection)
