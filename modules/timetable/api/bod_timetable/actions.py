from datetime import date, datetime, time
from typing import Any, Literal
from uuid import UUID

from bod_core.domain.schemas import DomainInput, DomainRead
from bod_school.bulk_enrollment import EnrollmentImpactRequest
from pydantic import Field

from .lesson_classes import ScheduleClass
from .resources import RESOURCES
from .schemas import (
    LessonChangesCreate,
    TeachingCycleStepsRead,
    TeachingCycleWeeksRead,
    TeachingPlanCalendarWeeksRead,
    TimeSlotsRead,
    TimetableEntriesRead,
    TimetableVersionsRead,
)
from .service import TimetableService


class CloseVersion(DomainInput):
    valid_to: date


class CloneVersion(DomainInput):
    name: str = Field(min_length=1, max_length=150)
    plan_name: str = Field(min_length=1, max_length=150)


class EnrollmentTeachingImpactRequest(EnrollmentImpactRequest):
    date_from: date
    date_to: date


class EnrollmentTeachingImpactItem(DomainRead):
    change_type: Literal["modified"] | None = None
    original_teacher_id: UUID
    teacher_id: UUID
    replacement_teacher_id: UUID | None = None
    change_id: UUID | None = None
    timetable_entry_id: UUID
    lesson_occurrence_id: UUID | None
    scheduled_date: date
    starts_at: datetime
    ends_at: datetime
    group_id: UUID
    group_name: str
    subject_id: UUID
    subject_name: str
    leaving_student_ids: list[UUID]
    joining_student_ids: list[UUID]


class EnrollmentTeachingImpactRead(DomainRead):
    affected_group_ids: list[UUID]
    substitution_count: int
    blocking_reasons: list[str]
    warnings: list[str]
    preview_revision: str
    preview_confirmation_available: bool
    teaching_revision: str = Field(
        description=(
            "Otisk rozvrhu pro tento náhled; potvrzení přesunu jej "
            "samostatně neověřuje."
        )
    )
    date_from: date
    date_to: date
    coverage_complete: bool = Field(
        description="Zda publikované nebo archivované verze pokrývají celé období."
    )
    total: int
    offset: int
    limit: int
    lessons: list[EnrollmentTeachingImpactItem]


class ScheduleLesson(DomainRead):
    timetable_entry_id: UUID
    lesson_occurrence_id: UUID | None
    timetable_version_id: UUID
    scheduled_date: date
    group_id: UUID
    subject_id: UUID
    teacher_id: UUID
    room_id: UUID | None
    starts_at: datetime
    ends_at: datetime
    group_name: str
    classes: list[ScheduleClass] = Field(default_factory=list)
    group_source_class_id: UUID | None = None
    subject_code: str
    subject_name: str
    teacher_name: str
    room_code: str | None
    room_name: str | None
    change_type: Literal["modified", "cancelled"] | None
    original_teacher_id: UUID
    original_teacher_name: str | None = None
    original_room_id: UUID | None
    original_room_name: str | None = None
    original_starts_at: datetime
    original_ends_at: datetime
    unresolved_reasons: list[Literal["teacher_unavailable", "room_unavailable"]]


class ScheduleBellSchedule(DomainRead):
    timetable_version_id: UUID
    time_slots: list[TimeSlotsRead]


class TemplateEntry(TimetableEntriesRead):
    group_id: UUID
    group_name: str
    group_source_class_id: UUID | None
    group_division_id: UUID | None
    subject_id: UUID
    subject_code: str
    subject_name: str
    teacher_id: UUID
    teacher_name: str
    room_code: str | None
    room_name: str | None
    visible_dates: list[date]


class PublishedTemplate(DomainRead):
    version: TimetableVersionsRead
    timezone: str
    cycle_anchor_monday: date
    cycle_weeks: list[TeachingCycleWeeksRead]
    cycle_steps: list[TeachingCycleStepsRead]
    calendar_weeks: list[TeachingPlanCalendarWeeksRead]
    time_slots: list[TimeSlotsRead]
    entries: list[TemplateEntry]


class LunchInterval(DomainRead):
    timetable_version_id: UUID
    group_id: UUID | None
    group_name: str | None
    class_id: UUID | None
    class_name: str | None
    teacher_id: UUID | None = None
    teacher_name: str | None = None
    date: date
    timezone: str
    preference_id: UUID | None
    status: Literal["found", "missing", "disabled", "invalid"]
    starts_at: time | None
    ends_at: time | None


class RetiredLessonRead(DomainRead):
    lesson_occurrence_id: UUID
    timetable_entry_id: UUID
    timetable_version_id: UUID
    replacement_version_id: UUID
    scheduled_date: date
    starts_at: datetime
    ends_at: datetime
    group_id: UUID
    group_name: str
    subject_id: UUID
    subject_name: str
    teacher_id: UUID
    teacher_name: str
    room_id: UUID | None
    room_name: str | None
    change_type: Literal["modified", "cancelled"] | None
    retired_at: datetime


class BatchLessonChanges(DomainInput):
    changes: list[LessonChangesCreate] = Field(min_length=1, max_length=100)


class SubstitutionWorkItem(DomainRead):
    lesson: ScheduleLesson
    allowed_actions: list[Literal["materialize", "recommend", "change"]]


class SubstitutionUnavailability(DomainRead):
    id: UUID
    kind: Literal["teacher", "room"]
    resource_id: UUID
    resource_name: str
    starts_at: datetime
    ends_at: datetime


class SubstitutionExtraWorkItem(DomainRead):
    id: UUID
    starts_at: datetime
    ends_at: datetime
    group_id: UUID
    group_name: str
    subject_id: UUID
    subject_name: str
    teacher_id: UUID
    teacher_name: str
    room_id: UUID | None
    room_name: str | None
    unresolved_reasons: list[Literal["teacher_unavailable", "room_unavailable"]]
    allowed_actions: list[Literal["review"]]


class SubstitutionWorkSummary(DomainRead):
    date_from: date
    date_to: date
    offset: int
    limit: int
    total_lessons: int
    lessons: list[SubstitutionWorkItem]
    total_extra_lessons: int
    extra_lessons: list[SubstitutionExtraWorkItem]
    total_unavailability: int
    unavailability: list[SubstitutionUnavailability]


def service(session: Any, name: str) -> TimetableService:
    return TimetableService(session, next(r for r in RESOURCES if r.name == name))
