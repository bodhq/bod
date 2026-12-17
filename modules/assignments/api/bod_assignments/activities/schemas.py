from datetime import datetime
from typing import ClassVar, Literal
from uuid import UUID

from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.operations.schemas import IdempotentCommand, RevisionCommand
from pydantic import Field


class Question(DomainInput):
    id: str = Field(pattern=r"^[a-z][a-z0-9_]{0,63}$")
    prompt: str = Field(min_length=1, max_length=2000)
    options: list[str] = Field(min_length=2, max_length=20)
    correct_option: str | None = Field(default=None, min_length=1, max_length=1000)


class PublicQuestion(DomainRead):
    id: str
    prompt: str
    options: list[str]


class CreateActivity(IdempotentCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset(
        {"kind", "delivery_mode"}
    )
    legacy_default_field_sets: ClassVar[tuple[frozenset[str], ...]] = (
        frozenset({"kind"}),
        frozenset({"delivery_mode"}),
    )
    group_id: UUID
    subject_id: UUID
    title: str = Field(min_length=1, max_length=200)
    kind: Literal["quiz", "poll"] = "quiz"
    questions: list[Question] = Field(min_length=1, max_length=100)
    due_at: datetime
    max_attempts: int = Field(default=1, ge=1, le=20, strict=True)
    delivery_mode: Literal["self", "live"] = "self"


class CreateActivityRevision(RevisionCommand):
    title: str = Field(min_length=1, max_length=200)
    questions: list[Question] = Field(min_length=1, max_length=100)
    due_at: datetime
    max_attempts: int = Field(default=1, ge=1, le=20, strict=True)


class UpdateActivityDraft(CreateActivityRevision):
    pass


class ActivityRead(DomainRead):
    id: UUID
    activity_id: UUID
    number: int
    group_id: UUID
    subject_id: UUID
    title: str
    kind: Literal["quiz", "poll"]
    questions: list[Question]
    due_at: datetime
    max_attempts: int
    delivery_mode: Literal["self", "live"]
    status: Literal["draft", "published"]
    created_by: UUID
    created_at: datetime
    published_at: datetime | None
    archived_at: datetime | None = None
    revision: str


class StudentActivityRead(DomainRead):
    id: UUID
    activity_id: UUID
    number: int
    group_id: UUID
    subject_id: UUID
    title: str
    kind: Literal["quiz", "poll"]
    questions: list[PublicQuestion]
    due_at: datetime
    max_attempts: int
    delivery_mode: Literal["self"]
    status: Literal["published"]


class AttemptRead(DomainRead):
    id: UUID
    version_id: UUID
    student_id: UUID
    number: int
    answers: dict[str, str]
    status: Literal["in_progress", "submitted"]
    points: int | None
    created_at: datetime
    submitted_at: datetime | None
    revision: str


class SaveAttempt(RevisionCommand):
    answers: dict[str, str]


class ActivityCapabilities(DomainRead):
    can_edit: bool
    can_publish: bool
    can_archive: bool
    can_create_revision: bool
    can_create_live_session: bool


class ActivityCatalogItem(DomainRead):
    id: UUID
    activity_id: UUID
    number: int
    title: str
    kind: Literal["quiz", "poll"]
    delivery_mode: Literal["self", "live"]
    status: Literal["draft", "published"]
    created_by: UUID
    created_at: datetime
    due_at: datetime
    published_at: datetime | None
    archived_at: datetime | None
    group_id: UUID
    group_name: str
    subject_id: UUID
    subject_name: str
    school_year_id: UUID
    lesson_occurrence_id: UUID | None
    channel_id: UUID | None
    revision: str
    capabilities: ActivityCapabilities


class ActivityCatalogPage(DomainRead):
    items: list[ActivityCatalogItem]
    next_cursor: UUID | None
    has_more: bool


class TeacherActivityRead(ActivityRead):
    context: ActivityCatalogItem
