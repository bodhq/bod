"""Restoration gate backed by the operator's register outside the backup."""

import json
from pathlib import Path

from bod_core.audit.privacy import project
from bod_core.operations.service import digest
from sqlalchemy import select
from sqlmodel import Session, SQLModel

RECEIPT = "privacy.audit_batch"


def check_receipts(
    db: Session, expected: list[str], *, pending: str | None = None
) -> bool:
    events = SQLModel.metadata.tables["audit_events"]
    found: set[str] = set()
    removed: set[str] = set()
    minimized: set[str] = set()
    for row in db.execute(
        select(events.c.id, events.c.after_data).where(events.c.event_code == RECEIPT)
    ):
        found.add(digest([row.id, row.after_data]))
        receipt = row.after_data
        if not isinstance(receipt, dict):
            return False
        # Older receipts only attest to the batch. Keep their original digest.
        if "event_fingerprints" not in receipt:
            continue
        fingerprints = receipt["event_fingerprints"]
        if (
            not isinstance(fingerprints, list)
            or not all(isinstance(item, str) for item in fingerprints)
            or len(set(fingerprints)) != receipt.get("count")
            or receipt.get("action") not in ("expire", "minimize")
        ):
            return False
        (removed if receipt["action"] == "expire" else minimized).update(fingerprints)
    # The independent register must already include the approved next batch.
    # A crash before commit then blocks startup until that same batch is retried.
    if pending is not None:
        found.add(pending)
    if not expected or len(expected) != len(found) or set(expected) != found:
        return False
    if not removed and not minimized:
        return True
    # A partial restore may reintroduce a row while keeping all valid receipts.
    query = select(
        events.c.id, events.c.event_code, events.c.before_data, events.c.after_data
    )
    for entry in db.execute(query.execution_options(yield_per=500)):
        key = digest(["audit", entry.id])
        if key in removed or (
            key in minimized
            and any(
                project(entry.event_code, data) != data
                for data in (entry.before_data, entry.after_data)
            )
        ):
            return False
    return True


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
