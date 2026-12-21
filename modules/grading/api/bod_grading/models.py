from datetime import date, datetime
from decimal import Decimal
from typing import Any, ClassVar
from uuid import UUID, uuid4

from bod_core.users.models import utcnow
from sqlalchemy import (
    CheckConstraint,
    Column,
    DateTime,
    ForeignKeyConstraint,
    Index,
    Numeric,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlmodel import Field, SQLModel


class StudentGrade(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "student_grades"
    audit_fields: ClassVar[frozenset[str]] = frozenset(
        {"assessment_id", "status", "updated_at", "published_at"}
    )
    __table_args__ = (
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        ForeignKeyConstraint(["student_id"], ["persons.id"]),
        ForeignKeyConstraint(["group_id"], ["teaching_groups.id"]),
        ForeignKeyConstraint(["subject_id"], ["subjects.id"]),
        ForeignKeyConstraint(["assessment_id"], ["grading_assessments.id"]),
        Index(
            "uq_student_grades_active_assessment_student",
            "assessment_id",
            "student_id",
            unique=True,
            postgresql_where=text(
                "assessment_id IS NOT NULL AND status <> 'withdrawn'"
            ),
        ),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    assessment_id: UUID | None = None
    group_id: UUID
    student_id: UUID
    subject_id: UUID
    period_from: date
    period_to: date
    graded_on: date
    scale: list[str] = Field(sa_column=Column(JSONB, nullable=False))
    scale_values: dict[str, float] = Field(
        default_factory=dict,
        sa_column=Column(JSONB, nullable=False, server_default=text("'{}'::jsonb")),
    )
    weight: Decimal = Field(
        default=Decimal("1"),
        sa_column=Column(Numeric(12, 4), nullable=False, server_default=text("1")),
    )
    policy_context: list[dict[str, Any]] = Field(
        default_factory=list,
        sa_column=Column(JSONB, nullable=False, server_default=text("'[]'::jsonb")),
    )
    value: str
    comment: str | None = None
    status: str = "draft"
    created_by: UUID
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )
    updated_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )
    published_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )


