"""ORM tables for the checked-in schema/bod.dbml."""

from datetime import date, datetime
from typing import Any, ClassVar
from uuid import UUID, uuid4

from bod_core.users.models import utcnow
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    Date,
    DateTime,
    ForeignKeyConstraint,
    Index,
    Integer,
    PrimaryKeyConstraint,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlmodel import Field, SQLModel


class AbsenceDeadlinePolicy(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "classbook_absence_deadline_policies"
    __table_args__ = (
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        UniqueConstraint(
            "effective_from", "version", name="uq_absence_policy_date_version"
        ),
        CheckConstraint("version > 0", name="ck_absence_policy_version"),
        CheckConstraint(
            "submission_days BETWEEN 0 AND 365",
            name="ck_absence_policy_submission_days",
        ),
        CheckConstraint(
            "reminder_days_before BETWEEN 0 AND submission_days",
            name="ck_absence_policy_reminder",
        ),
        CheckConstraint(
            "escalation_days_after BETWEEN 0 AND 365",
            name="ck_absence_policy_escalation",
        ),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    effective_from: date = Field(sa_column=Column(Date, nullable=False))
    version: int = Field(
        default=1, sa_column=Column(Integer, nullable=False, server_default=text("1"))
    )
    enabled: bool = True
    timezone: str = Field(max_length=100)
    submission_days: int
    reminder_days_before: int | None = None
    escalation_days_after: int | None = None
    created_by: UUID
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class ClassTeacherDelegation(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "classbook_teacher_delegations"
    __table_args__ = (
        ForeignKeyConstraint(["class_id"], ["classes.id"]),
        ForeignKeyConstraint(["delegate_id"], ["persons.id"]),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        ForeignKeyConstraint(["revoked_by"], ["users.id"]),
        CheckConstraint("starts_at < ends_at", name="ck_classbook_delegation_interval"),
        CheckConstraint(
            "can_view_reason OR can_decide", name="ck_classbook_delegation_scope"
        ),
        CheckConstraint(
            "(revoked_at IS NULL AND revoked_by IS NULL) OR "
            "(revoked_at IS NOT NULL AND revoked_by IS NOT NULL)",
            name="ck_classbook_delegation_revocation",
        ),
        Index("ix_classbook_delegation_delegate_class", "delegate_id", "class_id"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    class_id: UUID
    delegate_id: UUID
    starts_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False)
    )
    ends_at: datetime = Field(sa_column=Column(DateTime(timezone=True), nullable=False))
    can_view_reason: bool
    can_decide: bool
    created_by: UUID
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
    revoked_by: UUID | None = None
    revoked_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )


class ClassbookEntries(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "classbook_entries"
    __table_args__ = (
        ForeignKeyConstraint(["lesson_occurrence_id"], ["lesson_occurrences.id"]),
        ForeignKeyConstraint(["extra_lesson_id"], ["timetable_extra_lessons.id"]),
        ForeignKeyConstraint(["group_id"], ["teaching_groups.id"]),
        ForeignKeyConstraint(["subject_id"], ["subjects.id"]),
        ForeignKeyConstraint(["actual_teacher_id"], ["persons.id"]),
        ForeignKeyConstraint(["actual_room_id"], ["rooms.id"]),
        ForeignKeyConstraint(["signed_by"], ["users.id"]),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        ForeignKeyConstraint(["updated_by"], ["users.id"]),
        Index("ix_classbook_entries_group_id_starts_at", "group_id", "starts_at"),
        Index(
            "ix_classbook_entries_actual_teacher_id_starts_at",
            "actual_teacher_id",
            "starts_at",
        ),
        Index("ix_classbook_entries_starts_at", "starts_at"),
        CheckConstraint(
            "lesson_occurrence_id IS NULL OR extra_lesson_id IS NULL",
            name="ck_classbook_entry_single_lesson_source",
        ),
        CheckConstraint("starts_at < ends_at", name="classbook_entries_interval_valid"),
        CheckConstraint(
            (
                "(status = 'draft' AND signed_by IS NULL AND signed_at IS NULL) "
                "OR (status = 'signed' AND signed_by IS NOT NULL AND signed_at IS"
                " NOT NULL AND topic IS NOT NULL AND length(btrim(topic)) > 0)"
            ),
            name="classbook_entries_signature_valid",
        ),
        CheckConstraint(
            "status IN ('draft', 'signed')", name="ck_classbook_entries_status"
        ),
    )
    id: UUID = Field(
        default_factory=uuid4,
        sa_column=Column(
            Uuid,
            nullable=False,
            primary_key=True,
            server_default=text("gen_random_uuid()"),
        ),
    )
    lesson_occurrence_id: UUID | None = Field(
        default=None, sa_column=Column(Uuid, nullable=True, unique=True)
    )
    extra_lesson_id: UUID | None = Field(
        default=None, sa_column=Column(Uuid, nullable=True, unique=True)
    )
    group_id: UUID = Field(sa_column=Column(Uuid, nullable=False))
    subject_id: UUID = Field(sa_column=Column(Uuid, nullable=False))
    actual_teacher_id: UUID = Field(sa_column=Column(Uuid, nullable=False))
    actual_room_id: UUID | None = Field(
        default=None, sa_column=Column(Uuid, nullable=True)
    )
    starts_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False)
    )
    ends_at: datetime = Field(sa_column=Column(DateTime(timezone=True), nullable=False))
    timezone: str = Field(
        default="Europe/Prague",
        max_length=100,
        sa_column_kwargs={"server_default": "Europe/Prague"},
    )
    topic: str | None = Field(default=None, sa_column=Column(Text, nullable=True))
    note: str | None = Field(default=None, sa_column=Column(Text, nullable=True))
    status: str = Field(
        default="draft",
        sa_column=Column(String(32), nullable=False, server_default=text("'draft'")),
    )
    signed_by: UUID | None = Field(default=None, sa_column=Column(Uuid, nullable=True))
    signed_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )
    created_by: UUID = Field(sa_column=Column(Uuid, nullable=False))
    updated_by: UUID = Field(sa_column=Column(Uuid, nullable=False))
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(
            DateTime(timezone=True), nullable=False, server_default=text("now()")
        ),
    )
    updated_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(
            DateTime(timezone=True), nullable=False, server_default=text("now()")
        ),
    )


