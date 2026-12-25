from datetime import datetime, timedelta
from typing import Any, Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainRead
from bod_core.domain.service import instant, overlaps
from bod_core.modules import hook_results
from bod_core.operations.configuration import school_zone
from bod_school.repository import RosterSnapshot
from pydantic import Field

from .checks import COLLISION_MESSAGES, TimetableIssue, collision_codes
from .lesson_classes import ScheduleClass
from .planning_schemas import PlanningCommand
from .repository import PlanningSnapshot, resolved_lessons


def extra_row(
    repo: DomainRepository,
    row: dict[str, Any],
    *,
    roster: RosterSnapshot | None = None,
    zone: ZoneInfo | None = None,
) -> dict[str, Any]:
    zone = zone or school_zone(repo)
    start = instant(row["starts_at"]).astimezone(zone)
    end = instant(row["ends_at"]).astimezone(zone)
    day = start.date()
    return row | {
        "timetable_entry_id": row["id"],
        "extra_lesson_id": row["id"],
        "starts_at": start,
        "ends_at": end,
        "students": (roster or RosterSnapshot(repo)).students(row["group_id"], day),
    }


def regular_extra_collisions(
    repo: DomainRepository,
    lessons: list[dict[str, Any]],
    extras: list[dict[str, Any]] | None = None,
) -> list[TimetableIssue]:
    extras = (
        extras
        if extras is not None
        else repo.rows("timetable_extra_lessons", status="published")
    )
    if not extras or not lessons:
        return []
    zone = school_zone(repo)
    roster = RosterSnapshot(repo)
    ordered_lessons = sorted(lessons, key=lambda row: instant(row["starts_at"]))
    active: list[dict[str, Any]] = []
    index = 0
    result = []
    for extra in sorted(extras, key=lambda row: instant(row["starts_at"])):
        candidate = extra_row(repo, extra, roster=roster, zone=zone)
        while index < len(ordered_lessons) and instant(
            ordered_lessons[index]["starts_at"]
        ) < instant(candidate["ends_at"]):
            active.append(ordered_lessons[index])
            index += 1
        active = [
            lesson
            for lesson in active
            if instant(lesson["ends_at"]) > instant(candidate["starts_at"])
        ]
        for lesson in active:
            if not overlaps(
                instant(lesson["starts_at"]),
                instant(lesson["ends_at"]),
                instant(candidate["starts_at"]),
                instant(candidate["ends_at"]),
            ):
                continue
            shared = len(lesson["students"] & candidate["students"])
            for code in collision_codes(lesson, candidate, shared):
                result.append(
                    TimetableIssue(
                        code=code,
                        message=COLLISION_MESSAGES[code],
                        entry_ids=[lesson["timetable_entry_id"]],
                        extra_lesson_ids=[candidate["id"]],
                        teacher_id=candidate["teacher_id"]
                        if code == "teacher_collision"
                        else None,
                        room_id=candidate["room_id"]
                        if code == "room_collision"
                        else None,
                        shared_student_count=shared,
                        first_date=candidate["starts_at"].date(),
                    )
                )
    return result