class Assessment(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "grading_assessments"
    __table_args__ = (
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        ForeignKeyConstraint(["group_id"], ["teaching_groups.id"]),
        ForeignKeyConstraint(["subject_id"], ["subjects.id"]),
        CheckConstraint(
            "status IN ('draft', 'published')", name="grading_assessment_status"
        ),
        CheckConstraint(
            "period_from <= graded_on AND graded_on < period_to",
            name="grading_assessment_period",
        ),
        CheckConstraint("weight > 0", name="grading_assessment_weight"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    group_id: UUID
    subject_id: UUID
    title: str
    kind: str
    period_from: date
    period_to: date
    graded_on: date
    scale: list[str] = Field(sa_column=Column(JSONB, nullable=False))
    scale_values: dict[str, float] = Field(sa_column=Column(JSONB, nullable=False))
    weight: Decimal = Field(sa_column=Column(Numeric(12, 4), nullable=False))
    recipient_ids: list[str] = Field(
        default_factory=list, sa_column=Column(JSONB, nullable=False)
    )
    status: str = "draft"
    created_by: UUID
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
    published_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )


class GradeRevision(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "grade_revisions"
    __table_args__ = (
        ForeignKeyConstraint(["grade_id"], ["student_grades.id"]),
        ForeignKeyConstraint(["changed_by"], ["users.id"]),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    grade_id: UUID
    changed_by: UUID
    reason: str
    data: dict[str, Any] = Field(sa_column=Column(JSONB, nullable=False))
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )


class GradeAssignmentLink(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "grade_assignment_links"
    __table_args__ = (
        ForeignKeyConstraint(["grade_id"], ["student_grades.id"]),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        UniqueConstraint("grade_id"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    grade_id: UUID
    attempt_id: UUID
    created_by: UUID
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False),
        default_factory=utcnow,
    )


class GradingPolicyDraft(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "grading_policy_drafts"
    __table_args__ = (
        ForeignKeyConstraint(["school_year_id"], ["school_years.id"]),
        ForeignKeyConstraint(["subject_id"], ["subjects.id"]),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        ForeignKeyConstraint(["previous_id"], ["grading_policy_drafts.id"]),
        UniqueConstraint("series_id", "version"),
        CheckConstraint(
            "effective_from < effective_to", name="grading_policy_interval"
        ),
        CheckConstraint("version > 0", name="grading_policy_version_positive"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    series_id: UUID
    version: int
    previous_id: UUID | None = None
    school_year_id: UUID
    subject_id: UUID | None = None
    title: str = Field(max_length=200)
    source_document_reference: str = Field(max_length=500)
    policy_text: str
    effective_from: date
    effective_to: date
    created_by: UUID
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class ClassificationReviewDraft(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "grading_classification_review_drafts"
    __table_args__ = (
        ForeignKeyConstraint(["student_id"], ["persons.id"]),
        ForeignKeyConstraint(["subject_id"], ["subjects.id"]),
        ForeignKeyConstraint(["school_year_id"], ["school_years.id"]),
        ForeignKeyConstraint(["assigned_to"], ["users.id"]),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        CheckConstraint("period_from < period_to", name="grading_review_period_valid"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    student_id: UUID
    subject_id: UUID
    school_year_id: UUID
    period_from: date
    period_to: date
    classification_announced_on: date | None = None
    external_reference: str | None = Field(default=None, max_length=500)
    assigned_to: UUID | None = None
    note: str | None = None
    created_by: UUID
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class AssessmentOutcome(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "grading_assessment_outcomes"
    __table_args__ = (
        ForeignKeyConstraint(["assessment_id"], ["grading_assessments.id"]),
        ForeignKeyConstraint(["student_id"], ["persons.id"]),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        ForeignKeyConstraint(["updated_by"], ["users.id"]),
        UniqueConstraint("assessment_id", "student_id"),
        CheckConstraint(
            "status IN ('absent', 'not_graded', 'void')",
            name="grading_assessment_outcome_status",
        ),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    assessment_id: UUID
    student_id: UUID
    status: str
    note: str | None = None
    published_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )
    created_by: UUID
    updated_by: UUID
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
    updated_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class GradeRetakePlan(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "grade_retake_plans"
    __table_args__ = (
        ForeignKeyConstraint(["original_grade_id"], ["student_grades.id"]),
        ForeignKeyConstraint(["retake_grade_id"], ["student_grades.id"]),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        ForeignKeyConstraint(["decided_by"], ["users.id"]),
        Index(
            "uq_grade_retake_active_target",
            "retake_grade_id",
            unique=True,
            postgresql_where=text("status <> 'cancelled'"),
        ),
        CheckConstraint(
            "original_grade_id <> retake_grade_id", name="grade_retake_distinct"
        ),
        CheckConstraint(
            "mode IN ('replace', 'include_both')", name="grade_retake_mode"
        ),
        CheckConstraint(
            "status IN ('draft', 'applied', 'cancelled')", name="grade_retake_status"
        ),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    original_grade_id: UUID
    retake_grade_id: UUID
    mode: str
    reason: str = Field(max_length=1000)
    scheduled_on: date | None = None
    status: str = "draft"
    decided_by: UUID | None = None
    decided_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )
    created_by: UUID
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class GradingAdjustment(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "grading_adjustments"
    __table_args__ = (
        ForeignKeyConstraint(["student_id"], ["persons.id"]),
        ForeignKeyConstraint(["school_year_id"], ["school_years.id"]),
        ForeignKeyConstraint(["subject_id"], ["subjects.id"]),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        ForeignKeyConstraint(["revoked_by"], ["users.id"]),
        CheckConstraint("valid_from < valid_to", name="grading_adjustment_interval"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    student_id: UUID
    school_year_id: UUID
    subject_id: UUID | None = None
    valid_from: date
    valid_to: date
    instructions: str
    source_reference: str | None = None
    created_by: UUID
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
    revoked_by: UUID | None = None
    revoked_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )
    revocation_reason: str | None = None


class GradingPolicyConstraintDraft(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "grading_policy_constraint_drafts"
    __table_args__ = (
        ForeignKeyConstraint(["policy_draft_id"], ["grading_policy_drafts.id"]),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        UniqueConstraint("policy_draft_id"),
        CheckConstraint(
            "min_weight > 0 AND max_weight >= min_weight",
            name="grading_constraint_weights",
        ),
        CheckConstraint(
            "severity IN ('error', 'warning', 'human_review')",
            name="grading_constraint_severity",
        ),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    policy_draft_id: UUID
    min_weight: Decimal = Field(sa_column=Column(Numeric(12, 4), nullable=False))
    max_weight: Decimal = Field(sa_column=Column(Numeric(12, 4), nullable=False))
    allowed_values: list[str] = Field(sa_column=Column(JSONB, nullable=False))
    severity: str
    created_by: UUID
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class ClassificationDraft(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "grading_classification_drafts"
    __table_args__ = (
        ForeignKeyConstraint(["student_id"], ["persons.id"]),
        ForeignKeyConstraint(["group_id"], ["teaching_groups.id"]),
        ForeignKeyConstraint(["subject_id"], ["subjects.id"]),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        CheckConstraint(
            "period_from < period_to", name="grading_classification_draft_period"
        ),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    student_id: UUID
    group_id: UUID
    subject_id: UUID
    period_from: date
    period_to: date
    proposed_value: str = Field(max_length=100)
    justification: str
    source_grades: list[dict[str, Any]] = Field(sa_column=Column(JSONB, nullable=False))
    created_by: UUID
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class ApprovedGradingPolicy(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "approved_grading_policies"
    __table_args__ = (
        ForeignKeyConstraint(["draft_id"], ["grading_policy_drafts.id"]),
        ForeignKeyConstraint(["school_year_id"], ["school_years.id"]),
        ForeignKeyConstraint(["subject_id"], ["subjects.id"]),
        ForeignKeyConstraint(["approved_by"], ["users.id"]),
        ForeignKeyConstraint(["previous_id"], ["approved_grading_policies.id"]),
        UniqueConstraint("draft_id"),
        UniqueConstraint("series_id", "version"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    draft_id: UUID
    series_id: UUID
    version: int
    previous_id: UUID | None = None
    school_year_id: UUID
    subject_id: UUID | None = None
    effective_from: date
    effective_to: date
    snapshot: dict[str, Any] = Field(sa_column=Column(JSONB, nullable=False))
    allow_exceptions: bool = False
    classification_values: list[str] = Field(sa_column=Column(JSONB, nullable=False))
    approval_reason: str
    approved_by: UUID
    approved_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class GradingPolicyException(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "grading_policy_exceptions"
    __table_args__ = (
        ForeignKeyConstraint(["policy_id"], ["approved_grading_policies.id"]),
        ForeignKeyConstraint(["student_id"], ["persons.id"]),
        ForeignKeyConstraint(["approved_by"], ["users.id"]),
        ForeignKeyConstraint(["used_by_grade_id"], ["student_grades.id"]),
        ForeignKeyConstraint(["revoked_by"], ["users.id"]),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    policy_id: UUID
    student_id: UUID
    grade_signature: str = Field(index=True, max_length=64)
    grade_data: dict[str, Any] = Field(sa_column=Column(JSONB, nullable=False))
    justification: str
    approved_by: UUID
    approved_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
    expires_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False)
    )
    used_by_grade_id: UUID | None = None
    revoked_by: UUID | None = None
    revoked_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )


class ClassificationClosure(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "grading_classification_closures"
    __table_args__ = (
        ForeignKeyConstraint(["group_id"], ["teaching_groups.id"]),
        ForeignKeyConstraint(["subject_id"], ["subjects.id"]),
        ForeignKeyConstraint(["closed_by"], ["users.id"]),
        UniqueConstraint("group_id", "subject_id", "period_from", "period_to"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    group_id: UUID
    subject_id: UUID
    period_from: date
    period_to: date
    snapshot: dict[str, Any] = Field(sa_column=Column(JSONB, nullable=False))
    reason: str
    closed_by: UUID
    closed_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class ClassificationDecision(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "grading_classification_decisions"
    __table_args__ = (
        ForeignKeyConstraint(["student_id"], ["persons.id"]),
        ForeignKeyConstraint(["group_id"], ["teaching_groups.id"]),
        ForeignKeyConstraint(["subject_id"], ["subjects.id"]),
        ForeignKeyConstraint(["decided_by"], ["users.id"]),
        ForeignKeyConstraint(["previous_id"], ["grading_classification_decisions.id"]),
        ForeignKeyConstraint(["closure_id"], ["grading_classification_closures.id"]),
        UniqueConstraint(
            "student_id",
            "group_id",
            "subject_id",
            "period_from",
            "period_to",
            "version",
        ),
        UniqueConstraint("previous_id"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    student_id: UUID
    group_id: UUID
    subject_id: UUID
    period_from: date
    period_to: date
    version: int
    previous_id: UUID | None = None
    closure_id: UUID | None = None
    value: str
    justification: str
    correction_reason: str | None = None
    source_reference: str | None = None
    evidence: dict[str, Any] = Field(sa_column=Column(JSONB, nullable=False))
    decided_by: UUID
    decided_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


from sqlalchemy import event as _event  # noqa: E402
from sqlmodel import Session as _Session  # noqa: E402


@_event.listens_for(_Session, "before_flush")
def enforce_grading_writes(
    session: _Session, flush_context: Any, instances: Any
) -> None:
    from .enforcement import guard_session

    guard_session(session)


@_event.listens_for(_Session, "after_flush_postexec")
def consume_policy_exceptions(session: _Session, flush_context: Any) -> None:
    from .enforcement import consume_exceptions

    consume_exceptions(session)


@_event.listens_for(_Session, "after_soft_rollback")
def clear_policy_exception_uses(session: _Session, previous_transaction: Any) -> None:
    session.info.pop("grading_exception_uses", None)
