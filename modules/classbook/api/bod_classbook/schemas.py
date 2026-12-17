"""Explicit request/response DTOs; ORM tables never serve as inputs."""

from datetime import datetime
from typing import Literal
from uuid import UUID

from bod_core.domain.schemas import DomainInput, DomainRead
from pydantic import Field, StrictBool, StrictInt


class ClassbookEntriesCreate(DomainInput):
    lesson_occurrence_id: UUID | None = Field(default=None)
    extra_lesson_id: UUID | None = Field(default=None)
    group_id: UUID = Field(default=...)
    subject_id: UUID = Field(default=...)
    actual_teacher_id: UUID = Field(default=...)
    actual_room_id: UUID | None = Field(default=None)
    starts_at: datetime = Field(default=...)
    ends_at: datetime = Field(default=...)
    topic: str | None = Field(default=None)
    note: str | None = Field(default=None)


class ClassbookEntriesPatch(DomainInput):
    actual_teacher_id: UUID | None = Field(default=None)
    actual_room_id: UUID | None = Field(default=None)
    topic: str | None = Field(default=None)
    note: str | None = Field(default=None)
    expected_updated_at: datetime | None = None
    correction_reason: str | None = Field(default=None, min_length=1, max_length=10000)


class ClassbookEntriesRead(DomainRead):
    timezone: str
    id: UUID
    lesson_occurrence_id: UUID | None
    extra_lesson_id: UUID | None = None
    group_id: UUID
    subject_id: UUID
    actual_teacher_id: UUID
    actual_room_id: UUID | None
    starts_at: datetime
    ends_at: datetime
    topic: str | None
    note: str | None
    status: Literal["draft", "signed"]
    signed_by: UUID | None
    signed_at: datetime | None
    created_by: UUID
    updated_by: UUID
    created_at: datetime
    updated_at: datetime


class LessonSummary(ClassbookEntriesRead):
    group_name: str
    subject_code: str
    subject_name: str


class ClassbookParticipantsCreate(DomainInput):
    classbook_entry_id: UUID = Field(default=...)
    student_id: UUID = Field(default=...)


class ClassbookParticipantsPatch(DomainInput):
    pass


class ClassbookParticipantsRead(DomainRead):
    classbook_entry_id: UUID
    student_id: UUID


class AttendanceRecordsCreate(DomainInput):
    classbook_entry_id: UUID = Field(default=...)
    student_id: UUID = Field(default=...)
    status: Literal["present", "absent", "late", "released_early"] = Field(default=...)
    late_minutes: StrictInt | None = Field(default=None)
    missed_minutes: StrictInt | None = Field(default=None)
    note: str | None = Field(default=None)


class AttendanceRecordsPatch(DomainInput):
    status: Literal["present", "absent", "late", "released_early"] | None = Field(
        default=None
    )
    late_minutes: StrictInt | None = Field(default=None)
    missed_minutes: StrictInt | None = Field(default=None)
    note: str | None = Field(default=None)


class AttendanceRecordsRead(DomainRead):
    id: UUID
    classbook_entry_id: UUID
    student_id: UUID
    status: Literal["present", "absent", "late", "released_early"]
    late_minutes: StrictInt | None
    missed_minutes: StrictInt | None
    is_excused: StrictBool
    excuse_reason: str | None
    excused_by: UUID | None
    excused_at: datetime | None
    unexcused_by: UUID | None
    unexcused_at: datetime | None
    note: str | None
    recorded_by: UUID
    recorded_at: datetime
    updated_at: datetime


class OwnAttendanceRead(AttendanceRecordsRead):
    deadline_policy_id: UUID | None = None
    deadline_at: datetime | None = None
    deadline_passed: bool = False
    decision_required: bool = False
    submission_at: datetime | None = None
    submission_time_source: Literal["item", "notice"] | None = None
    submitted_after_deadline: bool | None = Field(
        default=None,
        description="Null znamená chybějící pravidlo, žádost nebo doložitelný čas.",
    )


