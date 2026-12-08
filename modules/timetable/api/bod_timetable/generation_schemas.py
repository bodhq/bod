from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from bod_core.domain.schemas import DomainRead
from pydantic import Field, StrictBool, StrictInt

from .checks import TimetableIssue
from .planning_schemas import AssignmentWeekPlacement, PlanningCommand, ScoreComponent

MAX_ASSIGNMENTS = 200
MAX_CYCLE_WEEKS = 8
MAX_SEARCH_DEPTH = 800
MAX_TIME_SECONDS = 300
MAX_NODES = 1000000


class GenerationCapabilities(DomainRead):
    modes: list[Literal["fill", "improve", "full"]] = ["fill", "improve", "full"]
    max_selected_assignments: int = MAX_ASSIGNMENTS
    assignment_limit_scope: Literal["selection_with_block_members"] = (
        "selection_with_block_members"
    )
    max_cycle_weeks: int = MAX_CYCLE_WEEKS
    max_search_depth: int = MAX_SEARCH_DEPTH
    search_depth_basis: str = "assignment_week_scopes_plus_required_periods"
    max_time_limit_seconds: int = MAX_TIME_SECONDS
    max_node_limit: int = MAX_NODES
    default_time_limit_seconds: int = 30
    default_node_limit: int = 10000


class GenerationRequest(PlanningCommand):
    mode: Literal["fill", "improve", "full"] = "fill"
    teaching_assignment_ids: list[UUID] = Field(
        default_factory=list, max_length=MAX_ASSIGNMENTS
    )
    time_limit_seconds: StrictInt = Field(default=30, ge=1, le=MAX_TIME_SECONDS)
    node_limit: StrictInt = Field(default=10000, ge=1, le=MAX_NODES)


class GenerationAccept(PlanningCommand):
    confirm_warnings: StrictBool = False


class GenerationResult(DomainRead):
    can_accept: bool = False
    blocking_reasons: list[str] = Field(default_factory=list)
    confirmation_required: bool = False
    acceptance_warnings: list[TimetableIssue] = Field(default_factory=list)
    optimality_proven: bool = False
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
    error_context: dict[str, Any] | None = None
    termination_reason: str | None = None
    accepted_at: datetime | None = None
    accepted_operation_id: UUID | None = None
    has_result: bool = False


class GenerationResultPage(DomainRead):
    run: GenerationRunRead
    result: GenerationResult | None
    total_replacements: int
    total_differences: int
    offset: int
    limit: int
