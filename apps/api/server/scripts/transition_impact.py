"""Read-only inventory before changing account issuance or study code requirements."""

import json
from collections import Counter
from types import SimpleNamespace
from typing import Any

from bod_core.auth.identity import MAX_TOKEN_FAILURES
from bod_core.auth.mfa import cipher
from bod_core.config import settings
from bod_core.database import engine
from bod_core.domain.repository import DomainRepository
from bod_core.exceptions import AppException
from bod_core.modules import batch_hook_results, installed
from bod_core.users.models import utcnow
from sqlalchemy import select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlmodel import Session, SQLModel


def accounts(db: Session) -> dict[str, int | bool]:
    tables = SQLModel.metadata.tables
    users, people = tables["users"], tables["persons"]
    u, p, t = users.c, people.c, tables["identity_tokens"].c
    # Match the expiry and contact checks without loading tokens or addresses.
    outstanding = (
        select(t.id)
        .where(
            t.user_id == u.id,
            t.purpose == "account_activation",
            t.consumed_at.is_(None),
            t.revoked_at.is_(None),
            t.expires_at > utcnow(),
            t.failed_attempts < MAX_TOKEN_FAILURES,
            (t.address == u.email) | ((t.address == "") & u.email.is_(None)),
        )
        .exists()
    )
    query = select(
        u.is_active,
        u.must_change_password,
        u.activation_pending,
        p.id,
        p.is_active.label("person_active"),
        p.redirected_to_id,
        outstanding.label("outstanding"),
    ).select_from(users.outerjoin(people, p.id == u.person_id))
    pending = review = temporary = missing = total = 0
    repo = DomainRepository(db)
    for batch in db.execute(query.execution_options(yield_per=500)).partitions(500):
        conflicts = batch_hook_results(
            "people.identity_conflict", repo, {row.id for row in batch if row.id}
        )
        for row in batch:
            total += 1
            invalid = (
                not row.person_active
                or row.redirected_to_id is not None
                or any(conflicts[row.id])
            )
            if invalid:
                review += 1
            if row.activation_pending:
                pending += 1
                if (
                    not row.outstanding
                    or invalid
                    or row.is_active
                    or not row.must_change_password
                ):
                    missing += 1
            elif row.is_active and row.must_change_password:
                temporary += 1
    try:
        cipher()
        key_configured = True
    except AppException:
        key_configured = False
    return {
        "invitations_required": settings.require_account_invitations,
        "encryption_key_configured": key_configured,
        "smtp_configured": bool(settings.smtp_host and settings.smtp_sender),
        "accounts": total,
        "person_links_to_review": review,
        "active_temporary_passwords": temporary,
        "activation_pending": pending,
        "pending_to_review": missing,
    }


def study_events(db: Session) -> dict[str, Any] | None:
    if "school" not in installed:
        return None
    from bod_school.registry.study_codes import check_codes

    table = SQLModel.metadata.tables["registry_study_events"]
    event, correction = table.c, table.alias("correction").c
    query = select(
        event.event_type, event.field_code, event.form_code, event.reason_code
    ).where(
        ~select(correction.id).where(correction.corrects_event_id == event.id).exists()
    )
    issues: Counter[str] = Counter()
    types: Counter[str] = Counter()
    total = 0
    for row in db.execute(query.execution_options(yield_per=500)).mappings():
        total += 1
        codes = check_codes(SimpleNamespace(**row), importing=True)
        invalid = [
            f"{key}_{status}" for key, status in codes.items() if status != "valid"
        ]
        if invalid:
            issues.update(invalid)
            types[row["event_type"]] += 1
    return {
        "complete_events_required": settings.require_complete_study_events,
        "current_events": total,
        "events_to_review": types.total(),
        "by_event_type": dict(types),
        "by_issue": dict(issues),
    }


def main() -> int:
    try:
        with Session(engine) as db:
            db.execute(
                text("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
            )
            report = {"access": accounts(db), "study_events": study_events(db)}
    except (KeyError, SQLAlchemyError):
        print(json.dumps({"error": "inventory_unavailable"}))
        return 1
    print(json.dumps(report, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