class ClassbookParticipants(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "classbook_participants"
    __table_args__ = (
        ForeignKeyConstraint(["classbook_entry_id"], ["classbook_entries.id"]),
        ForeignKeyConstraint(["student_id"], ["persons.id"]),
        PrimaryKeyConstraint("classbook_entry_id", "student_id"),
        Index("ix_classbook_participants_student_id", "student_id"),
    )
    classbook_entry_id: UUID = Field(sa_column=Column(Uuid, nullable=False))
    student_id: UUID = Field(sa_column=Column(Uuid, nullable=False))


class AttendanceRecords(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "attendance_records"
    audit_fields: ClassVar[frozenset[str]] = frozenset(
        {
            "classbook_entry_id",
            "status",
            "late_minutes",
            "missed_minutes",
            "is_excused",
            "excused_at",
            "unexcused_at",
            "updated_at",
        }
    )
    __table_args__ = (
        ForeignKeyConstraint(
            ["classbook_entry_id", "student_id"],
            [
                "classbook_participants.classbook_entry_id",
                "classbook_participants.student_id",
            ],
        ),
        ForeignKeyConstraint(["excused_by"], ["users.id"]),
        ForeignKeyConstraint(["recorded_by"], ["users.id"]),
        UniqueConstraint("classbook_entry_id", "student_id"),
        Index("ix_attendance_records_student_id", "student_id"),
        CheckConstraint(
            "late_minutes IS NULL OR late_minutes >= 0",
            name="attendance_late_minutes_nonnegative",
        ),
        CheckConstraint(
            "missed_minutes IS NULL OR missed_minutes >= 0",
            name="attendance_missed_minutes_nonnegative",
        ),
        CheckConstraint(
            "status <> 'late' OR (late_minutes IS NOT NULL AND late_minutes > 0)",
            name="attendance_late_status_valid",
        ),
        CheckConstraint(
            "status = 'late' OR COALESCE(late_minutes, 0) = 0",
            name="attendance_nonlate_minutes_valid",
        ),
        CheckConstraint(
            "status <> 'present' OR COALESCE(missed_minutes, 0) = 0",
            name="attendance_present_minutes_valid",
        ),
        CheckConstraint(
            (
                "(is_excused AND status <> 'present' AND excused_by IS NOT NULL "
                "AND excused_at IS NOT NULL) OR (NOT is_excused AND excused_by IS"
                " NULL AND excused_at IS NULL)"
            ),
            name="attendance_excuse_valid",
        ),
        ForeignKeyConstraint(["unexcused_by"], ["users.id"]),
        CheckConstraint(
            "(unexcused_at IS NULL AND unexcused_by IS NULL) OR "
            "(unexcused_at IS NOT NULL AND unexcused_by IS NOT NULL "
            "AND NOT is_excused AND status <> 'present')",
            name="attendance_unexcused_valid",
        ),
        CheckConstraint(
            "status IN ('present', 'absent', 'late', 'released_early')",
            name="ck_attendance_records_status",
        ),
    )
    id: UUID = Field(
        default_factory=uuid4,
        sa_column=Column(
            Uuid,
            nullable=False,
            primary_key=True,
            server_default=text("gen_random_uuid()"),
        ),
    )
    classbook_entry_id: UUID = Field(sa_column=Column(Uuid, nullable=False))
    student_id: UUID = Field(sa_column=Column(Uuid, nullable=False))
    status: str = Field(sa_column=Column(String(32), nullable=False))
    late_minutes: int | None = Field(
        default=None, sa_column=Column(Integer, nullable=True)
    )
    missed_minutes: int | None = Field(
        default=None, sa_column=Column(Integer, nullable=True)
    )
    is_excused: bool = Field(
        default=False,
        sa_column=Column(Boolean, nullable=False, server_default=text("false")),
    )
    excuse_reason: str | None = Field(
        default=None, sa_column=Column(Text, nullable=True)
    )
    excused_by: UUID | None = Field(default=None, sa_column=Column(Uuid, nullable=True))
    excused_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )
    unexcused_by: UUID | None = Field(
        default=None, sa_column=Column(Uuid, nullable=True)
    )
    unexcused_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )
    note: str | None = Field(default=None, sa_column=Column(Text, nullable=True))
    recorded_by: UUID = Field(sa_column=Column(Uuid, nullable=False))
    recorded_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(
            DateTime(timezone=True), nullable=False, server_default=text("now()")
        ),
    )
    updated_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(
            DateTime(timezone=True), nullable=False, server_default=text("now()")
        ),
    )


