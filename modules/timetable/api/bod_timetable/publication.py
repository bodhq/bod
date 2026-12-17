from datetime import date, time
from typing import TYPE_CHECKING, Any, Literal
from uuid import UUID

from bod_core.access.repository import AccessError
from bod_core.domain.schemas import DomainRead
from bod_core.domain.service import overlaps
from bod_core.exceptions import ErrorCode, ValidationIssue
from pydantic import Field

from .checks import IssueCode, TimetableIssue, lesson_issues, summarize_issues
from .cycles import cycle_type, mondays
from .repository import resolved_lessons

if TYPE_CHECKING:
    from .service import TimetableService

PublicationReason = (
    IssueCode
    | Literal[
        "version_not_draft",
        "validity_start",
        "validity_end",
        "version_overlap",
        "cycle_incomplete",
        "calendar_incomplete",
        "calendar_cycle",
        "assignments_missing",
        "teacher_invalid",
        "entry_resource",
        "assignment_school_year",
    ]
)
PublicationResource = Literal[
    "timetable_versions",
    "timetable_entries",
    "teaching_assignment_weeks",
    "teaching_blocks",
    "group_divisions",
    "teaching_plans",
    "teaching_plan_calendar_weeks",
    "teaching_assignments",
]


class PublicationContext(DomainRead):
    timetable_version_id: UUID
    resource: PublicationResource
    record_id: UUID | None = None
    field: str | None = None
    cycle_week_id: UUID | None = None
    entry_ids: list[UUID] = Field(default_factory=list)
    extra_lesson_ids: list[UUID] = Field(default_factory=list)
    teaching_assignment_ids: list[UUID] = Field(default_factory=list)
    block_id: UUID | None = None
    division_id: UUID | None = None
    teacher_id: UUID | None = None
    room_id: UUID | None = None
    student_ids: list[UUID] = Field(default_factory=list)
    first_date: date | None = None
    occurrences: int = 1
    from_room_id: UUID | None = None
    to_room_id: UUID | None = None
    required_transfer_seconds: int | None = None
    available_transfer_seconds: int | None = None
    expected_periods: int | None = None
    scheduled_periods: int | None = None
    room_capacity: int | None = None
    student_count: int | None = None
    required_fixed_equipment: dict[str, int] | None = None
    required_room_type_code: str | None = None
    actual_room_type_code: str | None = None
    required_consecutive_periods: int | None = None
    actual_consecutive_periods: int | None = None
    required_lunch_minutes: int | None = None
    recommendation_code: str | None = None
    preferred_start_position: int | None = None
    actual_start_position: int | None = None
    actual_gaps: int | None = None
    allowed_gaps: int | None = None
    preferred_room_id: UUID | None = None
    preferred_latest_end: time | None = None
    actual_latest_end: time | None = None
    actual_daily_periods: int | None = None
    max_daily_periods: int | None = None
    actual_day_distance: int | None = None
    min_day_distance: int | None = None


class PublicationIssue(DomainRead):
    code: ErrorCode
    message: str
    reason: PublicationReason
    context: PublicationContext


class PublicationErrorContext(DomainRead):
    findings: list[PublicationIssue]


class PublicationErrorDetail(DomainRead):
    code: ErrorCode
    message: str
    details: list[ValidationIssue] | None = None
    reason: PublicationReason | None = None
    context: PublicationErrorContext | None = None


class PublicationErrorResponse(DomainRead):
    error: PublicationErrorDetail


