from datetime import date, datetime
from decimal import Decimal
from typing import Any, ClassVar, Literal
from uuid import UUID

from bod_core.domain.schemas import DomainRead
from bod_core.domain.workflows import record_revision
from bod_core.operations.schemas import IdempotentCommand, RevisionCommand
from pydantic import Field


class RetakePlanCreate(IdempotentCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset({"scheduled_on"})
    original_grade_id: UUID
    original_revision: str = Field(pattern=r"^[0-9a-f]{64}$")
    retake_grade_id: UUID
    retake_revision: str = Field(pattern=r"^[0-9a-f]{64}$")
    mode: Literal["replace", "include_both"]
    reason: str = Field(min_length=1, max_length=1000)
    scheduled_on: date | None = None


class RetakePlanRead(DomainRead):
    id: UUID
    original_grade_id: UUID
    retake_grade_id: UUID
    mode: Literal["replace", "include_both"]
    reason: str
    created_by: UUID
    created_at: datetime
    scheduled_on: date | None = None
    status: Literal["draft", "applied", "cancelled"] = "draft"
    applied_to_average: bool = False
    revision: str = ""
    decided_by: UUID | None = None
    decided_at: datetime | None = None


def plan_view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {
        "revision": record_revision(row),
        "applied_to_average": row["status"] == "applied",
    }


class RetakeDecision(RevisionCommand):
    original_revision: str = Field(pattern=r"^[0-9a-f]{64}$")
    retake_revision: str = Field(pattern=r"^[0-9a-f]{64}$")


class RetakeCancellation(RevisionCommand):
    reason: str = Field(min_length=1, max_length=1000)


class RetakeImpact(DomainRead):
    plan: RetakePlanRead
    original_revision: str
    retake_revision: str
    scope: Literal["all", "own"]
    average_before: Decimal | None
    average_after: Decimal | None
    included_before: list[UUID]
    included_after: list[UUID]
