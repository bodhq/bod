"""Compose core migrations with the host's frozen historical conversion."""

from bod_core.config import settings
from bod_core.database import engine
from bod_core.migrations import migrate
from bod_core.modules import installed
from sqlalchemy import Connection
from sqlmodel import Session

from server.audit_receipts import verify_register
from server.compat import REQUIRED_MODULES


def convert_legacy(connection: Connection) -> None:
    from server.compat.migrations import upgrade_legacy

    if not REQUIRED_MODULES.issubset(installed):
        raise RuntimeError("Převod původní instalace vyžaduje všechny moduly.")
    upgrade_legacy(connection)


def init_db() -> None:
    migrate(engine, legacy_upgrade=convert_legacy)
    if settings.audit_receipts_file is not None:
        with Session(engine) as db:
            verify_register(db, settings.audit_receipts_file)
