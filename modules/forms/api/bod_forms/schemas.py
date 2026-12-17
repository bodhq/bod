from datetime import datetime
from typing import Any, ClassVar, Literal
from uuid import UUID

from bod_core.domain.schemas import DomainRead
from bod_core.operations.schemas import IdempotentCommand, RevisionCommand
from bod_school.bulk_enrollment import EnrollmentImpactRequest
from pydantic import Field

from .fields import FormField


class EnrollmentFormImpactRequest(EnrollmentImpactRequest):
    pass


class EnrollmentFormImpactItem(DomainRead):
    form_id: UUID
    version_id: UUID
    version_number: int
    title: str
    due_at: datetime
    matching_student_ids: list[UUID]


class EnrollmentFormImpactRead(DomainRead):
    preview_revision: str
    preview_confirmation_available: bool
    impact_revision: str = Field(
        description="Otisk výsledku; potvrzení přesunu jej samostatně neověřuje."
    )
    scope: Literal["all_forms", "own_forms"]
    matching_basis: Literal["published_recipient_snapshot"] = Field(
        default="published_recipient_snapshot",
        description=(
            "Pouze zveřejněné verze, kde je žák již uložen mezi příjemci. "
            "Z tohoto údaje nelze odvodit vazbu formuláře na třídu ani skupinu."
        ),
    )
    total: int
    offset: int
    limit: int
    forms: list[EnrollmentFormImpactItem]


class CreateForm(IdempotentCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset(
        {"allow_response_edit", "allow_response_withdrawal"}
    )
    title: str = Field(min_length=1, max_length=200)
    fields: list[FormField] = Field(min_length=1, max_length=100)
    recipient_ids: list[UUID] = Field(min_length=1, max_length=10000)
    due_at: datetime
    allow_response_edit: bool = False
    allow_response_withdrawal: bool = False


class FormVersionRead(DomainRead):
    id: UUID
    form_id: UUID
    number: int
    fields: list[FormField]
    due_at: datetime
    status: Literal["draft", "published", "closed", "archived"]
    created_at: datetime
    published_at: datetime | None
    revision: str
    title: str
    author_id: UUID | None = None
    author_name: str = ""
    can_manage: bool = False
    can_respond: bool = False
    has_responded: bool = False
    can_edit_response: bool = False
    can_withdraw_response: bool = False
    allow_response_edit: bool = False
    allow_response_withdrawal: bool = False


class UpdateDraft(RevisionCommand):
    fields: list[FormField] = Field(min_length=1, max_length=100)
    recipient_ids: list[UUID] = Field(min_length=1, max_length=10000)
    due_at: datetime
    allow_response_edit: bool = False
    allow_response_withdrawal: bool = False


class ManageVersion(RevisionCommand):
    decision: Literal["close", "extend", "archive"]
    reason: str = Field(min_length=1, max_length=10000)
    due_at: datetime | None = None


class Respond(IdempotentCommand):
    answers: dict[str, Any]


class SaveResponseDraft(IdempotentCommand):
    answers: dict[str, Any]
    expected_revision: str | None = Field(default=None, max_length=128)


class ResponseDraftRead(DomainRead):
    id: UUID
    version_id: UUID
    answers: dict[str, Any]
    updated_at: datetime
    revision: str


class ResponseRead(DomainRead):
    id: UUID
    version_id: UUID
    responded_by: UUID
    respondent_name: str = ""
    answers: dict[str, Any]
    submitted_at: datetime
    status: Literal["submitted", "withdrawn"] = "submitted"
    revision: str | None = None


class MissingRespondent(DomainRead):
    id: UUID
    name: str | None


class FormProgress(DomainRead):
    expected_count: int
    submitted_count: int
    missing_count: int
    matched_count: int
    offset: int
    limit: int
    missing: list[MissingRespondent]


class ChangeResponse(RevisionCommand):
    decision: Literal["edit", "withdraw"]
    answers: dict[str, Any] | None = None


class ResponseRevisionRead(DomainRead):
    id: UUID
    response_id: UUID
    changed_by: UUID
    changed_by_name: str
    action: Literal["edit", "withdraw"]
    data: dict[str, Any]
    created_at: datetime
