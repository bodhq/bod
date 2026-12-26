"""Restoration gate backed by the operator's register outside the backup."""

import json
from pathlib import Path

from bod_core.operations.service import digest
from sqlalchemy import select
from sqlmodel import Session, SQLModel


def check_receipts(db: Session, expected: list[str]) -> bool:
    events = SQLModel.metadata.tables["audit_events"]
    found = {
        digest([row.id, row.after_data])
        for row in db.execute(
            select(events.c.id, events.c.after_data).where(
                events.c.event_code == "privacy.audit_batch"
            )
        )
    }
    return bool(expected) and set(expected) <= found


def verify_register(db: Session, path: Path) -> None:
    try:
        required = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        raise ValueError("Registr údržby nelze načíst.") from None
    if (
        not isinstance(required, list)
        or not all(isinstance(item, str) for item in required)
        or not check_receipts(db, required)
    ):
        raise ValueError("Databázi chybí doklad o schválené údržbě auditu.")
