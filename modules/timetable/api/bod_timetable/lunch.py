from collections import defaultdict
from datetime import date, time
from typing import Any, Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainInput
from bod_school.repository import RosterSnapshot, active_on
from pydantic import Field, StrictInt, model_validator

from .checks import TimetableIssue


class LunchParameters(DomainInput):
    scope: Literal["class", "teacher"] = "class"
    teacher_id: UUID | None = None
    group_id: UUID | None = None
    window_start: time = time(11)
    window_end: time = time(14)
    duration_minutes: StrictInt = Field(default=30, ge=1, le=180)

    @model_validator(mode="before")
    @classmethod
    def infer_legacy_scope(cls, value: Any) -> Any:
        if isinstance(value, dict) and "scope" not in value:
            return value | {"scope": "teacher" if value.get("teacher_id") else "class"}
        return value

    @model_validator(mode="after")
    def valid_window(self) -> "LunchParameters":
        if (self.scope == "class" and self.teacher_id is not None) or (
            self.scope == "teacher" and self.group_id is not None
        ):
            raise ValueError("lunch_scope_invalid")
        if (
            minutes(self.window_end) - minutes(self.window_start)
            < self.duration_minutes
        ):
            raise ValueError("lunch_window_invalid")
        return self


def minutes(value: time) -> float:
    return value.hour * 60 + value.minute + value.second / 60


def lunch_rosters(
    groups: list[dict[str, Any]], enrollments: list[dict[str, Any]], day: date
) -> tuple[dict[UUID, set[UUID]], dict[UUID, set[UUID]]]:
    by_class: dict[UUID, list[UUID]] = defaultdict(list)
    for group in groups:
        if group["source_class_id"] is not None:
            by_class[group["source_class_id"]].append(group["id"])
    students: dict[UUID, set[UUID]] = defaultdict(set)
    by_student: dict[UUID, set[UUID]] = defaultdict(set)
    for row in enrollments:
        if row["class_id"] not in by_class or not active_on(row, day):
            continue
        for group_id in by_class[row["class_id"]]:
            students[group_id].add(row["student_id"])
            by_student[row["student_id"]].add(group_id)
    return dict(students), dict(by_student)


def free_lunch(
    rows: list[dict[str, Any]], parameters: LunchParameters, zone: ZoneInfo
) -> tuple[float, float] | None:
    occupied = [
        (
            minutes(row["starts_at"].astimezone(zone).time()),
            24 * 60
            if row["ends_at"].astimezone(zone).date()
            > row["starts_at"].astimezone(zone).date()
            else minutes(row["ends_at"].astimezone(zone).time()),
        )
        for row in rows
    ]
    return select_lunch(occupied, parameters)


def select_lunch(
    occupied: list[tuple[float, float]], parameters: LunchParameters
) -> tuple[float, float] | None:
    candidates = lunch_candidates([end for _, end in occupied], parameters)
    available = [
        (start, start + parameters.duration_minutes)
        for start in candidates
        if not any(
            left < start + parameters.duration_minutes and start < right
            for left, right in occupied
        )
    ]
    # obed mezi vyukou ma prednost pred pauzou pred prvni nebo po posledni hodine
    return min(
        (
            interval
            for interval in available
            if any(end <= interval[0] for _, end in occupied)
            and any(start >= interval[1] for start, _ in occupied)
        ),
        key=lambda interval: lunch_distance(interval[0], parameters),
        default=available[0] if available else None,
    )


def lunch_distance(start: float, parameters: LunchParameters) -> int:
    # Twice the distance in seconds, so ties keep the earlier break.
    return abs(
        2 * round(start * 60)
        + parameters.duration_minutes * 60
        - round(minutes(parameters.window_start) * 60)
        - round(minutes(parameters.window_end) * 60)
    )


def lunch_candidates(ends: list[float], parameters: LunchParameters) -> list[float]:
    lower = minutes(parameters.window_start)
    upper = minutes(parameters.window_end) - parameters.duration_minutes
    return sorted(value for value in {lower, *ends} if lower <= value <= upper)


def evaluate_lunch(
    repo: DomainRepository, lessons: list[dict[str, Any]]
) -> tuple[list[TimetableIssue], dict[tuple[UUID, date], list[tuple[float, float]]]]:
    if not repo.rows("timetable_preferences", code="lunch_break"):
        return [], {}
    issues, breaks, _results = lunch_results(repo, lessons)
    return issues, breaks


