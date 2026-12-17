from datetime import date, datetime
from typing import Any, ClassVar, Literal
from uuid import UUID

from bod_core.domain.schemas import DomainRead
from bod_core.operations.schemas import IdempotentCommand, RevisionCommand
from bod_school.bulk_enrollment import EnrollmentImpactRequest
from pydantic import Field, field_validator


class EnrollmentAssignmentImpactRequest(EnrollmentImpactRequest):
    pass


class EnrollmentAssignmentStudentImpact(DomainRead):
    student_id: UUID
    direction: Literal["leaving", "joining"]
    in_recipient_snapshot: bool
    valid_from: date
    valid_to: date


class EnrollmentAssignmentImpactItem(DomainRead):
    assignment_id: UUID
    title: str
    group_id: UUID
    subject_id: UUID
    due_at: datetime
    students: list[EnrollmentAssignmentStudentImpact]


class EnrollmentAssignmentImpactRead(DomainRead):
    preview_revision: str
    preview_confirmation_available: bool
    impact_revision: str = Field(
        description="Otisk výsledku; potvrzení přesunu jej samostatně neověřuje."
    )
    scope: Literal["all_assignments", "own_assignments"]
    total: int
    offset: int
    limit: int
    assignments: list[EnrollmentAssignmentImpactItem]


class AssignmentCreate(IdempotentCommand):
    group_id: UUID
    subject_id: UUID
    title: str = Field(min_length=1, max_length=200)
    instructions: str = Field(min_length=1, max_length=30000)
    due_at: datetime
    allow_late: bool = False
    allow_resubmission: bool = True


class OwnSubmission(DomainRead):
    id: UUID
    student_id: UUID
    text: str
    attempt: int
    submitted_at: datetime
    late: bool
    feedback: str | None
    feedback_at: datetime | None
    workflow_status: Literal["submitted", "returned", "reviewed"] = "submitted"
    assignment_version_number: int = 1
    attempt_id: UUID | None = None
    attachment_ids: list[UUID] = Field(default_factory=list)
    legacy_attachment_ids: list[UUID] = Field(default_factory=list)


class AssignmentRead(DomainRead):
    id: UUID
    group_id: UUID
    subject_id: UUID
    title: str
    instructions: str
    due_at: datetime
    allow_late: bool
    allow_resubmission: bool
    status: Literal["draft", "published", "withdrawn", "archived"]
    created_by: UUID
    created_at: datetime
    updated_at: datetime
    published_at: datetime | None
    revision: str
    current_version_number: int = 0
    group_name: str | None = None
    subject_name: str | None = None
    author_name: str | None = None
    own_submissions: list[OwnSubmission] = Field(default_factory=list)
    can_submit: bool = False
    own_workflow_state: (
        Literal["missing", "draft", "submitted", "returned", "reviewed"] | None
    ) = None


class AssignmentVersionRead(DomainRead):
    id: UUID
    assignment_id: UUID
    number: int
    title: str
    instructions: str
    due_at: datetime
    allow_late: bool
    allow_resubmission: bool
    created_by: UUID
    created_by_name: str
    created_at: datetime


class AssignmentUpdate(RevisionCommand):
    title: str = Field(min_length=1, max_length=200)
    instructions: str = Field(min_length=1, max_length=30000)
    due_at: datetime
    allow_late: bool
    allow_resubmission: bool
    reason: str | None = Field(default=None, max_length=10000)


class AssignmentLifecycle(RevisionCommand):
    decision: Literal["withdraw", "archive"]
    reason: str = Field(min_length=1, max_length=10000)


class SubmitAssignment(IdempotentCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset({"file_ids"})
    text: str = Field(default="", max_length=50000)
    file_ids: list[UUID] = Field(default_factory=list, max_length=20)

    @field_validator("*", mode="before")
    @classmethod
    def validate_values(cls, value: object) -> object:
        if isinstance(value, str) and not value.strip():
            return value
        return super().validate_values(value)


class SaveAssignmentDraft(IdempotentCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset({"file_ids"})
    file_ids: list[UUID] | None = Field(default=None, max_length=20)
    text: str = Field(default="", max_length=50000)
    expected_revision: str | None = Field(default=None, max_length=128)

    @field_validator("*", mode="before")
    @classmethod
    def validate_values(cls, value: object) -> object:
        if isinstance(value, str) and not value.strip():
            return value
        return super().validate_values(value)


class AssignmentDraftRead(DomainRead):
    file_ids: list[UUID] = Field(default_factory=list)
    id: UUID
    assignment_id: UUID
    text: str
    updated_at: datetime
    revision: str


class SubmissionRead(DomainRead):
    id: UUID
    assignment_id: UUID
    student_id: UUID
    text: str
    attempt: int
    submitted_at: datetime
    late: bool
    feedback: str | None
    feedback_by: UUID | None
    feedback_at: datetime | None
    revision: str
    workflow_status: Literal["submitted", "returned", "reviewed"] = "submitted"
    assignment_version_number: int = 1
    attempt_id: UUID | None = None
    attachment_ids: list[UUID] = Field(default_factory=list)
    legacy_attachment_ids: list[UUID] = Field(default_factory=list)


class AssignmentProgressStudent(DomainRead):
    student_id: UUID
    student_name: str | None
    state: Literal["missing", "submitted", "returned", "reviewed"]
    submission_id: UUID | None
    attempt: int | None
    attempt_id: UUID | None = None
    assignment_version_number: int | None
    submitted_at: datetime | None
    late: bool | None
    revision: str | None
    next_action: Literal[
        "await_submission", "review_submission", "await_revision", "completed", "closed"
    ]
    can_return: bool
    can_give_feedback: bool


class AssignmentProgress(DomainRead):
    assignment_id: UUID
    expected_count: int
    submitted_count: int
    matched_count: int
    offset: int
    limit: int
    students: list[AssignmentProgressStudent]


class Feedback(RevisionCommand):
    feedback: str = Field(min_length=1, max_length=20000)


class SubmissionHistoryRead(DomainRead):
    id: UUID
    submission_id: UUID
    data: dict[str, Any]
    created_at: datetime
    student_id: UUID
    student_name: str


class AssignmentAttemptRead(DomainRead):
    id: UUID
    submission_id: UUID
    assignment_id: UUID
    number: int
    assignment_version_number: int
    text: str
    submitted_at: datetime
    late: bool
    attachment_ids: list[UUID]


class AssignmentAttemptGradesRead(DomainRead):
    attempt_id: UUID
    available: bool
    grade_ids: list[UUID]
