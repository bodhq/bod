from datetime import date, datetime
from typing import Literal
from uuid import UUID

from bod_core.domain.schemas import DomainRead
from bod_core.operations.schemas import IdempotentCommand, RevisionCommand
from pydantic import Field, StrictBool


class RegistryStudentCreate(IdempotentCommand):
    first_name: str = Field(min_length=1, max_length=150)
    last_name: str = Field(min_length=1, max_length=150)


class ExistingStudentCreate(RevisionCommand):
    person_id: UUID


class RegistryStudentRead(DomainRead):
    link_state: Literal["missing", "unconfirmed", "confirmed", "conflict"] | None = None
    available_actions: list[str] = Field(default_factory=list)
    dm_user_id: UUID | None = None
    record_code: str | None = None
    account_id: UUID | None = None
    account_status: Literal["missing", "pending", "active", "inactive"] | None = None
    link_conflict: bool | None = None
    reporting_record_count: int | None = None
    registration_checked: bool = False
    person_id: UUID | None = None
    id: UUID
    first_name: str
    last_name: str
    linked_user_id: UUID | None = None
    account_first_name: str | None = None
    account_last_name: str | None = None
    account_name_status: Literal["unlinked", "incomplete", "matches", "differs"] = (
        "unlinked"
    )
    name_source: Literal["registry"] = "registry"
    revision: str | None = None
    created_by: UUID
    created_at: datetime
    registration_complete: bool = False
    registration_scope: Literal["ss_026_local_fields"] = "ss_026_local_fields"
    registration_profile_id: str = "cz_ss_026"
    registration_reference_date: date = date(2026, 9, 30)
    registration_error_count: int | None = None
    externally_validated: Literal[False] = False


class ChangeStudentAccount(RevisionCommand):
    legacy_default_fields = frozenset({"same_person_confirmed"})
    same_person_confirmed: StrictBool = Field(
        default=False,
        description=(
            "Správce ověřil, že obě ID patří téže fyzické osobě. "
            "Při změně přiřazení bude účet vyžadovat novou osobní aktivaci. "
            "Pro jinou osobu vydejte samostatný účet."
        ),
    )
    linked_user_id: UUID | None
    reason: str = Field(min_length=1, max_length=1000)


class CorrectStudentName(RevisionCommand):
    first_name: str = Field(min_length=1, max_length=150)
    last_name: str = Field(min_length=1, max_length=150)
    reason: str = Field(min_length=1, max_length=1000)
