from datetime import date, datetime
from decimal import Decimal
from typing import Any, ClassVar, Literal
from uuid import UUID

from bod_core.domain.schemas import DomainRead
from bod_core.operations.schemas import IdempotentCommand, RevisionCommand
from pydantic import Field, StrictFloat


class CreateGrade(IdempotentCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset(
        {"scale_values", "weight", "assessment_id", "assignment_attempt_id"}
    )
    legacy_default_field_sets: ClassVar[tuple[frozenset[str], ...]] = (
        frozenset({"assessment_id", "assignment_attempt_id"}),
        frozenset({"assignment_attempt_id"}),
    )
    assignment_attempt_id: UUID | None = None
    assessment_id: UUID | None = None
    group_id: UUID
    student_id: UUID
    subject_id: UUID
    period_from: date
    period_to: date
    graded_on: date
    scale: list[str] = Field(min_length=1, max_length=20)
    scale_values: dict[str, StrictFloat] = Field(default_factory=dict)
    weight: Decimal = Field(default=Decimal("1"), gt=0, max_digits=12, decimal_places=4)
    value: str = Field(min_length=1, max_length=100)
    comment: str | None = Field(default=None, max_length=10000)


class GradeRead(DomainRead):
    id: UUID
    assessment_id: UUID | None = None
    assessment_title: str | None = None
    group_id: UUID
    student_id: UUID
    subject_id: UUID
    period_from: date
    period_to: date
    graded_on: date
    scale: list[str]
    scale_values: dict[str, float] = Field(default_factory=dict)
    weight: Decimal
    value: str
    comment: str | None
    status: Literal["draft", "published", "withdrawn"]
    created_by: UUID
    created_at: datetime
    updated_at: datetime
    published_at: datetime | None
    revision: str
    policy_context: list[dict[str, Any]] = Field(default_factory=list)
    student_name: str | None = None
    teacher_name: str | None = None
    group_name: str | None = None
    subject_name: str | None = None


class LinkAssignmentAttempt(RevisionCommand):
    attempt_id: UUID


class UnlinkAssignmentAttempt(LinkAssignmentAttempt):
    reason: str = Field(min_length=1, max_length=10000)


class GradeAssignmentLinkRead(DomainRead):
    assignment_id: UUID | None = None
    assignment_title: str | None = None
    submission_id: UUID | None = None
    attempt_number: int | None = None
    attempts_path: str | None = None
    id: UUID
    grade_id: UUID
    attempt_id: UUID
    created_by: UUID
    created_at: datetime
    grade_revision: str


class GradeAssignmentUnlinkRead(DomainRead):
    grade_id: UUID
    attempt_id: UUID
    grade_revision: str


class GradeContribution(DomainRead):
    grade_id: UUID
    value: str
    numeric_value: float
    weight: Decimal


class GradeAverage(DomainRead):
    student_id: UUID
    subject_id: UUID
    period_from: date
    period_to: date
    average: Decimal | None
    scope: Literal["all_accessible_for_student", "authorized_teaching"] = Field(
        description=(
            "Učitel bez celkové správy vidí vlastní známky a známky oprávněné výuky; "
            "podklad může být neúplný, pokud některou výuku nevidí."
        )
    )
    included_grade_ids: list[UUID]
    contributions: list[GradeContribution]
    exclusions: dict[str, Literal["replaced", "non_numeric"]] = Field(
        default_factory=dict
    )


class GradeCorrection(RevisionCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset(
        {"scale_values", "weight"}
    )
    graded_on: date | None = None
    scale: list[str] | None = Field(default=None, min_length=1, max_length=20)
    scale_values: dict[str, StrictFloat] | None = None
    weight: Decimal | None = Field(default=None, gt=0, max_digits=12, decimal_places=4)
    value: str = Field(min_length=1, max_length=100)
    comment: str | None = Field(default=None, max_length=10000)
    reason: str = Field(min_length=1, max_length=10000)


class GradeHistoryRead(DomainRead):
    id: UUID
    grade_id: UUID
    changed_by: UUID
    changed_by_name: str | None = None
    reason: str
    data: dict[str, Any]
    created_at: datetime


class WithdrawGrade(RevisionCommand):
    reason: str = Field(min_length=1, max_length=10000)
