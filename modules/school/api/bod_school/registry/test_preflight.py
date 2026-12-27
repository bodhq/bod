from datetime import datetime
from typing import Annotated, Any, ClassVar, Literal
from uuid import UUID

from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.operations.schemas import IdempotentCommand
from pydantic import Field, model_validator

from .report_profile import ReportIssue
from .supplements import FileType


class PreflightInput(DomainInput):
    file_type: FileType = "SS.026"
    xml: str | None = Field(
        default=None,
        min_length=1,
        max_length=1000000,
        description="Lokálně zpracovaný XML text; neodesílá se na portál.",
    )

    content_base64: str | None = Field(
        default=None,
        min_length=1,
        max_length=28000000,
        description=(
            "Původní bajty exportu v base64; otisk odpovídá skutečnému souboru."
        ),
    )

    @model_validator(mode="after")
    def single_source(self) -> "PreflightInput":
        if (self.xml is None) == (self.content_base64 is None):
            raise ValueError("Zadej právě jeden XML text nebo soubor v base64.")
        return self


class PreflightRead(DomainRead):
    collection_id: UUID
    sha256: str = Field(
        description="SHA-256 původních bajtů souboru; pro xml text se použije UTF-8."
    )
    well_formed: bool
    issue: Literal["xml_malformed", "xml_dtd_forbidden"] | None
    local_valid: bool = False
    profile_fields_checked: bool = False
    issues: list[ReportIssue] = Field(default_factory=list)
    external_validation_performed: Literal[False] = False
    official_schema_checked: Literal[False] = False
    sent_to_portal: Literal[False] = False
    portal_url: Literal["https://profa.msmt.cz/matrikas/"] = (
        "https://profa.msmt.cz/matrikas/"
    )


class TestResultCreate(IdempotentCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset(
        {"snapshot_revision", "file_type"}
    )
    legacy_default_field_sets: ClassVar[tuple[frozenset[str], ...]] = (
        frozenset({"file_type"}),
    )
    file_type: FileType = "SS.026"
    snapshot_revision: str | None = Field(
        default=None,
        pattern=r"^[0-9a-f]{64}$",
        description="Revize konkrétního snímku. Nutná při více shodných exportech.",
    )
    file_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    collection_revision: str = Field(pattern=r"^[0-9a-f]{64}$")
    reported_outcome: Literal["passed", "failed", "inconclusive"]
    evidence_reference: str = Field(min_length=1, max_length=1000)
    tested_at: datetime


class TestResultRead(DomainRead):
    collection_revision: str | None = None
    snapshot_revision: str | None = None
    id: UUID
    collection_id: UUID
    file_sha256: str
    reported_outcome: Literal["passed", "failed", "inconclusive"]
    evidence_reference: str
    tested_at: datetime
    recorded_by: UUID
    recorded_at: datetime
    system_verified: Literal[False] = False
    sent_to_portal_by_system: Literal[False] = False


class M8FileCheck(DomainInput):
    collection_revision: str = Field(pattern=r"^[0-9a-f]{64}$")
    snapshot_revision: str = Field(pattern=r"^[0-9a-f]{64}$")
    files: dict[FileType, Annotated[str, Field(pattern=r"^[0-9a-f]{64}$")]] = Field(
        min_length=1,
        max_length=3,
        description="SHA-256 původních bajtů každého souboru podle typu výkazu.",
    )


class M8FileEvidence(DomainRead):
    file_type: FileType
    sha256: str
    reported_outcome: Literal["passed", "failed", "inconclusive"] | None
    tested_at: datetime | None
    evidence_id: UUID | None


class M8FileCheckRead(DomainRead):
    collection_id: UUID
    collection_revision: str
    snapshot_id: UUID
    snapshot_revision: str
    profile_revision: str
    school_confirmation_id: UUID
    expert_confirmation_id: UUID
    files: list[M8FileEvidence]
    sent_to_portal: Literal[False] = False
    system_verified_external_outcome: Literal[False] = False


def external_result_order(row: dict[str, Any]) -> tuple[datetime, datetime, str]:
    # When test times tie, prefer the last recorded result consistently.
    return row["tested_at"], row["recorded_at"], str(row["id"])
