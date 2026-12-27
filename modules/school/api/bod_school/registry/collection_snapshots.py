from datetime import UTC, datetime
from typing import Any, ClassVar, Literal
from uuid import UUID

from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainRead
from bod_core.domain.service import instant
from bod_core.domain.workflows import record_revision
from bod_core.operations.schemas import IdempotentCommand
from pydantic import Field, field_validator

from .report_profile import ReportIssue, decrypt
from .supplements import SupplementInput, SupplementType
from .test_preflight import external_result_order


class CollectionSupport(DomainRead):
    supported: bool
    reasons: list[str]
    next_action: Literal["prepare", "review_configuration", "external_processing"]


class SnapshotPreview(DomainRead):
    collection_id: UUID
    profile_id: str
    profile_revision: str
    source_revision: str
    confirmation_available: bool
    export_available: bool
    record_count: int
    student_count: int
    issues: list[ReportIssue]
    local_validation: Literal["official_field_specification_and_code_lists"] = (
        "official_field_specification_and_code_lists"
    )
    official_schema_checked: Literal[False] = False
    external_validation_performed: Literal[False] = False
    sent_to_portal: Literal[False] = False


class CreateSnapshot(IdempotentCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset({"supplements"})
    supplements: SupplementInput | None = None
    expected_source_revision: str = Field(pattern=r"^[0-9a-f]{64}$")


class SupplementExport(DomainRead):
    version: SupplementType
    filename: str
    sha256: str
    reported_external_outcome: Literal["passed", "failed", "inconclusive"] | None = None
    reported_external_evidence_id: UUID | None = None


class SnapshotRead(DomainRead):
    supplementary_exports: list[SupplementExport] = Field(default_factory=list)
    id: UUID
    collection_id: UUID
    number: int
    profile_id: str
    profile_revision: str
    source_revision: str
    created_by: UUID
    created_at: datetime
    revision: str
    local_validation_completed: Literal[True] = True
    local_validation_passed: bool
    official_schema_checked: Literal[False] = False
    export_available: bool
    export_sha256: str | None
    filename: str | None
    issues: list[ReportIssue]
    external_validation_performed: Literal[False] = False
    reported_ministry_outcome: Literal["accepted", "rejected"] | None = None
    reported_ministry_receipt_id: UUID | None = None
    system_verified_external_outcome: Literal[False] = False
    sent_to_portal: Literal[False] = False
    reported_external_outcome: Literal["passed", "failed", "inconclusive"] | None = None
    reported_external_evidence_id: UUID | None = None
    record_count: int
    student_count: int
    evidence: dict[str, Any] | None = None


class ReportReceipt(IdempotentCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset(
        {"corrects_id", "correction_reason"}
    )
    corrects_id: UUID | None = None
    correction_reason: str | None = Field(default=None, min_length=1, max_length=500)
    file_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    reported_outcome: Literal["accepted", "rejected"]
    evidence_reference: str = Field(min_length=1, max_length=1000)


class ReceiptRead(DomainRead):
    corrects_id: UUID | None = None
    correction_reason: str | None = None
    id: UUID
    snapshot_id: UUID
    file_sha256: str
    reported_outcome: Literal["accepted", "rejected"]
    evidence_reference: str
    recorded_by: UUID
    recorded_at: datetime
    system_verified: Literal[False] = False

    @field_validator("recorded_at")
    @classmethod
    def normalize_timestamp(cls, value: datetime) -> datetime:
        return instant(value).astimezone(UTC)


def snapshot_view(
    repo: DomainRepository, row: dict[str, Any], *, include_evidence: bool = False
) -> dict[str, Any]:
    payload = decrypt(row["encrypted_payload"])
    exports = payload.pop("supplementary_exports", {})
    # Even evidence readers cannot download these files without EXPORT.
    payload.pop("supplements", None)
    if include_evidence:
        # starsi snimky mohou obsahovat historii i za jine casti skoly
        relevant = {
            issue["student_id"]
            for issue in row["issues"]
            if issue["code"] == "registry_student_reporting_data_missing"
            and issue.get("student_id")
        }
        for record in payload["records"]:
            record["attributes"]["RODC"] = None
            relevant.add(record["student_id"])
        if "study_events" in payload:
            payload["study_events"] = [
                event
                for event in payload["study_events"]
                if event["student_id"] in relevant
            ]
    passed = not any(issue["severity"] == "error" for issue in row["issues"])
    revision = record_revision(row)
    results = (
        repo.rows(
            "registry_external_test_results",
            collection_id=row["collection_id"],
            file_sha256=row["export_sha256"],
        )
        if row["export_sha256"]
        else []
    )
    # Historical results carried no revision. Only show them if the digest
    # identifies one snapshot in this collection.
    unique_legacy_match = (
        any(item["snapshot_revision"] is None for item in results)
        and len(
            repo.rows(
                "registry_collection_snapshots",
                collection_id=row["collection_id"],
                export_sha256=row["export_sha256"],
            )
        )
        == 1
    )
    reported = max(
        (
            item
            for item in results
            if item["snapshot_revision"] == revision
            or (unique_legacy_match and item["snapshot_revision"] is None)
        ),
        key=external_result_order,
        default=None,
    )
    metadata = []
    for version, item in exports.items():
        outcome = max(
            repo.rows(
                "registry_external_test_results",
                collection_id=row["collection_id"],
                snapshot_revision=revision,
                file_sha256=item["sha256"],
            ),
            key=external_result_order,
            default=None,
        )
        metadata.append(
            {
                "version": version,
                "filename": item["filename"],
                "sha256": item["sha256"],
                "reported_external_outcome": outcome["reported_outcome"]
                if outcome
                else None,
                "reported_external_evidence_id": outcome["id"] if outcome else None,
            }
        )
    receipt = max(
        repo.rows("registry_ministry_receipts", snapshot_id=row["id"]),
        key=lambda r: (r["recorded_at"], r["id"]),
        default=None,
    )
    return row | {
        "revision": revision,
        "supplementary_exports": metadata,
        "local_validation_passed": passed,
        "export_available": row["encrypted_export"] is not None and passed,
        "record_count": len(payload["records"]),
        "student_count": len({record["student_id"] for record in payload["records"]}),
        "evidence": payload if include_evidence else None,
        "reported_ministry_outcome": receipt["reported_outcome"] if receipt else None,
        "reported_ministry_receipt_id": receipt["id"] if receipt else None,
        "reported_external_outcome": reported["reported_outcome"] if reported else None,
        "reported_external_evidence_id": reported["id"] if reported else None,
    }
