from collections import defaultdict
from datetime import date, timedelta
from typing import Any, Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainRead
from bod_core.domain.services import authorize, instant, require
from fastapi import APIRouter, Depends, Query
from sqlalchemy import select

from .domain_service import ClassbookDomainService
from .resources import RESOURCES

router = APIRouter(
    prefix="/classbook",
    tags=["attendance summaries"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class AbsenceSummaryRow(DomainRead):
    day: date | None = None
    subject_id: UUID | None = None
    subject_name: str | None = None
    lesson_count: int = 0
    scheduled_minutes: int = 0
    recorded_minutes: int = 0
    absent_minutes: int = 0
    excused_minutes: int = 0
    unexcused_minutes: int = 0
    unresolved_minutes: int = 0
    missing_attendance_count: int = 0


class AbsenceSummary(DomainRead):
    student_id: UUID
    date_from: date
    date_to: date
    calculation_version: str = "attendance-minutes-1"
    groups: list[AbsenceSummaryRow]
    total_groups: int
    offset: int
    limit: int


@router.get("/attendance-summary", response_model=AbsenceSummary)
def summary(
    student_id: UUID,
    date_from: date,
    date_to: date,
    actor: CurrentContextDep,
    session: SessionDep,
    group_by: Literal["day", "subject"] = "day",
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = ClassbookDomainService(session, RESOURCES[0])
    permission = (
        "classbook.manage"
        if "classbook.manage" in actor.permissions
        else "classbook.read"
    )

    def read(fresh: AccessContext) -> AbsenceSummary:
        authorize(
            "classbook.manage" in fresh.permissions
            or current.owns_student(fresh, student_id),
            "Souhrn je určen žákovi nebo propojenému rodiči.",
        )
        require(
            date_from < date_to <= date_from + timedelta(days=366),
            "Souhrn může pokrývat nejvýše rok.",
        )
        lessons = current.repo.table("classbook_entries")
        participants = current.repo.table("classbook_participants")
        attendance = current.repo.table("attendance_records")
        subjects = current.repo.table("subjects")
        query = (
            select(
                lessons.c.id,
                lessons.c.subject_id,
                subjects.c.name.label("subject_name"),
                lessons.c.starts_at,
                lessons.c.ends_at,
                lessons.c.timezone,
                attendance.c.id.label("attendance_id"),
                attendance.c.status,
                attendance.c.missed_minutes,
                attendance.c.late_minutes,
                attendance.c.is_excused,
                attendance.c.unexcused_at,
            )
            .select_from(
                lessons.join(
                    participants, participants.c.classbook_entry_id == lessons.c.id
                )
                .join(subjects, subjects.c.id == lessons.c.subject_id)
                .outerjoin(
                    attendance,
                    (attendance.c.classbook_entry_id == lessons.c.id)
                    & (attendance.c.student_id == participants.c.student_id),
                )
            )
            .where(
                participants.c.student_id == student_id, lessons.c.status == "signed"
            )
        )
        from .repository import ClassbookRepository

        if "classbook.manage" not in fresh.permissions:
            query = query.where(
                ClassbookRepository(session).student_record_scope(
                    fresh, participants.c.student_id, lessons
                )
            )
        query = ClassbookRepository(session).filter_dates(
            query, lessons, date_from, date_to
        )
        grouped: dict[Any, dict[str, Any]] = defaultdict(
            lambda: {
                "lesson_count": 0,
                "scheduled_minutes": 0,
                "recorded_minutes": 0,
                "absent_minutes": 0,
                "excused_minutes": 0,
                "unexcused_minutes": 0,
                "unresolved_minutes": 0,
                "missing_attendance_count": 0,
            }
        )
        for row in session.execute(query).mappings():
            day = instant(row["starts_at"]).astimezone(ZoneInfo(row["timezone"])).date()
            if not date_from <= day < date_to:
                continue
            key = day if group_by == "day" else row["subject_id"]
            data = grouped[key]
            data.update(
                {"day": day}
                if group_by == "day"
                else {
                    "subject_id": row["subject_id"],
                    "subject_name": row["subject_name"],
                }
            )
            duration = int(
                (instant(row["ends_at"]) - instant(row["starts_at"])).total_seconds()
                // 60
            )
            data["lesson_count"] += 1
            data["scheduled_minutes"] += duration
            if row["attendance_id"] is None:
                data["missing_attendance_count"] += 1
                continue
            data["recorded_minutes"] += duration
            missed = (
                0
                if row["status"] == "present"
                else row["missed_minutes"]
                if row["missed_minutes"] is not None
                else row["late_minutes"]
                if row["status"] == "late"
                else duration
                if row["status"] == "absent"
                else 0
            )
            data["absent_minutes"] += missed
            resolution = (
                "excused_minutes"
                if row["is_excused"]
                else "unexcused_minutes"
                if row["unexcused_at"]
                else "unresolved_minutes"
            )
            data[resolution] += missed
        rows = [
            AbsenceSummaryRow.model_validate(grouped[key])
            for key in sorted(grouped, key=str)
        ]
        return AbsenceSummary(
            student_id=student_id,
            date_from=date_from,
            date_to=date_to,
            groups=rows[offset : offset + limit],
            total_groups=len(rows),
            offset=offset,
            limit=limit,
        )

    return current.transaction(actor, permission, read)
