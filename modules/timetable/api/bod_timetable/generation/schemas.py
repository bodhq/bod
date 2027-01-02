from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from bod_core.domain.schemas import DomainRead
from pydantic import Field, StrictBool, StrictInt

from ..checks import TimetableIssue
from ..management import VersionOverview
from ..planning_schemas import (
    MAX_PLACEMENT_SCOPES,
    AssignmentWeekPlacement,
    PlanningCommand,
    ScoreComponent,
)

MAX_CYCLE_WEEKS = 8
MAX_ASSIGNMENTS = MAX_PLACEMENT_SCOPES // MAX_CYCLE_WEEKS
MAX_TIME_SECONDS = 604800
MAX_NODES = 1000000
MAX_QUALITY_POINTS = 256


class GenerationCapabilities(DomainRead):
    modes: list[Literal["fill", "improve", "full"]] = ["fill", "improve", "full"]
    max_selected_assignments: int = MAX_ASSIGNMENTS
    assignment_limit_scope: Literal["selection_with_block_members"] = (
        "selection_with_block_members"
    )
    max_cycle_weeks: int = MAX_CYCLE_WEEKS
    solver: Literal["cp_sat"] = "cp_sat"
    max_time_limit_seconds: int = MAX_TIME_SECONDS
    max_node_limit: int = MAX_NODES
    default_time_limit_seconds: int | None = None
    default_node_limit: int | None = None


class GenerationRequest(PlanningCommand):
    mode: Literal["fill", "improve", "full"] = "fill"
    teaching_assignment_ids: list[UUID] = Field(
        default_factory=list, max_length=MAX_ASSIGNMENTS
    )
    time_limit_seconds: StrictInt | None = Field(
        default=None, ge=1, le=MAX_TIME_SECONDS
    )
    node_limit: StrictInt | None = Field(default=None, ge=1, le=MAX_NODES)


class GenerationAccept(PlanningCommand):
    confirm_warnings: StrictBool = False
    result_revision: str = Field(min_length=1)


GenerationPhase = Literal[
    "preparing",
    "modeling",
    "feasibility",
    "seeding",
    "local_search",
    "global_search",
    "validating",
]


class GenerationSearchProgress(DomainRead):
    phase: GenerationPhase
    changed_at: datetime
    cycle: int = Field(default=0, ge=0)


class GenerationQualityPoint(DomainRead):
    attempt: int = Field(default=1, ge=1)
    recorded_at: datetime
    complete: bool
    placed_periods: int | None = None
    required_periods: int | None = None
    missing_rooms: int = Field(ge=0)
    soft_penalty: float


class GenerationSearchStatistics(DomainRead):
    objective: float = Field(allow_inf_nan=False)
    best_bound: float = Field(allow_inf_nan=False)
    relative_gap: float = Field(ge=0, allow_inf_nan=False)
    optimality_proven: bool = False


class GenerationResult(DomainRead):
    calculation_version: str | None = None
    search_statistics: GenerationSearchStatistics | None = None
    quality_history: list[GenerationQualityPoint] = Field(
        default_factory=list, max_length=MAX_QUALITY_POINTS
    )
    progress_tracking_started_at: datetime | None = None
    last_improvement_at: datetime | None = None
    improvement_count: int = Field(default=0, ge=0)
    can_accept: bool = False
    blocking_reasons: list[str] = Field(default_factory=list)
    confirmation_required: bool = False
    acceptance_warnings: list[TimetableIssue] = Field(default_factory=list)
    optimality_proven: bool = False
    replacements: list[AssignmentWeekPlacement]
    placed_periods: int | None = None
    required_periods: int | None = None
    soft_penalty: float
    score_breakdown: list[ScoreComponent]
    issues: list[TimetableIssue]
    complete: bool
    verification_complete: bool
    checked_rules: list[str]
    unsupported_rules: list[str]
    differences: list[dict[str, Any]]


class GenerationRunRead(DomainRead):
    search_progress: GenerationSearchProgress | None = None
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


class GenerationPlacementChanges(DomainRead):
    changed: int
    added: int
    removed: int


class GenerationResultPage(DomainRead):
    placement_changes: GenerationPlacementChanges | None = None
    result_revision: str | None = None
    run: GenerationRunRead
    result: GenerationResult | None
    total_replacements: int
    total_differences: int
    offset: int
    limit: int


class GenerationAffectedPeople(DomainRead):
    teachers: int = Field(ge=0)
    students: int = Field(ge=0)


class GenerationQuality(DomainRead):
    soft_penalty: float
    gap_penalty: float
    late_end_penalty: float
    gaps: GenerationAffectedPeople | None = None
    late_ends: GenerationAffectedPeople | None = None
    room_transfers: GenerationAffectedPeople | None = None
    room_transfer_pairs: int | None = Field(default=None, ge=0)


class GenerationPreviewGroup(DomainRead):
    id: UUID
    name: str
    source_class_id: UUID | None
    scope_ids: list[UUID]


class GenerationPreview(DomainRead):
    run_id: UUID
    result_revision: str
    input_revision: str
    current_revision: str
    groups: list[GenerationPreviewGroup]
    before: VersionOverview
    after: VersionOverview
    before_quality: GenerationQuality
    after_quality: GenerationQuality
    issues: list[TimetableIssue]
