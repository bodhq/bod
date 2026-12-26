"""Restoration gate backed by the operator's register outside the backup."""

import json
from pathlib import Path

from bod_core.operations.service import digest
from sqlalchemy import select
from sqlmodel import Session, SQLModel

RECEIPT = "privacy.audit_batch"


def check_receipts(
    db: Session, expected: list[str], *, pending: str | None = None
) -> bool:
    events = SQLModel.metadata.tables["audit_events"]
    found = {
        digest([row.id, row.after_data])
        for row in db.execute(
            select(events.c.id, events.c.after_data).where(
                events.c.event_code == RECEIPT
            )
        )
    }
    # The independent register must already include the approved next batch.
    # A crash before commit then blocks startup until that same batch is retried.
    if pending is not None:
        found.add(pending)
    return bool(expected) and len(expected) == len(found) and set(expected) == found


def verify_register(
    db: Session, path: Path | None, *, pending: str | None = None
) -> None:
    if path is None:
        events = SQLModel.metadata.tables["audit_events"]
        if (
            pending is not None
            or db.scalar(
                select(events.c.id).where(events.c.event_code == RECEIPT).limit(1)
            )
            is not None
        ):
            raise ValueError("Chybí nastavení registru údržby auditu.")
        return
    try:
        required = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        raise ValueError("Registr údržby nelze načíst.") from None
    if (
        not isinstance(required, list)
        or not all(isinstance(item, str) for item in required)
        or not check_receipts(db, required, pending=pending)
    ):
        raise ValueError("Doklady údržby auditu neodpovídají nezávislému registru.")
