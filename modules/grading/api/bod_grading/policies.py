from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal
from uuid import UUID

from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainRead
from bod_core.operations.schemas import RevisionCommand
from bod_core.operations.service import digest
from fastapi.encoders import jsonable_encoder
from pydantic import Field

from .schemas import CreateGrade


class ApprovePolicy(RevisionCommand):
    allow_exceptions: bool = False
    classification_values: list[str] = Field(
        default_factory=lambda: ["1", "2", "3", "4", "5"], min_length=1, max_length=20
    )
    reason: str = Field(min_length=1, max_length=10000)


class ApprovedPolicyRead(DomainRead):
    id: UUID
    draft_id: UUID
    series_id: UUID
    version: int
    previous_id: UUID | None
    school_year_id: UUID
    subject_id: UUID | None
    effective_from: date
    effective_to: date
    snapshot: dict[str, Any]
    allow_exceptions: bool
    classification_values: list[str]
    approval_reason: str
    approved_by: UUID
    approved_at: datetime
    revision: str
    status: Literal["approved"] = "approved"
    enforced: Literal[True] = True


class PolicyApprovalPreview(DomainRead):
    draft_id: UUID
    revision: str
    constraints_available: bool
    confirmation_available: bool
    blockers: list[str]
    snapshot: dict[str, Any]


def approval_preview(repo: DomainRepository, draft_id: UUID) -> PolicyApprovalPreview:
    draft = repo.one("grading_policy_drafts", id=draft_id)
    rows = repo.rows("grading_policy_constraint_drafts", policy_draft_id=draft_id)
    constraints = rows[0] if rows else None
    if constraints:
        constraints = constraints | {
            key: str(Decimal(str(constraints[key])).quantize(Decimal("0.0001")))
            for key in ("min_weight", "max_weight")
        }
    snapshot = jsonable_encoder({"draft": draft, "constraints": constraints})
    blockers = []
    if constraints is None:
        blockers.append("grading_policy_constraints_required")
    approved = repo.rows("approved_grading_policies", series_id=draft["series_id"])
    if any(row["version"] >= draft["version"] for row in approved):
        blockers.append("grading_policy_version_already_approved")
    for row in repo.rows(
        "approved_grading_policies", school_year_id=draft["school_year_id"]
    ):
        if (
            row["subject_id"] == draft["subject_id"]
            and row["series_id"] != draft["series_id"]
            and row["effective_from"] < draft["effective_to"]
            and draft["effective_from"] < row["effective_to"]
        ):
            blockers.append("grading_policy_scope_overlap")
            break
    return PolicyApprovalPreview(
        draft_id=draft_id,
        revision=digest(
            {
                "snapshot": snapshot,
                "approved": sorted(approved, key=lambda row: row["version"]),
                "blockers": blockers,
            }
        ),
        constraints_available=constraints is not None,
        confirmation_available=not blockers,
        blockers=blockers,
        snapshot=snapshot,
    )


class ApproveException(CreateGrade):
    expected_policy_revision: str = Field(pattern=r"^[0-9a-f]{64}$")
    justification: str = Field(min_length=1, max_length=10000)


class PolicyExceptionRead(DomainRead):
    id: UUID
    policy_id: UUID
    student_id: UUID
    grade_signature: str
    grade_data: dict[str, Any]
    justification: str
    approved_by: UUID
    approved_at: datetime
    expires_at: datetime
    used_by_grade_id: UUID | None
    revoked_at: datetime | None
    revision: str


class ExceptionSummary(DomainRead):
    id: UUID
    policy_id: UUID
    student_id: UUID
    status: Literal["active", "expired", "used", "revoked"]
    approved_at: datetime
    expires_at: datetime
    used_by_grade_id: UUID | None
    revision: str
