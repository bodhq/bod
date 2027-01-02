from datetime import date, datetime
from typing import ClassVar, Literal
from uuid import UUID

from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.operations.schemas import IdempotentCommand, RevisionCommand
from bod_school.bulk_enrollment import EnrollmentImpactRequest
from pydantic import Field


class EnrollmentCalendarImpactRequest(EnrollmentImpactRequest):
    pass


class EnrollmentCalendarStudentImpact(DomainRead):
    student_id: UUID
    direction: Literal["leaving", "joining"]
    group_ids: list[UUID]
    in_recipient_snapshot: bool


class EnrollmentCalendarImpactItem(DomainRead):
    target_scope: Literal["base_event", "occurrence"]
    occurrence_id: UUID | None = None
    series_id: UUID | None = None
    is_exception: bool = False
    event_revision: str
    occurrence_revision: str | None = None
    event_id: UUID
    title: str
    starts_at: datetime
    ends_at: datetime
    timezone: str
    students: list[EnrollmentCalendarStudentImpact]


class EnrollmentCalendarImpactRead(DomainRead):
    coverage: Literal["base_events_and_stored_scheduled_occurrences"] = (
        "base_events_and_stored_scheduled_occurrences"
    )
    cancelled_occurrences_included: Literal[False] = False
    preview_revision: str
    preview_confirmation_available: bool
    impact_revision: str = Field(
        description="Otisk výsledku; potvrzení přesunu jej samostatně neověřuje."
    )
    scope: Literal["all_events", "own_events"]
    total: int
    offset: int
    limit: int
    events: list[EnrollmentCalendarImpactItem]


TeachingMode = Literal["information", "day_off", "teaching_change", "extra_day"]
Activity = Literal[
    "principal_day_off", "excursion", "course", "trip", "graduation_exam", "other"
]


class TeachingContext(DomainInput):
    mode: TeachingMode
    activity: Activity = "other"
    institution_id: UUID | None = None
    workplace_id: UUID | None = None
    escort_ids: list[UUID] = Field(default_factory=list, max_length=100)
    room_ids: list[UUID] = Field(default_factory=list, max_length=100)
    source_date: date | None = Field(default=None, lt=date.max)


class TeachingDescription(DomainRead):
    mode: TeachingMode
    activity: Activity
    source_date: date | None = None


class CreateEvent(IdempotentCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset({"publish", "teaching"})
    legacy_default_field_sets: ClassVar[tuple[frozenset[str], ...]] = (
        frozenset({"teaching"}),
    )
    teaching: TeachingContext | None = None
    title: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=20000)
    starts_at: datetime
    ends_at: datetime
    all_day: bool = False
    timezone: str = Field(default="Europe/Prague", min_length=1, max_length=100)
    location: str | None = Field(default=None, max_length=500)
    target_group_ids: list[UUID] = Field(min_length=1, max_length=100)
    publish: bool = True


class EventGroupRead(DomainRead):
    id: UUID
    name: str


class EventRead(DomainRead):
    teaching: TeachingDescription | None = None
    id: UUID
    title: str
    description: str | None
    organizer_id: UUID
    starts_at: datetime
    ends_at: datetime
    all_day: bool
    timezone: str
    location: str | None
    target_group_ids: list[UUID]
    status: Literal["draft", "active", "cancelled"]
    created_at: datetime
    updated_at: datetime
    revision: str
    organizer_name: str | None = None
    target_groups: list[EventGroupRead] = Field(default_factory=list)
    occurrence_id: UUID | None = None
    occurrence_revision: str | None = None


class ChangeEvent(RevisionCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset(
        {"target_group_ids", "audience_revision", "teaching"}
    )
    legacy_default_field_sets: ClassVar[tuple[frozenset[str], ...]] = (
        frozenset({"teaching"}),
    )
    teaching: TeachingContext | None = None
    title: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=20000)
    starts_at: datetime
    ends_at: datetime
    all_day: bool = False
    timezone: str = Field(default="Europe/Prague", max_length=100)
    location: str | None = Field(default=None, max_length=500)
    status: Literal["draft", "active", "cancelled"] | None = Field(
        default=None,
        description="Při vynechání nebo null se zachová současný stav události.",
    )
    target_group_ids: list[UUID] | None = Field(
        default=None, min_length=1, max_length=100
    )
    audience_revision: str | None = Field(
        default=None,
        max_length=128,
        description=(
            "Revize z náhledu příjemců; vyžaduje se při změně skupin "
            "nebo dne zveřejněné události. Lze ji použít i k obnovení příjemců."
        ),
    )


class AudiencePreviewRequest(DomainInput):
    target_group_ids: list[UUID] = Field(min_length=1, max_length=100)
    starts_at: datetime | None = None
    timezone: str | None = Field(default=None, min_length=1, max_length=100)


class AudiencePreview(DomainRead):
    event_revision: str
    audience_revision: str
    recipient_ids: list[UUID]
    added_recipient_ids: list[UUID]
    removed_recipient_ids: list[UUID]


class PublishEvent(RevisionCommand):
    audience_revision: str = Field(min_length=1, max_length=128)
