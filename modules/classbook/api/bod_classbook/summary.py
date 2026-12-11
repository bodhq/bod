from collections import defaultdict
from datetime import date, datetime, timedelta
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
from bod_core.users.models import utcnow
from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import and_, or_, select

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
    scope: Literal["authorized_signed_entries_with_participant"] = Field(
        default="authorized_signed_entries_with_participant",
        description=(
            "Pouze oprávněné podepsané zápisy, v nichž je žák evidován jako "
            "účastník. Nezahrnuje chybějící zápisy ani chybějící účastníky."
        ),
    )
    checked_lessons: int
    recorded_attendance_count: int
    missing_attendance_count: int
    recorded_scope_complete: bool = Field(
        description=(
            "Zda má tento žák v zahrnutých zápisech zapsanou docházku; "
            "neznamená úplnost výuky mimo tento rozsah."
        )
    )
    groups: list[AbsenceSummaryRow]
    total_groups: int
    offset: int
    limit: int


class CompletenessIssue(DomainRead):
    code: Literal[
        "unsigned_entry",
        "missing_attendance",
        "unresolved_absence",
        "unlinked_lesson",
        "missing_participant",
        "unlinked_extra_lesson",
    ]
    classbook_entry_id: UUID | None = None
    lesson_occurrence_id: UUID | None
    starts_at: datetime
    student_id: UUID | None = None
    attendance_record_id: UUID | None = None
    timetable_entry_id: UUID | None = None
    extra_lesson_id: UUID | None = None
    scheduled_date: date | None = None


class ClassbookCompleteness(DomainRead):
    class_id: UUID
    date_from: date
    date_to: date
    checked_entries: int
    checked_participants: int
    unsigned_entries: int
    missing_attendance: int
    unresolved_absences: int
    checked_scheduled_lessons: int
    unlinked_lessons: int
    checked_extra_lessons: int
    unlinked_extra_lessons: int
    missing_participants: int
    scope: Literal["scheduled_and_recorded_entries"] = Field(
        default="scheduled_and_recorded_entries",
        description=(
            "Docházka zahrnuje evidované účastníky existujících zápisů. "
            "Chybějící účastníci se zjišťují podle nyní evidovaného členství "
            "k datu výuky. Mimořádná výuka se posuzuje podle výslovné vazby; "
            "samostatný zápis bez vazby nelze automaticky přiřadit k hodině."
        ),
    )
    issues: list[CompletenessIssue]
    total_issues: int
    offset: int
    limit: int