class AbsenceExcuseRequests(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "absence_excuse_requests"
    audit_fields: ClassVar[frozenset[str]] = frozenset(
        {"id", "status", "updated_at", "closed_at"}
    )
    __table_args__ = (
        CheckConstraint(
            "(announced_from IS NULL AND announced_to IS NULL) OR "
            "(announced_from IS NOT NULL AND announced_to IS NOT NULL "
            "AND announced_from < announced_to)",
            name="excuse_notice_interval",
        ),
        ForeignKeyConstraint(["student_id"], ["persons.id"]),
        ForeignKeyConstraint(["requested_by"], ["users.id"]),
        Index(
            "ix_absence_excuse_requests_student_id_created_at",
            "student_id",
            "created_at",
        ),
        Index("ix_absence_excuse_requests_status", "status"),
        CheckConstraint(
            "length(btrim(reason)) > 0", name="excuse_requests_reason_nonempty"
        ),
        CheckConstraint(
            (
                "(status = 'open' AND closed_at IS NULL) OR (status <> 'open' AND"
                " closed_at IS NOT NULL)"
            ),
            name="excuse_requests_closure_valid",
        ),
        CheckConstraint(
            "status IN ('open', 'closed', 'withdrawn')",
            name="ck_absence_excuse_requests_status",
        ),
    )
    id: UUID = Field(
        default_factory=uuid4,
        sa_column=Column(
            Uuid,
            nullable=False,
            primary_key=True,
            server_default=text("gen_random_uuid()"),
        ),
    )
    student_id: UUID = Field(sa_column=Column(Uuid, nullable=False))
    requested_by: UUID = Field(sa_column=Column(Uuid, nullable=False))
    reason: str = Field(sa_column=Column(Text, nullable=False))
    announced_from: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True))
    )
    announced_to: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True))
    )
    status: str = Field(
        default="open",
        sa_column=Column(String(32), nullable=False, server_default=text("'open'")),
    )
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(
            DateTime(timezone=True), nullable=False, server_default=text("now()")
        ),
    )
    updated_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(
            DateTime(timezone=True), nullable=False, server_default=text("now()")
        ),
    )
    closed_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )


class AbsenceExcuseItems(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "absence_excuse_items"
    audit_fields: ClassVar[frozenset[str]] = frozenset(
        {"request_id", "attendance_record_id", "decision", "decided_at"}
    )
    __table_args__ = (
        ForeignKeyConstraint(["request_id"], ["absence_excuse_requests.id"]),
        ForeignKeyConstraint(["attendance_record_id"], ["attendance_records.id"]),
        ForeignKeyConstraint(["decided_by"], ["users.id"]),
        PrimaryKeyConstraint("request_id", "attendance_record_id"),
        Index("ix_absence_excuse_items_attendance_record_id", "attendance_record_id"),
        CheckConstraint(
            (
                "(decision = 'pending' AND decided_by IS NULL AND decided_at IS "
                "NULL) OR (decision <> 'pending' AND decided_by IS NOT NULL AND "
                "decided_at IS NOT NULL)"
            ),
            name="excuse_items_decision_valid",
        ),
        CheckConstraint(
            "decision IN ('pending', 'approved', 'rejected')",
            name="ck_absence_excuse_items_decision",
        ),
    )
    request_id: UUID = Field(sa_column=Column(Uuid, nullable=False))
    attendance_record_id: UUID = Field(sa_column=Column(Uuid, nullable=False))
    submitted_at: datetime | None = Field(
        default_factory=utcnow,
        sa_column=Column(
            DateTime(timezone=True), nullable=True, server_default=text("now()")
        ),
    )
    decision: str = Field(
        default="pending",
        sa_column=Column(String(32), nullable=False, server_default=text("'pending'")),
    )
    decision_note: str | None = Field(
        default=None, sa_column=Column(Text, nullable=True)
    )
    decided_by: UUID | None = Field(default=None, sa_column=Column(Uuid, nullable=True))
    decided_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )


class ClassbookPeriodSnapshot(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "classbook_period_snapshots"
    audit_fields: ClassVar[frozenset[str]] = frozenset(
        {"group_id", "date_from", "date_to"}
    )
    __table_args__ = (
        ForeignKeyConstraint(["group_id"], ["teaching_groups.id"]),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        CheckConstraint("date_from < date_to", name="classbook_snapshot_interval"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    group_id: UUID
    date_from: date
    date_to: date
    entries: list[dict[str, Any]] = Field(sa_column=Column(JSONB, nullable=False))
    created_by: UUID
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
