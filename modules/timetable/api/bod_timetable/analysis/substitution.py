from collections import Counter
from dataclasses import dataclass
from datetime import date
from typing import Any
from uuid import UUID

from bod_core.domain.schemas import DomainRead

from ..checks import (
    TimetableIssue,
    block_occurrence_issues,
    lesson_issues,
    summarize_issues,
)
from ..preferences import consecutive_occurrence_issues
from ..repository import PlanningSnapshot, content_hash


class SubstitutionIssueChanges(DomainRead):
    introduced: list[TimetableIssue]
    existing: list[TimetableIssue]
    resolved: list[TimetableIssue]


@dataclass(frozen=True)
class SubstitutionScope:
    dates: frozenset[date]
    scheduled_dates: frozenset[date]
    entry_ids: frozenset[UUID]
    teacher_ids: frozenset[UUID]
    student_ids: frozenset[UUID]

    @classmethod
    def from_lessons(cls, lessons: list[dict[str, Any]]) -> "SubstitutionScope":
        return cls(
            dates=frozenset(row["starts_at"].date() for row in lessons),
            scheduled_dates=frozenset(row["scheduled_date"] for row in lessons),
            entry_ids=frozenset(row["timetable_entry_id"] for row in lessons),
            teacher_ids=frozenset(row["teacher_id"] for row in lessons),
            student_ids=frozenset().union(*(row["students"] for row in lessons)),
        )


def substitution_findings(
    snapshot: PlanningSnapshot,
    lessons: list[dict[str, Any]],
    scope: SubstitutionScope,
) -> list[TimetableIssue]:
    daily = [row for row in lessons if row["starts_at"].date() in scope.dates]
    active = [row for row in daily if row["change_type"] != "cancelled"]
    # zmena muze vytvorit presun mezi dvema sousednimi hodinami bez puvodni hodiny
    affected = scope.entry_ids | {
        row["timetable_entry_id"]
        for row in daily
        if row["teacher_id"] in scope.teacher_ids
        or scope.student_ids.intersection(row["students"])
    }
    findings = [
        issue
        for issue in [
            *lesson_issues(snapshot, active, include_warnings=True),
            *consecutive_occurrence_issues(snapshot, active),
        ]
        if affected.intersection(issue.entry_ids)
    ]
    # synchronizovany blok porovnavame i s partnery presunutymi do jineho dne
    findings.extend(
        issue
        for issue in block_occurrence_issues(snapshot, lessons)
        if scope.entry_ids.intersection(issue.entry_ids)
        and issue.first_date in scope.scheduled_dates
    )
    return findings


def issue_key(issue: TimetableIssue) -> str:
    data = issue.model_dump(mode="json", exclude={"message", "recommendation"})
    for key in (
        "entry_ids",
        "teaching_assignment_ids",
        "student_ids",
    ):
        data[key] = sorted(data[key])
    return content_hash(data)


def compare_substitution_findings(
    before: list[TimetableIssue], after: list[TimetableIssue]
) -> SubstitutionIssueChanges:
    remaining = Counter(issue_key(issue) for issue in before)
    introduced, existing = [], []
    for issue in after:
        key = issue_key(issue)
        if remaining[key]:
            existing.append(issue)
            remaining[key] -= 1
        else:
            introduced.append(issue)
    resolved = []
    for issue in before:
        key = issue_key(issue)
        if remaining[key]:
            resolved.append(issue)
            remaining[key] -= 1
    return SubstitutionIssueChanges(
        introduced=summarize_issues(introduced),
        existing=summarize_issues(existing),
        resolved=summarize_issues(resolved),
    )