@router.get("/completeness", response_model=ClassbookCompleteness)
def completeness(
    class_id: UUID,
    date_from: date,
    date_to: date,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
) -> object:
    """Check completed lessons and recorded attendance; the period end is exclusive."""
    from bod_core.operations.configuration import school_zone
    from bod_school.repository import RosterSnapshot, active_on
    from bod_timetable.repository import resolved_lessons

    from .repository import ClassbookRepository

    current = ClassbookDomainService(session, RESOURCES[0])
    permission = (
        "classbook.manage"
        if "classbook.manage" in actor.permissions
        else "attendance.excuse"
    )

    def read(fresh: AccessContext) -> ClassbookCompleteness:
        group_class = current.repo.one("classes", id=class_id)
        authorize(
            "classbook.manage" in fresh.permissions
            or fresh.context_type == "teacher"
            and group_class["class_teacher_id"] == fresh.user.id,
            "Přehled je určen třídnímu učiteli nebo správci třídnice.",
        )
        require(
            date_from < date_to <= date_from + timedelta(days=366),
            "Přehled může pokrývat nejvýše jeden rok.",
            reason="classbook_completeness_range_invalid",
        )
        repo = ClassbookRepository(session)
        entries = repo.table("classbook_entries")
        groups = repo.table("teaching_groups")
        participants = repo.table("classbook_participants")
        enrollments = repo.table("class_enrollments")
        attendance = repo.table("attendance_records")
        day = repo.local_day(entries.c.starts_at)
        query = (
            select(
                entries.c.id,
                entries.c.lesson_occurrence_id,
                entries.c.starts_at,
                entries.c.status.label("entry_status"),
                enrollments.c.student_id,
                attendance.c.id.label("attendance_id"),
                attendance.c.status.label("attendance_status"),
                attendance.c.is_excused,
                attendance.c.unexcused_at,
            )
            .select_from(
                entries.join(groups, groups.c.id == entries.c.group_id)
                .outerjoin(
                    participants, participants.c.classbook_entry_id == entries.c.id
                )
                .outerjoin(
                    enrollments,
                    and_(
                        enrollments.c.student_id == participants.c.student_id,
                        enrollments.c.class_id == class_id,
                        enrollments.c.valid_from <= day,
                        or_(
                            enrollments.c.valid_to.is_(None),
                            day < enrollments.c.valid_to,
                        ),
                    ),
                )
                .outerjoin(
                    attendance,
                    and_(
                        attendance.c.classbook_entry_id == entries.c.id,
                        attendance.c.student_id == enrollments.c.student_id,
                    ),
                )
            )
            .where(
                groups.c.school_year_id == group_class["school_year_id"],
                entries.c.ends_at <= utcnow(),
                or_(
                    groups.c.source_class_id == class_id, enrollments.c.id.is_not(None)
                ),
            )
        )
        query = repo.filter_dates(query, entries, date_from, date_to)
        issues: list[CompletenessIssue] = []
        seen_entries: set[UUID] = set()
        seen_participants: set[tuple[UUID, UUID]] = set()
        for row in session.execute(
            query.order_by(entries.c.starts_at, entries.c.id, enrollments.c.student_id)
        ).mappings():
            entry_id = row["id"]
            common = {
                "classbook_entry_id": entry_id,
                "lesson_occurrence_id": row["lesson_occurrence_id"],
                "starts_at": row["starts_at"],
            }
            if entry_id not in seen_entries:
                seen_entries.add(entry_id)
                if row["entry_status"] != "signed":
                    issues.append(CompletenessIssue(code="unsigned_entry", **common))
            student = row["student_id"]
            if student is None or (entry_id, student) in seen_participants:
                continue
            seen_participants.add((entry_id, student))
            if row["attendance_id"] is None:
                issues.append(
                    CompletenessIssue(
                        code="missing_attendance", student_id=student, **common
                    )
                )
            elif (
                row["attendance_status"] != "present"
                and not row["is_excused"]
                and row["unexcused_at"] is None
            ):
                issues.append(
                    CompletenessIssue(
                        code="unresolved_absence",
                        student_id=student,
                        attendance_record_id=row["attendance_id"],
                        **common,
                    )
                )
        group_rows = {row["id"]: row for row in repo.rows("teaching_groups")}
        class_enrollments = repo.rows("class_enrollments", class_id=class_id)
        plans = {
            row["id"]
            for row in repo.rows(
                "teaching_plans", school_year_id=group_class["school_year_id"]
            )
        }
        versions = [
            row
            for row in repo.rows("timetable_versions")
            if row["teaching_plan_id"] in plans
            and row["status"] in {"published", "archived"}
            and not row.get("is_fully_replaced", False)
        ]
        planned = []
        for lesson in resolved_lessons(
            repo, versions, date_from=date_from, date_to=date_to
        ):
            group = group_rows[lesson["group_id"]]
            lesson_day = lesson["starts_at"].date()
            enrolled = {
                row["student_id"]
                for row in class_enrollments
                if active_on(row, lesson_day)
            }
            if (
                group["school_year_id"] == group_class["school_year_id"]
                and instant(lesson["ends_at"]) <= utcnow()
                and (
                    group["source_class_id"] == class_id
                    or bool(enrolled & lesson["students"])
                )
            ):
                planned.append(lesson)
        occurrence_ids = {
            row["lesson_occurrence_id"]
            for row in planned
            if row["lesson_occurrence_id"]
        }
        linked_rows = {
            row.lesson_occurrence_id: row
            for row in session.execute(
                select(
                    entries.c.id, entries.c.lesson_occurrence_id, entries.c.status
                ).where(entries.c.lesson_occurrence_id.in_(occurrence_ids))
            )
        }
        recorded_participants: dict[UUID, set[UUID]] = defaultdict(set)
        for participant in session.execute(
            select(participants.c.classbook_entry_id, participants.c.student_id).where(
                participants.c.classbook_entry_id.in_(
                    {row.id for row in linked_rows.values()}
                )
            )
        ):
            recorded_participants[participant.classbook_entry_id].add(
                participant.student_id
            )
        for lesson in planned:
            entry = linked_rows.get(lesson["lesson_occurrence_id"])
            if entry is None:
                issues.append(
                    CompletenessIssue(
                        code="unlinked_lesson",
                        lesson_occurrence_id=lesson["lesson_occurrence_id"],
                        timetable_entry_id=lesson["timetable_entry_id"],
                        scheduled_date=lesson["scheduled_date"],
                        starts_at=lesson["starts_at"],
                    )
                )
                continue
            entry_id = entry.id
            if entry_id not in seen_entries:
                seen_entries.add(entry_id)
                if entry.status != "signed":
                    issues.append(
                        CompletenessIssue(
                            code="unsigned_entry",
                            classbook_entry_id=entry_id,
                            lesson_occurrence_id=lesson["lesson_occurrence_id"],
                            starts_at=lesson["starts_at"],
                        )
                    )
            lesson_day = lesson["starts_at"].date()
            expected = lesson["students"] & {
                row["student_id"]
                for row in class_enrollments
                if active_on(row, lesson_day)
            }
            for student_id in sorted(
                expected - recorded_participants[entry_id], key=str
            ):
                issues.append(
                    CompletenessIssue(
                        code="missing_participant",
                        classbook_entry_id=entry_id,
                        lesson_occurrence_id=lesson["lesson_occurrence_id"],
                        timetable_entry_id=lesson["timetable_entry_id"],
                        scheduled_date=lesson["scheduled_date"],
                        starts_at=lesson["starts_at"],
                        student_id=student_id,
                    )
                )
        zone = school_zone(repo)
        roster = RosterSnapshot(repo)
        extra_lessons = []
        for extra in repo.rows(
            "timetable_extra_lessons",
            school_year_id=group_class["school_year_id"],
            status="published",
        ):
            local_day = instant(extra["starts_at"]).astimezone(zone).date()
            enrolled = {
                row["student_id"]
                for row in class_enrollments
                if active_on(row, local_day)
            }
            group = group_rows[extra["group_id"]]
            if (
                date_from <= local_day < date_to
                and instant(extra["ends_at"]) <= utcnow()
                and (
                    group["source_class_id"] == class_id
                    or bool(enrolled & roster.students(extra["group_id"], local_day))
                )
            ):
                extra_lessons.append(extra)
        extra_ids = {row["id"] for row in extra_lessons}
        linked_extra = {
            row.extra_lesson_id: row
            for row in session.execute(
                select(entries.c.id, entries.c.extra_lesson_id, entries.c.status).where(
                    entries.c.extra_lesson_id.in_(extra_ids)
                )
            )
        }
        for participant in session.execute(
            select(participants.c.classbook_entry_id, participants.c.student_id).where(
                participants.c.classbook_entry_id.in_(
                    {row.id for row in linked_extra.values()}
                )
            )
        ):
            recorded_participants[participant.classbook_entry_id].add(
                participant.student_id
            )
        for extra in extra_lessons:
            entry = linked_extra.get(extra["id"])
            if entry is None:
                issues.append(
                    CompletenessIssue(
                        code="unlinked_extra_lesson",
                        lesson_occurrence_id=None,
                        extra_lesson_id=extra["id"],
                        starts_at=extra["starts_at"],
                    )
                )
                continue
            if entry.id not in seen_entries:
                seen_entries.add(entry.id)
                if entry.status != "signed":
                    issues.append(
                        CompletenessIssue(
                            code="unsigned_entry",
                            classbook_entry_id=entry.id,
                            lesson_occurrence_id=None,
                            extra_lesson_id=extra["id"],
                            starts_at=extra["starts_at"],
                        )
                    )
            local_day = instant(extra["starts_at"]).astimezone(zone).date()
            expected = roster.students(extra["group_id"], local_day) & {
                row["student_id"]
                for row in class_enrollments
                if active_on(row, local_day)
            }
            for student_id in sorted(
                expected - recorded_participants[entry.id], key=str
            ):
                issues.append(
                    CompletenessIssue(
                        code="missing_participant",
                        classbook_entry_id=entry.id,
                        lesson_occurrence_id=None,
                        extra_lesson_id=extra["id"],
                        starts_at=extra["starts_at"],
                        student_id=student_id,
                    )
                )
        issues.sort(
            key=lambda i: (
                instant(i.starts_at),
                i.code,
                str(i.classbook_entry_id or i.timetable_entry_id or i.extra_lesson_id),
                str(i.student_id or ""),
                str(i.scheduled_date or ""),
            )
        )
        return ClassbookCompleteness(
            class_id=class_id,
            date_from=date_from,
            date_to=date_to,
            checked_entries=len(seen_entries),
            checked_participants=len(seen_participants),
            unsigned_entries=sum(i.code == "unsigned_entry" for i in issues),
            missing_attendance=sum(i.code == "missing_attendance" for i in issues),
            unresolved_absences=sum(i.code == "unresolved_absence" for i in issues),
            checked_scheduled_lessons=len(planned),
            unlinked_lessons=sum(i.code == "unlinked_lesson" for i in issues),
            checked_extra_lessons=len(extra_lessons),
            unlinked_extra_lessons=sum(
                i.code == "unlinked_extra_lesson" for i in issues
            ),
            missing_participants=sum(i.code == "missing_participant" for i in issues),
            total_issues=len(issues),
            issues=issues[offset : offset + limit],
            offset=offset,
            limit=limit,
        )

    return current.transaction(actor, permission, read)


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
        checked_lessons = sum(row.lesson_count for row in rows)
        missing_attendance_count = sum(row.missing_attendance_count for row in rows)
        return AbsenceSummary(
            student_id=student_id,
            date_from=date_from,
            date_to=date_to,
            checked_lessons=checked_lessons,
            recorded_attendance_count=checked_lessons - missing_attendance_count,
            missing_attendance_count=missing_attendance_count,
            recorded_scope_complete=missing_attendance_count == 0,
            groups=rows[offset : offset + limit],
            total_groups=len(rows),
            offset=offset,
            limit=limit,
        )

    return current.transaction(actor, permission, read)
