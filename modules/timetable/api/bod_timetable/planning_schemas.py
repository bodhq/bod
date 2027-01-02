from datetime import date
from typing import Annotated, Any, Literal
from uuid import UUID

from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.exceptions import ErrorCode, ValidationIssue
from pydantic import Field, StrictInt

from .checks import TimetableIssue
from .schemas import (
    TeachingCycleStepsRead,
    TeachingCycleWeeksRead,
    TeachingPlanCalendarWeeksRead,
    TimetableEntriesRead,
)

Revision = Annotated[str, Field(pattern=r"^[0-9a-f]{64}$")]
MAX_PLACEMENT_SCOPES = 40_000


class PlanningErrorContext(DomainRead):
    expected_revision: Revision | None = None
    current_revision: Revision | None = None
    target_id: UUID | None = None
    command_id: UUID | None = None
    teaching_plan_id: UUID | None = None
    cycle_week_id: UUID | None = None
    entry_id: UUID | None = None
    block_id: UUID | None = None
    missing_assignment_ids: list[UUID] = Field(default_factory=list)
    issues: list[TimetableIssue] = Field(default_factory=list)


class PlanningErrorDetail(DomainRead):
    code: ErrorCode
    message: str
    details: list[ValidationIssue] | None = None
    reason: str | None = None
    context: dict[str, Any] | None = None


class PlanningErrorResponse(DomainRead):
    error: PlanningErrorDetail


class PlanningCommand(DomainInput):
    command_id: UUID
    expected_revision: Revision

    def command_data(self) -> dict[str, Any]:
        return self.model_dump(mode="json")


class PlacementTerm(DomainInput):
    entry_id: UUID | None = None
    day_of_week: StrictInt = Field(ge=1, le=7)
    time_slot_id: UUID
    room_id: UUID | None = None


class PlacementTarget(DomainInput):
    teaching_assignment_id: UUID
    cycle_week_id: UUID


class AssignmentWeekPlacement(PlacementTarget):
    terms: list[PlacementTerm] = Field(max_length=112)


class ApplyPlacements(PlanningCommand):
    replacements: list[AssignmentWeekPlacement] = Field(
        min_length=1, max_length=MAX_PLACEMENT_SCOPES
    )


class PlacementResult(DomainRead):
    operation_id: UUID | None = None
    command_id: UUID
    timetable_version_id: UUID
    revision: Revision
    entries: list[TimetableEntriesRead]


class RecommendationRequest(PlacementTarget):
    moving_entry_ids: list[UUID] = Field(default_factory=list, max_length=100)
    limit: StrictInt = Field(default=10, ge=1, le=50)
    max_evaluations: StrictInt = Field(default=100, ge=1, le=1000)


class ScoreComponent(DomainRead):
    preference_id: UUID | None
    code: str
    weight: int | None
    violation_units: float
    penalty: float
    teaching_assignment_ids: list[UUID]


class PlacementRecommendation(DomainRead):
    replacements: list[AssignmentWeekPlacement]
    soft_penalty: float
    penalty_delta: float
    score_breakdown: list[ScoreComponent]
    reasons: list[TimetableIssue]
    verification_complete: bool = Field(
        description=(
            "Úplnost v rozsahu scope.checked_rules. "
            "Pravidla scope.unsupported_rules nejsou ověřena."
        )
    )
    concrete_lesson_count: int


class VerificationScope(DomainRead):
    date_from: date
    date_to: date
    targets: list[PlacementTarget]
    checked_rules: list[str]
    unsupported_rules: list[str]


class RecommendationResult(DomainRead):
    timetable_version_id: UUID
    revision: Revision
    scope: VerificationScope
    candidates: list[PlacementRecommendation]
    evaluated_candidates: int
    search_complete: bool
    termination_reason: Literal[
        "complete", "evaluation_limit", "time_limit", "no_remaining_load"
    ]
    rejected_reasons: list[TimetableIssue]


class CycleWeekDefinition(DomainInput):
    id: UUID | None = None
    code: str = Field(min_length=1, max_length=20)
    name: str | None = Field(default=None, min_length=1, max_length=100)


class CycleStepDefinition(DomainInput):
    week_code: str = Field(min_length=1, max_length=20)
    duration_weeks: StrictInt = Field(default=1, ge=1, le=52)


class ReplaceCycle(PlanningCommand):
    cycle_anchor_monday: date
    weeks: list[CycleWeekDefinition] = Field(min_length=1, max_length=52)
    steps: list[CycleStepDefinition] = Field(min_length=1, max_length=104)


class CycleOverview(DomainRead):
    teaching_plan_id: UUID
    revision: Revision
    cycle_anchor_monday: date
    weeks: list[TeachingCycleWeeksRead]
    steps: list[TeachingCycleStepsRead]
    calendar: list[TeachingPlanCalendarWeeksRead]


class CycleResult(CycleOverview):
    command_id: UUID