class AbsenceExcuseRequestsCreate(DomainInput):
    student_id: UUID = Field(default=...)
    requested_by: UUID = Field(default=...)
    reason: str = Field(default=..., min_length=1)
    status: Literal["open", "closed", "withdrawn"] = Field(default="open")


class AbsenceExcuseRequestsPatch(DomainInput):
    reason: str | None = Field(default=None, min_length=1)


class AbsenceExcuseRequestsRead(DomainRead):
    announced_from: datetime | None
    announced_to: datetime | None
    id: UUID
    student_id: UUID
    requested_by: UUID
    reason: str | None
    status: Literal["open", "closed", "withdrawn"]
    created_at: datetime
    updated_at: datetime
    closed_at: datetime | None


class AbsenceExcuseItemsCreate(DomainInput):
    request_id: UUID = Field(default=...)
    attendance_record_id: UUID = Field(default=...)
    decision_note: str | None = Field(default=None)


class AbsenceExcuseItemsPatch(DomainInput):
    decision_note: str | None = Field(default=None)


class AbsenceExcuseItemsRead(DomainRead):
    request_id: UUID
    attendance_record_id: UUID
    submitted_at: datetime | None = None
    decision: Literal["pending", "approved", "rejected"]
    decision_note: str | None
    decided_by: UUID | None
    decided_at: datetime | None


class LessonStudent(DomainRead):
    student_id: UUID
    name: str
    attendance: AttendanceRecordsRead | None


class LessonDetail(DomainRead):
    lesson: LessonSummary
    participants: list[LessonStudent]


class ExcuseItemDetail(DomainRead):
    item: AbsenceExcuseItemsRead
    attendance: AttendanceRecordsRead
    lesson_id: UUID
    starts_at: datetime
    ends_at: datetime
    subject_name: str
    can_decide: bool


class ExcuseDetail(AbsenceExcuseRequestsRead):
    can_close_notice: bool
    close_notice_blockers: list[str]
    student_name: str
    items: list[ExcuseItemDetail]
    can_view_reason: bool = True


class ExcuseInboxRead(AbsenceExcuseRequestsRead):
    student_name: str
    pending_count: int = Field(ge=0)
    starts_at: datetime
    ends_at: datetime
    can_view_reason: bool = True


class ChildRead(DomainRead):
    student_id: UUID
    name: str


class AttendanceReviewRead(AttendanceRecordsRead):
    student_name: str
    group_id: UUID
    group_name: str
    subject_name: str
    starts_at: datetime
    ends_at: datetime
    excuse_state: Literal["unresolved", "pending", "rejected", "excused", "unexcused"]
    request_id: UUID | None
    can_decide: bool = False
    can_view_reason: bool = True
    deadline_policy_id: UUID | None = None
    deadline_at: datetime | None = None
    reminder_at: datetime | None = None
    escalation_at: datetime | None = None
    deadline_passed: bool = Field(
        default=False,
        description="Nevyřešená absence bez čekající žádosti je po lhůtě.",
    )
    reminder_due: bool = Field(
        default=False,
        description="Podklad pro připomenutí; oznámení se samo neodesílá.",
    )
    escalation_due: bool = Field(
        default=False,
        description="Podklad pro eskalaci; absence se automaticky nemění.",
    )
    decision_required: bool = Field(
        default=False,
        description="Existuje otevřená žádost čekající na rozhodnutí.",
    )
    submission_at: datetime | None = None
    submission_time_source: Literal["item", "notice"] | None = None
    submitted_after_deadline: bool | None = Field(
        default=None,
        description="Null znamená chybějící pravidlo, žádost nebo doložitelný čas.",
    )


class AttendanceResolutionRecord(DomainInput):
    id: UUID
    expected_updated_at: datetime


class AttendanceResolutionBatch(DomainInput):
    command_id: UUID | None = None
    records: list[AttendanceResolutionRecord] = Field(min_length=1, max_length=100)
    resolution: Literal["excused", "unexcused", "unresolved"]
    reason: str = Field(min_length=1, max_length=10000)
