"""Offline, explicitly approved audit batches. No automatic cleanup at startup."""

import argparse
import json
from collections import Counter
from datetime import UTC, timedelta
from pathlib import Path
from typing import Any, Literal
from uuid import UUID

from bod_core.access.repository import AccessRepository
from bod_core.audit.models import AuditEvent
from bod_core.audit.privacy import FIELDS, project
from bod_core.config import settings
from bod_core.database import engine
from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import instant
from bod_core.exceptions import AppException
from bod_core.notifications.service import RETENTION_DAYS
from bod_core.operations.service import digest
from bod_core.users.models import utcnow
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field
from sqlalchemy import delete, select, text, update
from sqlalchemy.exc import SQLAlchemyError
from sqlmodel import Session

from server.audit_receipts import RECEIPT, verify_register
from server.scripts.maintain_records import (
    PROTECTED_EVENTS,
    PROTECTED_HISTORY,
    audit_retention_preview,
)


class Approval(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    batch_id: UUID
    database: str = Field(min_length=1)
    operator_id: UUID
    approver_id: UUID
    action: Literal["minimize", "expire"]
    as_of: AwareDatetime
    policy_revision: str = Field(pattern=r"^[a-f0-9]{64}$")
    event_codes: list[str] = Field(min_length=1, max_length=100)
    held_event_ids: list[UUID]
    suspended: bool
    limit: int = Field(ge=1, le=1000, default=500)


def inventory(db: Session) -> dict[str, dict[str, int]]:
    events = DomainRepository(db).table("audit_events")
    counts: Counter[str] = Counter()
    sensitive: Counter[str] = Counter()
    for code, before, after in db.execute(
        select(
            events.c.event_code, events.c.before_data, events.c.after_data
        ).execution_options(yield_per=500)
    ):
        counts[code] += 1
        if before != project(code, before) or after != project(code, after):
            sensitive[code] += 1
    return {"inventory": dict(counts), "needs_minimization": dict(sensitive)}


def batch(
    db: Session, approval: Approval, confirm: str | None = None
) -> dict[str, Any]:
    """The caller commits only after confirmation, or rolls back on any failure."""
    repo = DomainRepository(db)
    events = repo.table("audit_events")
    now = approval.as_of.astimezone(UTC)
    access = AccessRepository(db)
    access.lock_management()
    repo.lock_school(shared=False)
    if db.get_bind().dialect.name == "postgresql":
        db.execute(
            text(
                "LOCK TABLE data_policies, audit_events "
                "IN SHARE ROW EXCLUSIVE MODE NOWAIT"
            )
        )
        if db.scalar(text("select current_database()")) != approval.database:
            raise ValueError("database")
    elif db.get_bind().engine.url.database != approval.database:
        raise ValueError("database")
    if approval.operator_id == approval.approver_id or now > utcnow():
        raise ValueError("approval")
    for identity in (approval.operator_id, approval.approver_id):
        if (
            not access.user(identity).is_active
            or "admin" not in access.role_codes(identity)
            or not {"roles.manage", "audit.read"} <= access.permission_codes("admin")
        ):
            raise ValueError("authority")
    existing = db.get(AuditEvent, approval.batch_id)
    request_hash = digest(approval.model_dump())
    if existing is not None:
        receipt = existing.after_data or {}
        if (
            existing.event_code != RECEIPT
            or receipt.get("approval") != request_hash
            or (confirm and receipt.get("revision") != confirm)
        ):
            raise ValueError("batch_id")
        if confirm is not None:
            verify_register(db, settings.audit_receipts_file)
        return {
            "status": "already_applied",
            "receipt": receipt,
            "receipt_digest": digest([approval.batch_id, receipt]),
        }
    report = audit_retention_preview(db, now)
    if (
        report["policy_revision"] != approval.policy_revision
        or report["status"] != "preview_only"
    ):
        raise ValueError("stale_revision")
    days = int(str(report["retention_days"]))
    expire = approval.action == "expire"
    codes = set(approval.event_codes)
    if RECEIPT in codes or (not expire and not codes.issubset(FIELDS)):
        raise ValueError("scope")
    held = set(approval.held_event_ids)
    if (
        held
        and set(db.scalars(select(events.c.id).where(events.c.id.in_(held)))) != held
    ):
        raise ValueError("unknown_hold")
    query = (
        select(events)
        .where(events.c.event_code.in_(codes))
        .order_by(events.c.created_at, events.c.id)
    )
    eligible: Counter[str] = Counter()
    selected: list[tuple[UUID, str, dict[str, Any]]] = []
    for raw in db.execute(query.execution_options(yield_per=500)).mappings():
        row = dict(raw)
        code = row["event_code"]
        patch = {key: project(code, row[key]) for key in ("before_data", "after_data")}
        different = any(row[key] != value for key, value in patch.items())
        if (
            code not in codes
            or row["id"] in held
            or row["entity_type"] in PROTECTED_HISTORY
            or code in PROTECTED_EVENTS
        ):
            continue
        if expire:
            if instant(row["created_at"]) >= now - timedelta(
                days=max(days, RETENTION_DAYS)
            ):
                continue
        elif not different or instant(row["created_at"]) > now:
            continue
        eligible[code] += 1
        if len(selected) < approval.limit:
            selected.append((row["id"], digest(row), patch))
    revision = digest([request_hash, selected])
    receipt = {
        "approval": request_hash,
        "revision": revision,
        "action": approval.action,
        "count": len(selected),
        # Bind the affected rows to the external register without copying payloads.
        "event_fingerprints": [digest(["audit", uid]) for uid, _, _ in selected],
        "approver_id": str(approval.approver_id),
    }
    receipt_digest = digest([approval.batch_id, receipt])
    report.update(
        planned_receipt_digest=None
        if approval.suspended or not selected
        else receipt_digest,
        status="suspended" if approval.suspended else "preview",
        **inventory(db),
        eligible_by_code=dict(eligible),
        holds_checked=True,
        selected=len(selected),
        preview_revision=revision,
    )
    if confirm is None:
        return report
    if approval.suspended or confirm != revision or not selected:
        raise ValueError("confirmation")
    verify_register(db, settings.audit_receipts_file, pending=receipt_digest)
    for identity, _, patch in selected:
        stmt = delete(events) if expire else update(events).values(**patch)
        db.execute(
            stmt.where(events.c.id == identity).returning(events.c.id)
        ).scalar_one()
    db.add(
        AuditEvent(
            id=approval.batch_id,
            actor_user_id=approval.operator_id,
            actor_role_code="admin",
            operation="created",
            event_code=RECEIPT,
            entity_type="data_policies",
            entity_id="core.audit",
            after_data=receipt,
        )
    )
    db.flush()
    report.update(
        status="applied",
        receipt=receipt,
        receipt_digest=receipt_digest,
        deleted=len(selected) if expire else 0,
    )
    return report


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Údržba auditu v odstavené instalaci. Bez potvrzení pouze náhled."
    )
    parser.add_argument("approval", type=Path, nargs="?")
    parser.add_argument("--inventory", action="store_true")
    parser.add_argument("--confirm")
    args = parser.parse_args()
    try:
        if args.inventory:
            if args.confirm is not None or args.approval is not None:
                parser.error("Inventura nepřijímá schválení ani potvrzení.")
            with Session(engine) as db:
                print(json.dumps(inventory(db), sort_keys=True))
            return
        if not args.approval:
            parser.error("Pro náhled zadejte soubor se schváleným rozsahem.")
        approval = Approval.model_validate_json(args.approval.read_bytes())
        with Session(engine) as db:
            report = batch(db, approval, args.confirm)
            if args.confirm:
                db.commit()
    except (OSError, ValueError, SQLAlchemyError, AppException):
        parser.error(
            "Kontrola nebo zápis selhal. Zkontrolujte oprávnění, pozastavení, "
            "registr údržby, cílovou databázi, pravidlo a nový náhled."
        )
    print(json.dumps(report, sort_keys=True))


if __name__ == "__main__":
    main()
