from datetime import date, datetime
from typing import Any, ClassVar, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import require
from bod_core.domain.workflows import record_revision
from bod_core.operations.schemas import IdempotentCommand
from pydantic import Field, field_validator

from .report_profile import EDITABLE_FIELDS, PROFILE_ID, decrypt


class ReportAccessRead(DomainRead):
    read: bool
    write: bool
    approve: bool
    export: bool
    history: bool


class ReportProfileRead(DomainRead):
    id: str
    version: str
    local_rules_version: int
    reference_date: date
    window_start: date
    revision: str
    fields: list[dict[str, Any]]
    structure_url: str
    structure_sha256: str
    methodology_url: str
    methodology_sha256: str
    code_source_url: str
    code_source_sha256: str
    code_bundle_revision: str
    coverage: str
    additional_files_supported: bool
    supplementary_layouts: list[dict[str, Any]]
    official_xsd_available: bool
    xml_encoding: str
    external_validation_automatic: bool
    school_and_expert_confirmation_required: bool


def require_profile(identity: str) -> None:
    require(
        identity == PROFILE_ID,
        "Výkazový profil není podporovaný.",
        reason="registry_profile_unsupported",
        context={"profile_id": identity},
    )


class ImportOfficialCodes(IdempotentCommand):
    expected_bundle_revision: str = Field(pattern=r"^[0-9a-f]{64}$")


class ImportedCodeList(DomainRead):
    id: UUID
    code_list: str
    entry_count: int
    revision: str
    verified_official: Literal[True] = True


class SupplementDecision(DomainInput):
    required: bool = Field(strict=True)
    reason: str = Field(
        min_length=1,
        max_length=500,
        description="Odůvodnění školy bez osobních údajů žáků.",
    )


class SupplementaryFiles(DomainInput):
    ssa_026: SupplementDecision = Field(description="SSa.026")
    po_026: SupplementDecision = Field(description="PO.026")


class ConfirmProfile(IdempotentCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset({"supplementary_files"})
    supplementary_files: SupplementaryFiles | None = Field(
        default=None,
        description=(
            "Povinné pro školu, nepřípustné pro experta. U obou souborů uveďte "
            "rozhodnutí a důvod. PO.026 vyžaduje i SSa.026."
        ),
    )
    institution_id: UUID
    expected_profile_revision: str = Field(pattern=r"^[0-9a-f]{64}$")
    role: Literal["school", "expert"]
    primary_file_only_applicable: bool | None = None
    evidence_reference: str = Field(min_length=1, max_length=1000)


class ProfileConfirmationRead(DomainRead):
    supplementary_files: SupplementaryFiles | None = None
    id: UUID
    institution_id: UUID
    profile_id: str
    profile_revision: str
    role: Literal["school", "expert"]
    primary_file_only_applicable: bool | None
    evidence_reference: str
    confirmed_by: UUID
    confirmed_at: datetime
    confirmation_method: Literal["recorded_attestation"] = "recorded_attestation"
    system_verified_expertise: Literal[False] = False


class GuidanceRequest(DomainInput):
    student_id: UUID
    institution_id: UUID
    school_part: str = Field(pattern=r"^[0-9]{2}$")
    effective_from: date
    effective_to: date | None = None
    attributes: dict[str, str | None] = Field(max_length=45)

    @field_validator("attributes")
    @classmethod
    def validate_attributes(cls, value: dict[str, str | None]) -> dict[str, str | None]:
        require(
            set(value) <= EDITABLE_FIELDS,
            "Výkaz obsahuje neznámou nebo generovanou položku.",
            reason="registry_attribute_unsupported",
            context={
                "path": ["attributes"],
                "fields": sorted(set(value) - EDITABLE_FIELDS),
            },
        )
        require(
            all(item is None or len(item) <= 1000 for item in value.values()),
            "Položka výkazu je příliš dlouhá.",
            reason="registry_attribute_limit",
        )
        return value


class ReportingRecordCreate(GuidanceRequest, IdempotentCommand):
    previous_id: UUID | None = None
    expected_previous_revision: str | None = Field(
        default=None, pattern=r"^[0-9a-f]{64}$"
    )
    correction_reason: str | None = Field(default=None, min_length=1, max_length=1000)
    source_reference: str = Field(min_length=1, max_length=1000)


class ReportingRecordRead(DomainRead):
    id: UUID
    record_id: UUID
    version: int
    previous_id: UUID | None
    student_id: UUID
    person_id: UUID
    student_name: str
    institution_id: UUID
    profile_id: str
    school_part: str
    effective_from: date
    effective_to: date | None
    source_reference: str
    correction_reason: str | None
    created_by: UUID
    created_at: datetime
    revision: str
    attributes: dict[str, str | None] | None = None


class PrivateRecordCommand(IdempotentCommand):
    content_signature: str


def record_view(
    repo: DomainRepository, row: dict[str, Any], *, include_attributes: bool = False
) -> dict[str, Any]:
    student = repo.one("registry_students", id=row["student_id"])
    return row | {
        "revision": record_revision(row),
        "person_id": student["person_id"],
        "student_name": student["first_name"] + " " + student["last_name"],
        "attributes": decrypt(row["encrypted_attributes"]) | {"RODC": None}
        if include_attributes
        else None,
    }


class FieldGuidance(DomainRead):
    study_evidence: dict[str, Any] | None = None
    label_key: str
    read_only: bool
    name: str
    source: str
    source_id: UUID | None
    effective_from: date
    effective_to: date | None
    required: bool
    condition: str | None
    code_list: str | None
    suggested_value: str | None
    issues: list[str]
    study_warnings: list[str] = Field(
        default_factory=list,
        description="Upozornění ze studijní historie. Sama o sobě neblokují export.",
    )


class InstitutionChoice(DomainRead):
    id: UUID
    name: str
    izo: str


class AssignExpert(IdempotentCommand):
    user_id: UUID
    active: bool
    expected_version: int = Field(ge=0)


class ExpertAssignmentRead(DomainRead):
    institution_id: UUID
    user_id: UUID
    active: bool
    version: int


def require_assignment(
    repo: DomainRepository, actor: AccessContext, institution_id: UUID
) -> None:
    from bod_core.domain.service import authorize

    authorize(
        bool(
            repo.rows(
                "registry_expert_assignments",
                institution_id=institution_id,
                user_id=actor.user.id,
                active=True,
            )
        ),
        "Instituce není přidělena.",
    )
