from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.operations.schemas import IdempotentCommand
from pydantic import Field

Severity = Literal["error", "warning", "human_review"]


class ConstraintCreate(IdempotentCommand):
    min_weight: Decimal = Field(gt=0, max_digits=12, decimal_places=4)
    max_weight: Decimal = Field(gt=0, max_digits=12, decimal_places=4)
    allowed_values: list[str] = Field(min_length=1, max_length=100)
    severity: Severity


class ConstraintRead(DomainRead):
    id: UUID
    policy_draft_id: UUID
    min_weight: Decimal
    max_weight: Decimal
    allowed_values: list[str]
    severity: Severity
    created_by: UUID
    created_at: datetime
    enforced: Literal[False] = False


class CheckGrade(DomainInput):
    weight: Decimal = Field(gt=0, max_digits=12, decimal_places=4)
    scale: list[str] = Field(min_length=1, max_length=20)


class Finding(DomainRead):
    code: Literal[
        "weight_below_minimum", "weight_above_maximum", "scale_value_not_allowed"
    ]
    severity: Severity
    field: Literal["weight", "scale"]
    value: str | None = None


class DraftCheck(DomainRead):
    policy_draft_id: UUID
    enforced: Literal[False] = False
    findings: list[Finding]
