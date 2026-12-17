from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal
from uuid import UUID

from bod_core.domain.schemas import DomainRead
from bod_core.domain.workflows import record_revision
from bod_core.operations.schemas import IdempotentCommand, RevisionCommand
from pydantic import Field, StrictFloat


class AssessmentRead(DomainRead):
    id: UUID
    group_id: UUID
    subject_id: UUID
    title: str
    kind: str
    period_from: date
    period_to: date
    graded_on: date
    scale: list[str]
    scale_values: dict[str, float]
    weight: Decimal
    status: Literal["draft", "published"]
    created_by: UUID
    created_at: datetime
    published_at: datetime | None
    revision: str


def view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {"revision": record_revision(revision_data(row))}


def revision_data(row: dict[str, Any]) -> dict[str, Any]:
    return row | {"weight": Decimal(str(row["weight"])).quantize(Decimal("0.0001"))}


class AssessmentCreate(IdempotentCommand):
    group_id: UUID
    subject_id: UUID
    title: str = Field(min_length=1, max_length=200)
    kind: str = Field(pattern=r"^[a-z][a-z0-9_]{0,49}$")
    period_from: date
    period_to: date
    graded_on: date
    scale: list[str] = Field(min_length=1, max_length=20)
    scale_values: dict[str, StrictFloat] = Field(default_factory=dict)
    weight: Decimal = Field(default=Decimal("1"), gt=0, max_digits=12, decimal_places=4)


class AssessmentDraftUpdate(RevisionCommand):
    title: str = Field(min_length=1, max_length=200)
    kind: str = Field(pattern=r"^[a-z][a-z0-9_]{0,49}$")
    period_from: date
    period_to: date
    graded_on: date
    scale: list[str] = Field(min_length=1, max_length=20)
    scale_values: dict[str, StrictFloat] = Field(default_factory=dict)
    weight: Decimal = Field(default=Decimal("1"), gt=0, max_digits=12, decimal_places=4)