def extra_findings(repo: DomainRepository, row: dict[str, Any]) -> list[TimetableIssue]:
    from .lunch import lunch_results
    from .mobility import transfer_issues

    zone = school_zone(repo)
    roster = RosterSnapshot(repo)
    candidate = extra_row(repo, row, roster=roster, zone=zone)
    day = candidate["starts_at"].date()
    lessons = resolved_lessons(
        repo, date_from=day - timedelta(days=1), date_to=day + timedelta(days=2)
    )
    issues = regular_extra_collisions(repo, lessons, [row])
    other_extras = [
        extra_row(repo, other, roster=roster, zone=zone)
        for other in repo.rows("timetable_extra_lessons", status="published")
        if other["id"] != row["id"]
        and instant(other["starts_at"]).astimezone(zone).date() == day
    ]
    for other_row in other_extras:
        if overlaps(
            instant(candidate["starts_at"]),
            instant(candidate["ends_at"]),
            instant(other_row["starts_at"]),
            instant(other_row["ends_at"]),
        ):
            shared = len(candidate["students"] & other_row["students"])
            for code in collision_codes(candidate, other_row, shared):
                issues.append(
                    TimetableIssue(
                        code=code,
                        message=COLLISION_MESSAGES[code],
                        extra_lesson_ids=sorted([row["id"], other_row["id"]], key=str),
                        first_date=day,
                        shared_student_count=shared,
                    )
                )
    issues.extend(
        issue
        for issue in transfer_issues(
            repo, [*lessons, *other_extras, candidate], include_warnings=False
        )
        if row["id"] in issue.extra_lesson_ids
    )
    snapshot = repo if isinstance(repo, PlanningSnapshot) else PlanningSnapshot(repo)
    simulated = snapshot.with_entries(snapshot.rows("timetable_entries"))
    simulated.data = simulated.data | {
        "timetable_extra_lessons": [
            item
            for item in snapshot.rows("timetable_extra_lessons")
            if item["id"] != row["id"]
        ]
        + [row | {"status": "published"}]
    }
    plans = {plan["id"]: plan for plan in simulated.rows("teaching_plans")}
    versions = [
        version
        for version in simulated.rows("timetable_versions")
        if version["status"] in {"published", "archived"}
        and not version.get("is_fully_replaced", False)
        and plans[version["teaching_plan_id"]]["school_year_id"]
        == row["school_year_id"]
    ]
    scoped_lessons = resolved_lessons(
        simulated,
        versions,
        date_from=day - timedelta(days=1),
        date_to=day + timedelta(days=2),
    )
    lunch_issues, _breaks, _results = lunch_results(
        simulated,
        scoped_lessons,
        scoped_versions=versions,
        date_from=day - timedelta(days=1),
        date_to=day + timedelta(days=2),
    )
    issues.extend(
        issue for issue in lunch_issues if row["id"] in issue.extra_lesson_ids
    )
    for table, field, code in (
        ("teacher_unavailability", "teacher_id", "teacher_unavailable"),
        ("room_unavailability", "room_id", "room_unavailable"),
    ):
        if candidate[field] is not None and any(
            item[field] == candidate[field]
            and overlaps(
                instant(candidate["starts_at"]),
                instant(candidate["ends_at"]),
                instant(item["starts_at"]),
                instant(item["ends_at"]),
            )
            for item in repo.rows(table)
        ):
            issues.append(
                TimetableIssue(
                    code=code,
                    message=code,
                    extra_lesson_ids=[row["id"]],
                    first_date=day,
                )
            )
    if candidate["room_id"] is not None:
        room = repo.one("rooms", id=candidate["room_id"])
        if not room["is_active"]:
            issues.append(
                TimetableIssue(
                    code="room_inactive",
                    message="room_inactive",
                    extra_lesson_ids=[row["id"]],
                    room_id=room["id"],
                )
            )
        if room["capacity"] < len(candidate["students"]):
            issues.append(
                TimetableIssue(
                    code="room_capacity",
                    message="room_capacity",
                    extra_lesson_ids=[row["id"]],
                    room_id=room["id"],
                    room_capacity=room["capacity"],
                    student_count=len(candidate["students"]),
                )
            )
        if (
            candidate["required_room_type_code"] is not None
            and room["room_type_code"] != candidate["required_room_type_code"]
        ):
            issues.append(
                TimetableIssue(
                    code="room_type",
                    message="room_type",
                    extra_lesson_ids=[row["id"]],
                    room_id=room["id"],
                    required_room_type_code=candidate["required_room_type_code"],
                    actual_room_type_code=room["room_type_code"],
                )
            )
    elif candidate["required_room_type_code"] is not None:
        issues.append(
            TimetableIssue(
                code="room_missing",
                message="room_missing",
                extra_lesson_ids=[row["id"]],
            )
        )
    for findings in hook_results("timetable.additional_issues", repo, [candidate]):
        for finding in findings:
            issues.append(
                TimetableIssue.model_validate(
                    finding | {"entry_ids": [], "extra_lesson_ids": [row["id"]]}
                )
            )
    return [issue.model_copy(update={"student_ids": []}) for issue in issues]


class ExtraProposal(PlanningCommand):
    group_id: UUID
    subject_id: UUID
    teacher_id: UUID
    room_id: UUID | None = None
    required_room_type_code: str | None = Field(default=None, max_length=50)
    starts_at: datetime
    ends_at: datetime
    note: str | None = Field(default=None, max_length=10000)


class ExtraDecision(PlanningCommand):
    decision: Literal["publish", "reject", "withdraw", "cancel"]
    note: str | None = Field(default=None, max_length=10000)


class ExtraLessonRead(DomainRead):
    id: UUID
    school_year_id: UUID
    group_id: UUID
    subject_id: UUID
    teacher_id: UUID
    room_id: UUID | None
    required_room_type_code: str | None
    starts_at: datetime
    ends_at: datetime
    note: str | None
    status: Literal["proposed", "published", "rejected", "withdrawn", "cancelled"]
    created_by: UUID
    decided_by: UUID | None
    decision_note: str | None
    created_at: datetime
    decided_at: datetime | None


class ExtraDecisionRead(DomainRead):
    id: UUID
    extra_lesson_id: UUID
    actor_id: UUID
    decision: Literal["publish", "reject", "withdraw", "cancel"]
    note: str | None
    created_at: datetime


class ExtraLessonContext(DomainRead):
    request: ExtraLessonRead
    revision: str
    findings: list[TimetableIssue]
    history: list[ExtraDecisionRead] = Field(default_factory=list)


class ExtraPublicRead(DomainRead):
    id: UUID
    school_year_id: UUID
    group_id: UUID
    classes: list[ScheduleClass] = Field(default_factory=list)
    group_name: str
    subject_id: UUID
    subject_name: str
    teacher_id: UUID
    teacher_name: str
    room_id: UUID | None
    room_name: str | None
    starts_at: datetime
    ends_at: datetime
    status: Literal["published", "cancelled"]
    unresolved_reasons: list[Literal["teacher_unavailable", "room_unavailable"]] = (
        Field(default_factory=list)
    )
