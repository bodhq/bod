from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from bod_core.domain.schemas import DomainRead
from pydantic import Field, StrictInt

from .checks import TimetableIssue
from .planning_schemas import AssignmentWeekPlacement, PlanningCommand, ScoreComponent


class GenerationRequest(PlanningCommand):
    mode: Literal["fill", "improve", "full"] = "fill"
    teaching_assignment_ids: list[UUID] = Field(default_factory=list, max_length=200)
    time_limit_seconds: StrictInt = Field(default=30, ge=1, le=300)
    node_limit: StrictInt = Field(default=10000, ge=1, le=1000000)


class GenerationResult(DomainRead):
    replacements: list[AssignmentWeekPlacement]
    soft_penalty: float
    score_breakdown: list[ScoreComponent]
    issues: list[TimetableIssue]
    complete: bool
    verification_complete: bool
    checked_rules: list[str]
    unsupported_rules: list[str]
    differences: list[dict[str, Any]]


class GenerationRunRead(DomainRead):
    id: UUID
    timetable_version_id: UUID
    created_by: UUID
    revision: str
    request: dict[str, Any]
    status: Literal[
        "queued",
        "running",
        "succeeded",
        "infeasible",
        "timed_out",
        "cancelled",
        "failed",
        "interrupted",
    ]
    cancel_requested: bool
    evaluated_nodes: int
    attempt: int
    created_at: datetime
    started_at: datetime | None
    heartbeat_at: datetime | None
    finished_at: datetime | None
    error_reason: str | None
    has_result: bool = False


class GenerationResultPage(DomainRead):
    run: GenerationRunRead
    result: GenerationResult | None
    total_replacements: int
    total_differences: int
    offset: int
    limit: int
