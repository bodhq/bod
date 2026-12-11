from datetime import date, datetime, time, timedelta
from typing import Any, Literal
from uuid import UUID

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainRead
from bod_core.domain.services import require
from bod_core.domain.workflows import audit, record_revision, service
from bod_core.operations.configuration import school_zone
from bod_core.operations.service import IdempotentCommand, execute
from fastapi import APIRouter, Depends, Query
from sqlalchemy import select

from .models import ClassbookPeriodSnapshot

router = APIRouter(
    prefix="/classbook/period-snapshots",
    tags=["classbook period snapshots"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class SnapshotCreate(IdempotentCommand):
    group_id: UUID
    date_from: date
    date_to: date


class SnapshotEntry(DomainRead):
    id: UUID
    starts_at: datetime
    ends_at: datetime
    topic: str | None
    status: Literal["draft", "signed"]
    signed_by: UUID | None
    updated_by: UUID
    revision: str


class SnapshotRead(DomainRead):
    id: UUID
    group_id: UUID
    date_from: date
    date_to: date
    entries: list[SnapshotEntry]
    created_by: UUID
    created_at: datetime
    period_closed: Literal[False] = False
    attendance_included: Literal[False] = False
    historical_corrections_included: Literal[False] = False


@router.post("", response_model=SnapshotRead, status_code=201)
def create_snapshot(
    payload: SnapshotCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session,
        "classbook_period_snapshots",
        ClassbookPeriodSnapshot,
        "classbook.manage",
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            group = current.repo.one("teaching_groups", id=payload.group_id)
            year = current.repo.one("school_years", id=group["school_year_id"])
            require(
                year["starts_on"]
                <= payload.date_from
                < payload.date_to
                <= year["ends_on"]
                and payload.date_to <= payload.date_from + timedelta(days=366),
                "Období musí patřit do školního roku skupiny.",
            )
            zone = school_zone(current.repo)
            start = datetime.combine(payload.date_from, time.min, zone)
            end = datetime.combine(payload.date_to, time.min, zone)
            table = current.repo.table("classbook_entries")
            rows = [
                dict(row)
                for row in current.repo.db.execute(
                    select(table)
                    .where(
                        table.c.group_id == payload.group_id,
                        table.c.starts_at >= start,
                        table.c.starts_at < end,
                    )
                    .order_by(table.c.starts_at, table.c.id)
                    .limit(501)
                ).mappings()
            ]
            require(
                len(rows) <= 500,
                "Období obsahuje více než 500 zápisů; zvol kratší interval.",
                reason="classbook_snapshot_too_large",
            )
            entries = [
                SnapshotEntry(
                    id=row["id"],
                    starts_at=row["starts_at"],
                    ends_at=row["ends_at"],
                    topic=row["topic"],
                    status=row["status"],
                    signed_by=row["signed_by"],
                    updated_by=row["updated_by"],
                    revision=record_revision(row),
                ).model_dump(mode="json")
                for row in rows
            ]
            entity = ClassbookPeriodSnapshot(
                group_id=payload.group_id,
                date_from=payload.date_from,
                date_to=payload.date_to,
                entries=entries,
                created_by=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "classbook.period_snapshot_created", entity)
            return SnapshotRead.model_validate(entity).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "classbook.period_snapshot_create",
            None,
            apply,
        )

    return current.transaction(actor, "classbook.manage", action)


@router.get("", response_model=list[SnapshotRead])
def list_snapshots(
    group_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(10, ge=1, le=50),
) -> object:
    current = service(
        session,
        "classbook_period_snapshots",
        ClassbookPeriodSnapshot,
        "classbook.manage",
    )

    def read(_fresh: AccessContext) -> list[SnapshotRead]:
        table = current.repo.table("classbook_period_snapshots")
        rows = current.repo.db.execute(
            select(table)
            .where(table.c.group_id == group_id)
            .order_by(table.c.created_at.desc(), table.c.id)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [SnapshotRead.model_validate(dict(row)) for row in rows]

    return current.transaction(actor, "classbook.manage", read)