def lunch_results(
    repo: DomainRepository,
    lessons: list[dict[str, Any]],
    *,
    scoped_versions: list[dict[str, Any]] | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> tuple[
    list[TimetableIssue],
    dict[tuple[UUID, date], list[tuple[float, float]]],
    list[dict[str, Any]],
]:
    from pydantic import ValidationError

    rules = repo.rows("timetable_preferences", code="lunch_break")
    groups = {g["id"]: g for g in repo.rows("teaching_groups")}
    plans = {p["id"]: p for p in repo.rows("teaching_plans")}
    versions = {v["id"]: v for v in repo.rows("timetable_versions")}
    entries = {e["id"]: e for e in repo.rows("timetable_entries")}
    enrollments = repo.rows("class_enrollments")
    included_versions = (
        scoped_versions
        if scoped_versions is not None
        else [
            versions[identity]
            for identity in {row["timetable_version_id"] for row in lessons}
        ]
    )
    roster = RosterSnapshot(repo)
    combined = list(lessons)
    for version in included_versions:
        plan = plans[version["teaching_plan_id"]]
        zone = ZoneInfo(plan["timezone"])
        version_days = [
            row["starts_at"].astimezone(zone).date()
            for row in lessons
            if row["timetable_version_id"] == version["id"]
        ]
        for extra in repo.rows(
            "timetable_extra_lessons",
            school_year_id=plan["school_year_id"],
            status="published",
        ):
            day = extra["starts_at"].astimezone(zone).date()
            if (
                scoped_versions is None
                and version_days
                and not min(version_days) <= day <= max(version_days)
            ):
                continue
            if (date_from is not None and day < date_from) or (
                date_to is not None and day >= date_to
            ):
                continue
            if version["valid_from"] is not None and day < version["valid_from"]:
                continue
            if version["valid_to"] is not None and day >= version["valid_to"]:
                continue
            combined.append(
                extra
                | {
                    "timetable_version_id": version["id"],
                    "timetable_entry_id": extra["id"],
                    "extra_lesson_id": extra["id"],
                    "students": roster.students(extra["group_id"], day),
                }
            )
    by_version_day: dict[tuple[UUID, date], list[dict[str, Any]]] = defaultdict(list)
    zones_by_year: dict[UUID, set[str]] = defaultdict(set)
    for version in included_versions:
        version_plan = plans[version["teaching_plan_id"]]
        zones_by_year[version_plan["school_year_id"]].add(version_plan["timezone"])
    by_teacher_day: dict[
        tuple[UUID, str, date, UUID], dict[tuple[Any, ...], dict[str, Any]]
    ] = defaultdict(dict)
    for row in combined:
        version_id = row["timetable_version_id"]
        row_plan = plans[versions[version_id]["teaching_plan_id"]]
        zone = ZoneInfo(row_plan["timezone"])
        by_version_day[(version_id, row["starts_at"].astimezone(zone).date())].append(
            row
        )
        identity = (
            row.get("extra_lesson_id")
            or row.get("lesson_occurrence_id")
            or row["timetable_entry_id"],
            row["starts_at"],
            row["ends_at"],
        )
        for zone_name in zones_by_year[row_plan["school_year_id"]]:
            local_day = row["starts_at"].astimezone(ZoneInfo(zone_name)).date()
            by_teacher_day[
                (row_plan["school_year_id"], zone_name, local_day, row["teacher_id"])
            ][identity] = row
    issues: list[TimetableIssue] = []
    breaks: dict[tuple[UUID, date], list[tuple[float, float]]] = defaultdict(list)
    results: list[dict[str, Any]] = []
    for (version_id, day), daily in by_version_day.items():
        plan = plans[versions[version_id]["teaching_plan_id"]]
        zone = ZoneInfo(plan["timezone"])
        applicable = []
        invalid_rules: list[tuple[dict[str, Any], UUID | None]] = []
        invalid_teacher_rules: list[tuple[dict[str, Any], UUID | None]] = []
        for rule in rules:
            if rule["timetable_version_id"] != version_id:
                continue
            try:
                parameters = LunchParameters.model_validate(rule["parameters"] or {})
                if parameters.group_id is not None:
                    target = groups.get(parameters.group_id)
                    if (
                        not target
                        or not target["source_class_id"]
                        or target["school_year_id"] != plan["school_year_id"]
                    ):
                        raise ValueError("lunch_scope_invalid")
                applicable.append((rule, parameters))
            except (ValidationError, ValueError):
                if rule["weight"] > 0:
                    raw_parameters = rule["parameters"]
                    raw_group = (
                        raw_parameters.get("group_id")
                        if isinstance(raw_parameters, dict)
                        else None
                    )
                    raw_teacher = (
                        raw_parameters.get("teacher_id")
                        if isinstance(raw_parameters, dict)
                        else None
                    )
                    try:
                        target_group = UUID(str(raw_group)) if raw_group else None
                    except (TypeError, ValueError):
                        target_group = None
                    target_teacher = None
                    if raw_teacher or (
                        isinstance(raw_parameters, dict)
                        and raw_parameters.get("scope") == "teacher"
                    ):
                        try:
                            target_teacher = UUID(str(raw_teacher))
                        except (TypeError, ValueError):
                            target_teacher = None
                        invalid_teacher_rules.append((rule, target_teacher))
                    else:
                        invalid_rules.append((rule, target_group))
                    issues.append(
                        TimetableIssue(
                            code="lunch_rule_invalid",
                            message="lunch_rule_invalid",
                            teacher_id=target_teacher,
                            preference_id=rule["id"],
                            entry_ids=sorted(
                                {
                                    r["timetable_entry_id"]
                                    for r in daily
                                    if r["timetable_entry_id"] in entries
                                },
                                key=str,
                            ),
                            extra_lesson_ids=sorted(
                                {
                                    r["extra_lesson_id"]
                                    for r in daily
                                    if r.get("extra_lesson_id")
                                },
                                key=str,
                            ),
                            first_date=day,
                        )
                    )
        class_groups = [
            group
            for group in groups.values()
            if group["source_class_id"] is not None
            and group["school_year_id"] == plan["school_year_id"]
        ]
        students_by_group, groups_by_student = lunch_rosters(
            class_groups, enrollments, day
        )
        class_group_ids = {group["id"] for group in class_groups}
        rows_by_group: dict[UUID, list[dict[str, Any]]] = defaultdict(list)
        for row in daily:
            targets = {row["group_id"]} if row["group_id"] in class_group_ids else set()
            for student in row["students"]:
                targets.update(groups_by_student.get(student, ()))
            for group_id in targets:
                rows_by_group[group_id].append(row)
        for group in class_groups:
            class_id = group["source_class_id"]
            specific = [
                (rule, params)
                for rule, params in applicable
                if params.scope == "class" and params.group_id == group["id"]
            ]
            selected = specific or [
                (rule, params)
                for rule, params in applicable
                if params.scope == "class" and params.group_id is None
            ]
            students = students_by_group.get(group["id"], set())
            rows = rows_by_group.get(group["id"], [])
            if not rows:
                continue
            invalid_specific = [
                rule for rule, target in invalid_rules if target == group["id"]
            ]
            if invalid_specific and not specific:
                selected = []
            invalid_selected = invalid_specific or (
                [rule for rule, target in invalid_rules if target is None]
                if not specific
                else []
            )
            for rule in invalid_selected:
                results.append(
                    {
                        "timetable_version_id": version_id,
                        "group_id": group["id"],
                        "class_id": class_id,
                        "date": day,
                        "timezone": plan["timezone"],
                        "preference_id": rule["id"],
                        "status": "invalid",
                        "interval": None,
                        "students": students,
                    }
                )
            if not selected and not invalid_selected:
                results.append(
                    {
                        "timetable_version_id": version_id,
                        "group_id": group["id"],
                        "class_id": class_id,
                        "date": day,
                        "timezone": plan["timezone"],
                        "preference_id": None,
                        "status": "disabled",
                        "interval": None,
                        "students": students,
                    }
                )
            for rule, params in selected:
                if rule["weight"] <= 0:
                    results.append(
                        {
                            "timetable_version_id": version_id,
                            "group_id": group["id"],
                            "class_id": class_id,
                            "date": day,
                            "timezone": plan["timezone"],
                            "preference_id": rule["id"],
                            "status": "disabled",
                            "interval": None,
                            "students": students,
                        }
                    )
                    continue
                interval = free_lunch(rows, params, zone)
                results.append(
                    {
                        "timetable_version_id": version_id,
                        "group_id": group["id"],
                        "class_id": class_id,
                        "date": day,
                        "timezone": plan["timezone"],
                        "preference_id": rule["id"],
                        "status": "found" if interval is not None else "missing",
                        "interval": interval,
                        "students": students,
                    }
                )
                if interval is not None:
                    for student in students:
                        breaks[(student, day)].append(interval)
                    continue
                issues.append(
                    TimetableIssue(
                        code="lunch_break_missing",
                        required_lunch_minutes=params.duration_minutes,
                        message="lunch_break_missing",
                        preference_id=rule["id"],
                        first_date=day,
                        entry_ids=sorted(
                            {
                                r["timetable_entry_id"]
                                for r in rows
                                if r["timetable_entry_id"] in entries
                            },
                            key=str,
                        ),
                        extra_lesson_ids=sorted(
                            {
                                r["extra_lesson_id"]
                                for r in rows
                                if r.get("extra_lesson_id")
                            },
                            key=str,
                        ),
                        teaching_assignment_ids=sorted(
                            {
                                entries[r["timetable_entry_id"]][
                                    "teaching_assignment_id"
                                ]
                                for r in rows
                                if r["timetable_entry_id"] in entries
                            },
                            key=str,
                        ),
                        student_ids=sorted(students, key=str),
                    )
                )
        for teacher_id in {row["teacher_id"] for row in daily}:
            relevant = list(
                by_teacher_day[
                    (plan["school_year_id"], plan["timezone"], day, teacher_id)
                ].values()
            )
            specific = [
                (rule, params)
                for rule, params in applicable
                if params.scope == "teacher" and params.teacher_id == teacher_id
            ]
            selected = specific or [
                (rule, params)
                for rule, params in applicable
                if params.scope == "teacher" and params.teacher_id is None
            ]
            invalid = [
                rule
                for rule, target in invalid_teacher_rules
                if target in {None, teacher_id}
            ]
            statuses: list[
                tuple[dict[str, Any] | None, tuple[float, float] | None, str]
            ]
            if invalid:
                statuses = [(rule, None, "invalid") for rule in invalid]
            elif not selected:
                statuses = [(None, None, "disabled")]
            else:
                statuses = [
                    (
                        rule,
                        free_lunch(relevant, params, zone)
                        if rule["weight"] > 0
                        else None,
                        "evaluate" if rule["weight"] > 0 else "disabled",
                    )
                    for rule, params in selected
                ]
            for teacher_rule, interval, status in statuses:
                actual_status = (
                    ("found" if interval is not None else "missing")
                    if status == "evaluate"
                    else status
                )
                results.append(
                    {
                        "timetable_version_id": version_id,
                        "group_id": None,
                        "class_id": None,
                        "teacher_id": teacher_id,
                        "date": day,
                        "timezone": plan["timezone"],
                        "preference_id": teacher_rule["id"] if teacher_rule else None,
                        "status": actual_status,
                        "interval": interval,
                        "students": set(),
                    }
                )
                if actual_status == "found" and interval is not None:
                    breaks[(teacher_id, day)].append(interval)
                if actual_status == "missing" and teacher_rule is not None:
                    params = next(
                        params
                        for candidate, params in selected
                        if candidate["id"] == teacher_rule["id"]
                    )
                    issues.append(
                        TimetableIssue(
                            code="lunch_break_missing",
                            message="lunch_break_missing",
                            teacher_id=teacher_id,
                            preference_id=teacher_rule["id"],
                            first_date=day,
                            required_lunch_minutes=params.duration_minutes,
                            entry_ids=sorted(
                                {
                                    row["timetable_entry_id"]
                                    for row in relevant
                                    if row["timetable_entry_id"] in entries
                                },
                                key=str,
                            ),
                            extra_lesson_ids=sorted(
                                {
                                    row["extra_lesson_id"]
                                    for row in relevant
                                    if row.get("extra_lesson_id")
                                },
                                key=str,
                            ),
                        )
                    )
    return issues, dict(breaks), results
