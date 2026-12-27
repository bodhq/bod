"""Souhrn aktuálních vět matriky pro důvěryhodné školní moduly."""

from dataclasses import dataclass
from datetime import date

from bod_core.access.service import AccessContext
from bod_core.domain.service import require
from bod_core.domain.workflows import service
from sqlalchemy import and_, distinct, func, or_, select
from sqlmodel import Session

from .models import RegistryReportingRecord


@dataclass(frozen=True)
class RecordSummary:
    institution: str
    izo: str
    school_part: str | None
    records: int
    students: int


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
        correction = records.alias("correction")
        # oprava muze presunout vetu mimo cast skoly i mimo sledovane obdobi
        active = and_(
            records.c.institution_id == schools.c.id,
            records.c.profile_id == profile,
            records.c.effective_from <= end,
            or_(records.c.effective_to.is_(None), records.c.effective_to >= start),
            ~select(correction.c.id)
            .where(correction.c.previous_id == records.c.id)
            .exists(),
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
