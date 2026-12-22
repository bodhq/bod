from datetime import date, datetime
from typing import Any, ClassVar, Literal
from uuid import UUID

from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainRead
from bod_core.domain.workflows import record_revision
from bod_core.operations.schemas import IdempotentCommand
from pydantic import EmailStr, Field


class CollectionCreate(IdempotentCommand):
    variants: list[Literal["a", "b", "L0+H", "M8a"]] = Field(
        default_factory=list, max_length=4
    )
    legacy_default_field_sets: ClassVar[tuple[frozenset[str], ...]] = (
        frozenset({"variants"}),
    )

    legacy_default_fields: ClassVar[frozenset[str]] = frozenset(
        {
            "variants",
            "profile_id",
            "school_part",
            "contact_name",
            "contact_email",
            "contact_phone",
        }
    )
    profile_id: Literal["cz_ss_026"] | None = None
    school_part: str | None = Field(default=None, pattern=r"^[0-9]{2}$")
    contact_name: str | None = Field(default=None, min_length=1, max_length=250)
    contact_email: EmailStr | None = None
    contact_phone: str | None = Field(default=None, min_length=1, max_length=100)
    institution_id: UUID
    collection_code: str = Field(min_length=1, max_length=100)
    reference_date: date
    code_list_version_ids: list[UUID] = Field(default_factory=list, max_length=100)


class CollectionRead(DomainRead):
    id: UUID
    institution_id: UUID
    collection_code: str
    reference_date: date
    code_list_version_ids: list[UUID]
    created_by: UUID
    created_at: datetime
    revision: str
    status: Literal["preparing", "validated", "invalid"] = "preparing"
    export_available: bool = False
    profile_id: str | None = None
    school_part: str | None = None
    snapshot_id: UUID | None = None
    local_validation_completed: bool = False
    external_validation_performed: Literal[False] = False
    sent_to_portal: Literal[False] = False


class CollectionIssue(DomainRead):
    code: str
    severity: Literal["error", "warning"] = "error"
    field: str | None = None
    person_id: str | None = None
    student_id: str | None = None
    record_id: str | None = None
    path: list[str] = Field(default_factory=list)
    context: dict[str, Any] = Field(default_factory=dict)


class CollectionValidation(DomainRead):
    collection_id: UUID
    revision: str
    export_available: bool = False
    snapshot_id: UUID | None = None
    local_validation_completed: bool = False
    official_schema_checked: Literal[False] = False
    external_validation_performed: Literal[False] = False
    sent_to_portal: Literal[False] = False
    issues: list[CollectionIssue]


def view(
    row: dict[str, Any],
    repo: DomainRepository | None = None,
    *,
    can_export: bool = False,
) -> dict[str, Any]:
    base = row | {"revision": record_revision(row)}
    if repo is not None:
        snapshots = repo.rows("registry_collection_snapshots", collection_id=row["id"])
        if snapshots:
            snapshot = max(snapshots, key=lambda item: item["number"])
            valid = not any(
                issue["severity"] == "error" for issue in snapshot["issues"]
            )
            base |= {
                "snapshot_id": snapshot["id"],
                "status": "validated" if valid else "invalid",
                "local_validation_completed": True,
                "export_available": can_export
                and valid
                and snapshot["encrypted_export"] is not None,
            }
    return base
