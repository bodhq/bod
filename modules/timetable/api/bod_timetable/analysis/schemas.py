from datetime import date
from typing import Any, Literal
from uuid import UUID

from bod_core.domain.schemas import DomainRead
from pydantic import Field

from ..checks import TimetableIssue

CALCULATION_VERSION = "timetable-analysis-4"


class MetricSource(DomainRead):
    entry_ids: list[UUID] = Field(default_factory=list)
    teaching_assignment_ids: list[UUID] = Field(default_factory=list)
    dates: list[date] = Field(default_factory=list)
    cycle_week_id: UUID | None = None
    subject_id: UUID | None = None


class TimetableMetric(DomainRead):
    code: str
    unit: Literal["periods", "minutes", "count", "ratio", "penalty"]
    value: float | None
    denominator: float | None = None
    weight: float | None = None
    penalty: float | None = None
    status: Literal["verified", "incomplete", "not_evaluated"] = "verified"
    sources: list[MetricSource] = Field(default_factory=list)
    parameters: dict[str, Any] = Field(default_factory=dict)


class AnalysisScope(DomainRead):
    kind: Literal["actual_dates"] = "actual_dates"
    date_from: date
    date_to: date
    entity_type: Literal["school", "class", "group", "teacher", "room"]
    entity_id: UUID | None
    calculation_version: str = CALCULATION_VERSION
    scoring_signature: str
    rules: list[str]
    unsupported_rules: list[str]


class TimetableAnalysis(DomainRead):
    timetable_version_id: UUID
    revision: str
    scope: AnalysisScope
    metrics: list[TimetableMetric]
    total_metrics: int
    offset: int
    limit: int
    soft_penalty: float
    complete: bool
    data_gaps: list[str]
    total_issues: int
    issue_offset: int = 0
    issue_limit: int = 100
    issues: list[TimetableIssue]


ReadinessStatus = Literal[
    "proven_shortage", "incomplete", "not_proven", "verified_bound"
]


ReadinessResource = Literal[
    "teacher", "room_type", "assignment", "block", "group", "calendar"
]


class ReadinessFinding(DomainRead):
    code: str
    status: ReadinessStatus
    resource_type: ReadinessResource
    resource_id: UUID | None = None
    room_type_code: str | None = None
    cycle_week_id: UUID | None = None
    required_periods: int | None = None
    available_periods: int | None = None
    teaching_assignment_ids: list[UUID] = Field(default_factory=list)
    issues: list[TimetableIssue] = Field(default_factory=list)
    parameters: dict[str, Any] = Field(default_factory=dict)


class SchoolReadiness(DomainRead):
    timetable_version_id: UUID
    revision: str
    calculation_version: str = CALCULATION_VERSION
    feasibility_proven: bool = False
    total_findings: int
    blocking_count: int
    incomplete_count: int
    status_counts: dict[str, int]
    findings: list[ReadinessFinding]
    total: int
    offset: int
    limit: int
