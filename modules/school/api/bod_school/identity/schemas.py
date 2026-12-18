import re
from datetime import date, datetime
from typing import Literal, Self
from uuid import UUID

from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.operations.schemas import IdempotentCommand, RevisionCommand
from pydantic import Field, SecretStr, model_validator

FieldName = Literal["national_id", "legal_name"]
Status = Literal[
    "submitted", "needs_information", "approved", "rejected", "withdrawn", "expired"
]
Reason = Literal[
    "document_required",
    "visit_school",
    "incorrect_proposal",
    "already_correct",
    "authority_changed",
    "verified",
    "withdrawn",
    "expired",
]
Source = Literal["official_document", "official_register", "school_verification"]


class IdentityValue(DomainInput):
    kind: Literal["assigned", "substitute", "unassigned", "legal_name"]
    value: SecretStr | None = Field(default=None, max_length=300)

    @model_validator(mode="after")
    def valid_format(self) -> Self:
        patterns = {
            "assigned": r"[0-9]{9,10}",
            "substitute": r"[0-9]{6}[XY][0-9]{3}",
            "legal_name": r"[^\d\x00-\x1f]{1,300}",
        }
        if self.kind == "unassigned":
            if self.value is None:
                return self
        elif self.value and re.fullmatch(
            patterns[self.kind], self.value.get_secret_value().strip()
        ):
            return self
        raise ValueError("Neplatný formát identifikačního údaje.")


class VerifiedValue(DomainInput):
    data: IdentityValue
    source: Source
    valid_until: date | None = None
    differences_checked: bool = False
    update_draft_ids: list[UUID] = Field(default_factory=list, max_length=100)


class VerifyField(RevisionCommand):
    verified: VerifiedValue


class AuthorityCommand(IdempotentCommand):
    field: FieldName
    valid_until: date
    can_propose: bool = False
    evidence: Literal["legal_guardianship", "special_mandate"]


class AuthorityRead(DomainRead):
    grant_id: UUID
    field: FieldName
    valid_until: date
    can_propose: bool


class MyRecord(DomainRead):
    id: UUID
    first_name: str
    last_name: str


class FieldRead(DomainRead):
    field: FieldName
    masked_value: str | None = None
    kind: str | None = None
    revision: str
    source: str | None = None
    valid_from: date | None = None
    valid_until: date | None = None
    can_check: bool
    can_report: bool
    can_propose: bool
    verification_required: bool
    reason: Literal["report_conflict", "verification_required", "expired"] | None = None


class SchoolField(FieldRead):
    verified_by: UUID | None = None
    verified_at: datetime | None = None
    draft_ids: list[UUID]


class SubmitCorrection(RevisionCommand):
    field: FieldName
    proposal: IdentityValue | None = None


class RespondCorrection(RevisionCommand):
    action: Literal["supplement", "withdraw"]
    proposal: IdentityValue | None = None


class DecideCorrection(RevisionCommand):
    action: Literal["needs_information", "approve", "reject"]
    reason: Reason
    verified: VerifiedValue | None = None


class CorrectionRead(DomainRead):
    id: UUID
    student_id: UUID
    field: FieldName
    status: Status
    reason: Reason | None
    submitted_at: datetime
    expires_at: datetime
    revision: str
    record_revision: str
    has_proposal: bool
    authority_valid: bool


class RevealIdentity(DomainInput):
    password: SecretStr = Field(min_length=1, max_length=256)
    otp: SecretStr | None = Field(default=None, max_length=12)
    proposal_id: UUID | None = None
    report_id: UUID | None = None


class RevealedValue(DomainRead):
    kind: str
    value: str | None
