from datetime import date, datetime
from typing import Literal
from uuid import UUID

from bod_core.domain.schemas import DomainRead
from pydantic import Field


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


class CompletenessClassChoice(DomainRead):
    class_id: UUID
    class_name: str
    school_year_id: UUID
    school_year_name: str
    date_from: date
    date_to: date
