"""Souhrn aktuálních vět matriky pro důvěryhodné školní moduly."""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import date
from uuid import UUID

from bod_core.access.repository import AccessError
from bod_core.access.service import AccessContext
from bod_core.domain.service import require
from bod_core.domain.workflows import service
from sqlalchemy import ColumnElement, Table, and_, distinct, func, or_, select
from sqlmodel import Session

from .models import RegistryReportingRecord


@dataclass(frozen=True)
class RecordSummary:
    institution: str
    izo: str
    school_part: str | None
    records: int
    students: int


def active_records(
    records: Table, profile: str, start: date, end: date
) -> ColumnElement[bool]:
    correction = records.alias("correction")
    # oprava muze presunout vetu mimo cast skoly i mimo sledovane obdobi
    return and_(
        records.c.profile_id == profile,
        records.c.effective_from <= end,
        or_(records.c.effective_to.is_(None), records.c.effective_to >= start),
        ~select(correction.c.id)
        .where(correction.c.previous_id == records.c.id)
        .exists(),
    )


def summarize_records(
    session: Session,
    actor: AccessContext,
    *,
    permissions: tuple[str, ...],
    profile: str,
    institution_kinds: tuple[str, ...],
    start: date,
    end: date,
) -> list[RecordSummary]:
    current = service(
        session,
        "registry_reporting_records",
        RegistryReportingRecord,
        "registry.manage",
    )

    def checked(fresh: AccessContext) -> list[RecordSummary]:
        require(bool(permissions) and start <= end, "Chybí oprávnění nebo období.")
        for permission in permissions:
            current.access.require(fresh, permission)
        schools = current.repo.table("registry_institutions")
        records = current.repo.table("registry_reporting_records")
        active = and_(
            records.c.institution_id == schools.c.id,
            active_records(records, profile, start, end),
        )
        query = (
            select(
                schools.c.name,
                schools.c.izo,
                records.c.school_part,
                func.count(records.c.id),
                func.count(distinct(records.c.student_id)),
            )
            .select_from(schools.outerjoin(records, active))
            .where(func.lower(schools.c.kind).in_(institution_kinds))
            .group_by(schools.c.name, schools.c.izo, records.c.school_part)
            .order_by(schools.c.name, schools.c.izo, records.c.school_part)
        )
        return [RecordSummary(*row) for row in current.repo.db.execute(query)]

    return current.transaction(actor, "registry.manage", checked)


@dataclass(frozen=True)
class RecordSnapshot:
    records: int
    students: int
    placements: int
    revision: frozenset[UUID]


def approved_snapshot(
    session: Session,
    actor: AccessContext,
    *,
    izo: str,
    profile: str,
    start: date,
    end: date,
    module: str,
    authorize: Callable[[AccessContext], None],
    previous: RecordSnapshot | None = None,
) -> RecordSnapshot:
    """Revize zůstane uvnitř hostitele. Oprava věty má vždy nové ID."""
    current = service(
        session,
        "registry_reporting_records",
        RegistryReportingRecord,
        "registry.manage",
    )

    def checked(fresh: AccessContext) -> RecordSnapshot:
        authorize(fresh)
        schools = current.repo.table("registry_institutions")
        records = current.repo.table("registry_reporting_records")
        query = (
            select(records.c.id, records.c.student_id, records.c.school_part)
            .select_from(
                schools.outerjoin(
                    records,
                    and_(
                        records.c.institution_id == schools.c.id,
                        active_records(records, profile, start, end),
                    ),
                )
            )
            .where(schools.c.izo == izo)
        )
        rows = current.repo.db.execute(query).all()
        if not rows or start > end:
            raise AccessError("forbidden", "Souhrn není dostupný.")
        revision = frozenset(row.id for row in rows if row.id is not None)
        snapshot = RecordSnapshot(
            len(revision),
            len({row.student_id for row in rows if row.id is not None}),
            len(
                {
                    (row.student_id, row.school_part)
                    for row in rows
                    if row.id is not None
                }
            ),
            revision,
        )
        if previous is not None and snapshot != previous:
            raise AccessError("conflict", "Podklady se změnily. Opakujte kontrolu.")
        authorize(fresh)
        current.access.repo.audit(
            fresh,
            "registry.summary_requested"
            if previous is None
            else "registry.summary_completed",
            "community_module",
            module,
        )
        return snapshot

    return current.transaction(actor, "registry.manage", checked)