def from_timetable_issue(version_id: UUID, issue: TimetableIssue) -> PublicationIssue:
    resource: PublicationResource = "timetable_entries"
    field = None
    record_id = issue.entry_ids[0] if len(issue.entry_ids) == 1 else None
    if issue.code.startswith("workload_"):
        resource, field = "teaching_assignment_weeks", "periods"
    elif issue.code.startswith("block_"):
        resource, record_id = "teaching_blocks", issue.block_id
    elif issue.code == "division_incomplete":
        resource, record_id = "group_divisions", issue.division_id
    elif issue.code.startswith("room_"):
        field = "room_id"
    return PublicationIssue(
        code=ErrorCode.RESOURCE_CONFLICT
        if issue.code.endswith(("_collision", "_unavailable"))
        else ErrorCode.VALIDATION_ERROR,
        message=issue.message,
        reason=issue.code,
        context=PublicationContext(
            timetable_version_id=version_id,
            resource=resource,
            record_id=record_id,
            field=field,
            **issue.model_dump(
                include={
                    "cycle_week_id",
                    "entry_ids",
                    "extra_lesson_ids",
                    "teaching_assignment_ids",
                    "block_id",
                    "division_id",
                    "teacher_id",
                    "room_id",
                    "student_ids",
                    "first_date",
                    "occurrences",
                    "from_room_id",
                    "to_room_id",
                    "required_transfer_seconds",
                    "available_transfer_seconds",
                    "expected_periods",
                    "scheduled_periods",
                    "room_capacity",
                    "student_count",
                    "required_fixed_equipment",
                    "required_room_type_code",
                    "actual_room_type_code",
                    "required_consecutive_periods",
                    "actual_consecutive_periods",
                    "required_lunch_minutes",
                    "recommendation_code",
                    "preferred_start_position",
                    "actual_start_position",
                    "actual_gaps",
                    "allowed_gaps",
                    "preferred_room_id",
                    "preferred_latest_end",
                    "actual_latest_end",
                    "actual_daily_periods",
                    "max_daily_periods",
                    "actual_day_distance",
                    "min_day_distance",
                }
            ),
        ),
    )


