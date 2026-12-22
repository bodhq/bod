import argparse
import json
import os
from datetime import UTC, timedelta
from pathlib import Path
from typing import Any
from uuid import UUID

from bod_core.database import engine
from bod_core.domain.repository import DomainRepository
from bod_core.notifications.service import RETENTION_DAYS
from bod_core.operations.service import digest
from bod_core.users.models import utcnow
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field
from sqlalchemy import delete, func, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import SQLAlchemyError
from sqlmodel import Session, create_engine

from server.scripts.check_restore import snapshot
from server.scripts.maintain_records import (
    PROTECTED_EVENTS,
    PROTECTED_HISTORY,
    audit_retention_preview,
)


class Review(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    copy_database: str = Field(min_length=1)
    as_of: AwareDatetime
    policy_revision: str = Field(pattern=r"^[a-f0-9]{64}$")
    entity_types: list[str] = Field(min_length=1, max_length=100)
    held_event_ids: list[UUID]
    batch_size: int = Field(ge=1, le=1000)
    max_batches: int = Field(default=1, ge=1, le=50)


def rehearse(
    db: Session, review: Review, comparison: dict[str, Any], confirm: str | None
) -> dict[str, Any]:
    # pred kontrolou nesmi vzniknout okno pro soubezny zapis
    db.execute(text("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ"))
    db.execute(
        text(
            "LOCK TABLE data_policies, audit_events IN SHARE ROW EXCLUSIVE MODE NOWAIT"
        )
    )
    if (
        db.scalar(text("SELECT current_database()")) != review.copy_database
        or review.copy_database == engine.url.database
        or review.as_of > utcnow()
    ):
        raise ValueError
    current = snapshot(db)
    if (
        not current["ok"]
        or comparison.get("ok") is not True
        or comparison.get("changed_sections") != []
        or comparison.get("inventory") != current["inventory"]
    ):
        raise ValueError
    as_of = review.as_of.astimezone(UTC)
    report = audit_retention_preview(db, as_of)
    days = report["retention_days"]
    if (
        report["status"] != "preview_only"
        or report["policy_revision"] != review.policy_revision
        or not isinstance(days, int)
    ):
        raise ValueError

    events = DomainRepository(db).table("audit_events")
    holds = set(review.held_event_ids)
    held = events.c.id.in_(holds)
    if db.scalar(select(func.count()).select_from(events).where(held)) != len(holds):
        raise ValueError
    eligible = (
        events.c.created_at < as_of - timedelta(days=max(days, RETENTION_DAYS)),
        events.c.entity_type.in_(review.entity_types),
        events.c.entity_type.not_in(PROTECTED_HISTORY),
        events.c.event_code.not_in(PROTECTED_EVENTS),
        ~held,
    )
    selected = list(
        db.scalars(
            select(events.c.id)
            .where(*eligible)
            .order_by(events.c.created_at, events.c.id)
            .limit(review.batch_size * review.max_batches)
        )
    )
    batches = [
        selected[i : i + review.batch_size]
        for i in range(0, len(selected), review.batch_size)
    ]
    revision = digest([review.model_dump(), current["inventory"], selected])
    report.update(
        status="copy_preview",
        holds_checked=True,
        held_events=len(holds),
        restore_compared=True,
        eligible=db.scalar(select(func.count()).select_from(events).where(*eligible)),
        batch_count=len(selected),
        planned_batches=len(batches),
        preview_revision=revision,
    )
    if confirm is not None:
        if confirm != revision:
            raise ValueError
        # pri jakekoliv odchylce se vrati vsechny davky v jedne transakci
        deleted = 0
        for batch in batches:
            removed = set(
                db.scalars(
                    delete(events)
                    .where(*eligible, events.c.id.in_(batch))
                    .returning(events.c.id)
                )
            )
            if removed != set(batch):
                raise ValueError
            deleted += len(removed)
        report.update(status="copy_rehearsed", deleted=deleted)
    return report


def main() -> None:
    parser = argparse.ArgumentParser(
        allow_abbrev=False,
        description="Nácvik retence na odstavené kopii z BOD_RETENTION_COPY_URL. "
        "Bez potvrzení pouze zobrazí náhled.",
    )
    parser.add_argument(
        "--review", required=True, type=Path, help="Rozsah a výjimky v JSON."
    )
    parser.add_argument(
        "--comparison",
        required=True,
        type=Path,
        help="Výsledek check_restore --compare.",
    )
    parser.add_argument("--confirm", help="Revize náhledu pro vybrané dávky v kopii.")
    args = parser.parse_args()
    try:
        review = Review.model_validate_json(args.review.read_bytes())
        comparison = json.loads(args.comparison.read_bytes())
        url = make_url(os.environ.get("BOD_RETENTION_COPY_URL", ""))
        if url.drivername == "postgresql":
            url = url.set(drivername="postgresql+psycopg")
        if (
            url.drivername != "postgresql+psycopg"
            or not engine.url.database
            or not url.database
            or url.database != review.copy_database
            or url.database == engine.url.database
            or not isinstance(comparison, dict)
        ):
            raise ValueError
        with Session(create_engine(url, hide_parameters=True)) as db:
            report = rehearse(db, review, comparison, args.confirm)
            if args.confirm is not None:
                db.commit()
    except (OSError, ValueError, OverflowError, SQLAlchemyError):
        parser.error(
            "Zkontrolujte oddělenou kopii, protokol obnovy, výjimky a revizi náhledu."
        )
    print(json.dumps(report, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    main()
