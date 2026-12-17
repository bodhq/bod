from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from bod_core.domain.schemas import DomainRead
from bod_core.domain.service import require
from bod_core.domain.workflows import record_revision
from bod_core.operations.schemas import IdempotentCommand, RevisionCommand
from pydantic import Field


class OrganizationCreate(IdempotentCommand):
    name: str = Field(min_length=1, max_length=250)
    red_izo: str = Field(pattern=r"^[0-9]{9}$")
    founder: str = Field(min_length=1, max_length=250)


class OrganizationUpdate(RevisionCommand):
    name: str = Field(min_length=1, max_length=250)
    red_izo: str = Field(pattern=r"^[0-9]{9}$")
    founder: str = Field(min_length=1, max_length=250)
    reason: str = Field(min_length=1, max_length=1000)


class OrganizationRead(DomainRead):
    id: UUID
    name: str
    red_izo: str
    founder: str
    created_by: UUID
    created_at: datetime
    revision: str
    verification_status: Literal["unverified"] = "unverified"


class InstitutionCreate(IdempotentCommand):
    organization_id: UUID
    name: str = Field(min_length=1, max_length=250)
    izo: str = Field(pattern=r"^[0-9]{9}$")
    kind: str = Field(min_length=1, max_length=100)
    activity_codes: list[str] = Field(default_factory=list, max_length=100)


class InstitutionUpdate(RevisionCommand):
    name: str = Field(min_length=1, max_length=250)
    izo: str = Field(pattern=r"^[0-9]{9}$")
    kind: str = Field(min_length=1, max_length=100)
    activity_codes: list[str] = Field(default_factory=list, max_length=100)
    reason: str = Field(min_length=1, max_length=1000)


class InstitutionRead(DomainRead):
    id: UUID
    organization_id: UUID
    name: str
    izo: str
    kind: str
    activity_codes: list[str]
    created_by: UUID
    created_at: datetime
    revision: str
    verification_status: Literal["unverified"] = "unverified"


def view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {"revision": record_revision(row)}


def validate_activities(values: list[str]) -> None:
    require(
        len(values) == len(set(values))
        and all(value.strip() == value and 0 < len(value) <= 100 for value in values),
        "Činnosti musí mít jedinečné neprázdné kódy bez krajních mezer.",
        reason="registry_activity_codes_invalid",
    )