def publication_findings(
    current: "TimetableService", version: dict[str, Any]
) -> list[PublicationIssue]:
    from .diagnostics import version_issues

    repo = current.repo
    plan = repo.one("teaching_plans", id=version["teaching_plan_id"])
    year = repo.one("school_years", id=plan["school_year_id"])
    issues: list[PublicationIssue] = []

    def report(
        condition: bool,
        reason: PublicationReason,
        message: str,
        resource: PublicationResource = "timetable_versions",
        field: str | None = None,
        record_id: UUID | None = None,
        *,
        conflict: bool = False,
    ) -> None:
        if condition:
            issues.append(
                PublicationIssue(
                    code=ErrorCode.RESOURCE_CONFLICT
                    if conflict
                    else ErrorCode.VALIDATION_ERROR,
                    message=message,
                    reason=reason,
                    context=PublicationContext(
                        timetable_version_id=version["id"],
                        resource=resource,
                        record_id=record_id or version["id"],
                        field=field,
                    ),
                )
            )

    report(
        version["status"] != "draft",
        "version_not_draft",
        "Publikovat lze pouze návrh.",
        field="status",
    )
    start, end = version["valid_from"], version["valid_to"]
    report(
        start is None or not year["starts_on"] <= start < year["ends_on"],
        "validity_start",
        "Neplatný začátek platnosti.",
        field="valid_from",
    )
    report(
        end is not None and (start is None or not start < end <= year["ends_on"]),
        "validity_end",
        "Neplatný konec platnosti.",
        field="valid_to",
    )
    for other in repo.rows("timetable_versions"):
        if (
            other["id"] == version["id"]
            or other["status"] == "draft"
            or other.get("is_fully_replaced", False)
            or start is None
        ):
            continue
        other_plan = repo.one("teaching_plans", id=other["teaching_plan_id"])
        report(
            other_plan["school_year_id"] == plan["school_year_id"]
            and overlaps(
                start, end or year["ends_on"], other["valid_from"], other["valid_to"]
            ),
            "version_overlap",
            "Platnost publikovaných verzí se překrývá.",
            field="valid_from",
            record_id=other["id"],
            conflict=True,
        )
    steps = repo.rows("teaching_cycle_steps", teaching_plan_id=plan["id"])
    calendar = repo.rows("teaching_plan_calendar_weeks", teaching_plan_id=plan["id"])
    cycle_valid = bool(steps) and sorted(s["position"] for s in steps) == list(
        range(1, len(steps) + 1)
    )
    report(
        not cycle_valid,
        "cycle_incomplete",
        "Cyklus musí mít kroky souvisle očíslované od 1.",
        "teaching_plans",
        "cycle",
        plan["id"],
    )
    report(
        {w["week_starts_on"] for w in calendar}
        != set(mondays(year["starts_on"], year["ends_on"])),
        "calendar_incomplete",
        "Kalendář není úplný.",
        "teaching_plans",
        "calendar",
        plan["id"],
    )
    if cycle_valid:
        for week in calendar:
            if not week["is_override"] and week["cycle_week_id"] != cycle_type(
                plan["cycle_anchor_monday"], week["week_starts_on"], steps
            ):
                issues.append(
                    PublicationIssue(
                        code=ErrorCode.VALIDATION_ERROR,
                        reason="calendar_cycle",
                        message="Kalendář neodpovídá cyklu.",
                        context=PublicationContext(
                            timetable_version_id=version["id"],
                            resource="teaching_plan_calendar_weeks",
                            record_id=plan["id"],
                            field="cycle_week_id",
                            cycle_week_id=week["cycle_week_id"],
                            first_date=week["week_starts_on"],
                        ),
                    )
                )
    assignments = repo.rows("teaching_assignments", teaching_plan_id=plan["id"])
    report(
        not assignments,
        "assignments_missing",
        "Plán musí obsahovat zadání výuky.",
        "teaching_plans",
        "teaching_assignments",
        plan["id"],
    )
    for assignment in assignments:
        group = repo.one("teaching_groups", id=assignment["group_id"])
        report(
            group["school_year_id"] != plan["school_year_id"],
            "assignment_school_year",
            "Skupina má jiný školní rok.",
            "teaching_assignments",
            "group_id",
            assignment["id"],
        )
        try:
            current.user_role(assignment["teacher_id"], "teacher")
        except AccessError as error:
            report(
                True,
                "teacher_invalid",
                error.message,
                "teaching_assignments",
                "teacher_id",
                assignment["id"],
            )
    domain_issues = version_issues(current, version, include_preferences=False)
    issues.extend(
        from_timetable_issue(version["id"], issue)
        for issue in domain_issues
        if issue.severity == "error"
    )
    if not any(i.reason == "entry_integrity" for i in issues):
        for entry in repo.rows("timetable_entries", timetable_version_id=version["id"]):
            try:
                current.validate_entry(entry)
            except AccessError as error:
                report(
                    True,
                    "entry_resource",
                    error.message,
                    "timetable_entries",
                    "room_id",
                    entry["id"],
                )
        others = [
            v
            for v in repo.rows("timetable_versions")
            if v["status"] != "draft"
            and not v.get("is_fully_replaced", False)
            and v["id"] != version["id"]
        ]
        collisions = list(
            lesson_issues(
                repo,
                resolved_lessons(repo, [*others, version]),
                check_unavailability=False,
                check_resources=False,
            )
        )
        own_ids = {
            e["id"]
            for e in repo.rows("timetable_entries", timetable_version_id=version["id"])
        }
        known = {(i.reason, tuple(i.context.entry_ids)) for i in issues}
        for issue in summarize_issues(collisions):
            if (
                own_ids.intersection(issue.entry_ids)
                and (issue.code, tuple(issue.entry_ids)) not in known
            ):
                issues.append(from_timetable_issue(version["id"], issue))
    return issues


def reject_publication(issues: list[PublicationIssue]) -> None:
    if issues:
        first = issues[0]
        error = AccessError(
            "conflict"
            if first.code == ErrorCode.RESOURCE_CONFLICT
            else "invalid_request",
            first.message,
        )
        error.reason = first.reason
        error.context = {"findings": [i.model_dump(mode="json") for i in issues]}
        raise error
