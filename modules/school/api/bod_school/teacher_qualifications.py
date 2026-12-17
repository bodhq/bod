from datetime import date, datetime
from typing import Any, Literal
from uuid import UUID

from bod_core.domain.schemas import DomainRead
from bod_core.domain.workflows import record_revision
from bod_core.operations.schemas import RevisionCommand
from pydantic import Field, StrictBool

from .service import SchoolDomainService


class QualificationWrite(RevisionCommand):
    status: Literal["qualified", "not_qualified"]
    valid_from: date
    valid_to: date | None = None
    source: str = Field(min_length=1, max_length=1000)
    close_previous: StrictBool = False


class QualificationRemove(RevisionCommand):
    valid_from: date | None = None


class QualificationRead(DomainRead):
    teacher_id: UUID
    subject_id: UUID
    status: Literal["qualified", "not_qualified", "unknown"]
    valid_from: date | None = None
    valid_to: date | None = None
    source: str | None = None
    updated_at: datetime | None = None
    updated_by: UUID | None = None
    revision: str


def pair_state(
    current: SchoolDomainService, teacher_id: UUID, subject_id: UUID
) -> dict[str, Any]:
    rows = sorted(
        current.repo.rows(
            "teacher_subject_qualifications",
            teacher_id=teacher_id,
            subject_id=subject_id,
        ),
        key=lambda row: row["valid_from"],
    )
    return {"teacher_id": teacher_id, "subject_id": subject_id, "intervals": rows}


def view(
    current: SchoolDomainService,
    teacher_id: UUID,
    subject_id: UUID,
    on_date: date | None = None,
) -> dict[str, Any]:
    state = pair_state(current, teacher_id, subject_id)
    rows = [
        r
        for r in state["intervals"]
        if on_date is None or r["valid_from"] <= on_date < (r["valid_to"] or date.max)
    ]
    row = rows[-1] if rows else {"teacher_id": teacher_id, "subject_id": subject_id}
    return row | {
        "status": row.get("status", "unknown"),
        "revision": record_revision(state),
    }
