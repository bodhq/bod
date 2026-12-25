from datetime import datetime, time, timedelta
from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import require
from bod_core.domain.workflows import audit, record_revision, service
from bod_core.operations.configuration import school_zone
from bod_core.operations.service import execute
from fastapi import Query
from sqlalchemy import select

from ..models import ClassbookPeriodSnapshot
from ..period_snapshots import SnapshotCreate, SnapshotEntry, SnapshotRead

router = domain_router("/classbook/period-snapshots", "classbook period snapshots")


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
            return {"id": str(entity.id)}

        result = execute(
            current.repo,
            fresh,
            payload,
            "classbook.period_snapshot_create",
            None,
            apply,
        )
        snapshot = current.repo.one("classbook_period_snapshots", id=UUID(result["id"]))
        return SnapshotRead.model_validate(snapshot).model_dump(mode="json")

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
