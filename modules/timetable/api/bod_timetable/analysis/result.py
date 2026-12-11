from dataclasses import dataclass, field
from typing import Any
from uuid import UUID

from ..checks import TimetableIssue
from .schemas import AnalysisScope, MetricSource, MetricStatus, MetricUnit


# vypocet pouziva lehke hodnoty; verejny model overuje az vracene stranky API
@dataclass(slots=True)
class MetricValue:
    code: str
    unit: MetricUnit
    value: float | None
    denominator: float | None = None
    weight: float | None = None
    penalty: float | None = None
    status: MetricStatus = "verified"
    sources: list[MetricSource] = field(default_factory=list)
    parameters: dict[str, Any] = field(default_factory=dict)


@dataclass(slots=True)
class AnalysisResult:
    timetable_version_id: UUID
    revision: str
    scope: AnalysisScope
    metrics: list[MetricValue]
    total_metrics: int
    offset: int
    limit: int
    soft_penalty: float
    complete: bool
    data_gaps: list[str]
    total_issues: int
    issue_offset: int
    issue_limit: int
    issues: list[TimetableIssue]
