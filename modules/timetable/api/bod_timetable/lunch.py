from collections import defaultdict
from datetime import date, time
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainInput
from pydantic import Field, StrictInt, model_validator

from .checks import TimetableIssue


class LunchParameters(DomainInput):
    group_id: UUID | None = None
    window_start: time = time(11)
    window_end: time = time(14)
    duration_minutes: StrictInt = Field(default=30, ge=1, le=180)

    @model_validator(mode="after")
    def valid_window(self) -> "LunchParameters":
        if (
            minutes(self.window_end) - minutes(self.window_start)
            < self.duration_minutes
        ):
            raise ValueError("lunch_window_invalid")
        return self


def minutes(value: time) -> float:
    return value.hour * 60 + value.minute + value.second / 60


def free_lunch(
    rows: list[dict[str, Any]], parameters: LunchParameters, zone: ZoneInfo
) -> tuple[float, float] | None:
    start, end = minutes(parameters.window_start), minutes(parameters.window_end)
    cursor = start
    for row in sorted(rows, key=lambda row: row["starts_at"]):
        occupied_start = minutes(row["starts_at"].astimezone(zone).time())
        occupied_end = minutes(row["ends_at"].astimezone(zone).time())
        if occupied_end <= start or occupied_start >= end:
            continue
        if occupied_start - cursor >= parameters.duration_minutes:
            return cursor, cursor + parameters.duration_minutes
        cursor = max(cursor, occupied_end)
    if end - cursor >= parameters.duration_minutes:
        return cursor, cursor + parameters.duration_minutes
    return None


def evaluate_lunch(
    repo: DomainRepository, lessons: list[dict[str, Any]]
) -> tuple[list[TimetableIssue], dict[tuple[UUID, date], list[tuple[float, float]]]]:
    from pydantic import ValidationError

    rules = repo.rows("timetable_preferences", code="lunch_break")
    if not rules:
        return [], {}
    groups = {g["id"]: g for g in repo.rows("teaching_groups")}
    plans = {p["id"]: p for p in repo.rows("teaching_plans")}
    versions = {v["id"]: v for v in repo.rows("timetable_versions")}
    entries = {e["id"]: e for e in repo.rows("timetable_entries")}
    enrollments = repo.rows("class_enrollments")
    by_version_day: dict[tuple[UUID, date], list[dict[str, Any]]] = defaultdict(list)
    for row in lessons:
        version_id = row["timetable_version_id"]
        zone = ZoneInfo(plans[versions[version_id]["teaching_plan_id"]]["timezone"])
        by_version_day[(version_id, row["starts_at"].astimezone(zone).date())].append(
            row
        )
    issues: list[TimetableIssue] = []
    breaks: dict[tuple[UUID, date], list[tuple[float, float]]] = defaultdict(list)
    for (version_id, day), daily in by_version_day.items():
        plan = plans[versions[version_id]["teaching_plan_id"]]
        zone = ZoneInfo(plan["timezone"])
        applicable = []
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
                    issues.append(
                        TimetableIssue(
                            code="lunch_rule_invalid",
                            message="lunch_rule_invalid",
                            preference_id=rule["id"],
                            entry_ids=sorted(
                                {r["timetable_entry_id"] for r in daily}, key=str
                            ),
                            first_date=day,
                        )
                    )
        for group in groups.values():
            class_id = group["source_class_id"]
            if class_id is None or group["school_year_id"] != plan["school_year_id"]:
                continue
            specific = [
                (rule, params)
                for rule, params in applicable
                if params.group_id == group["id"]
            ]
            selected = specific or [
                (rule, params) for rule, params in applicable if params.group_id is None
            ]
            students = {
                e["student_id"]
                for e in enrollments
                if e["class_id"] == class_id
                and e["valid_from"] <= day
                and (e["valid_to"] is None or day < e["valid_to"])
            }
            rows = [
                r
                for r in daily
                if r["group_id"] == group["id"] or students.intersection(r["students"])
            ]
            if not rows:
                continue
            for rule, params in selected:
                if rule["weight"] <= 0:
                    continue
                interval = free_lunch(rows, params, zone)
                if interval is not None:
                    for student in students:
                        breaks[(student, day)].append(interval)
                    continue
                issues.append(
                    TimetableIssue(
                        code="lunch_break_missing",
                        message="lunch_break_missing",
                        preference_id=rule["id"],
                        first_date=day,
                        entry_ids=sorted(
                            {r["timetable_entry_id"] for r in rows}, key=str
                        ),
                        teaching_assignment_ids=sorted(
                            {
                                entries[r["timetable_entry_id"]][
                                    "teaching_assignment_id"
                                ]
                                for r in rows
                            },
                            key=str,
                        ),
                        student_ids=sorted(students, key=str),
                    )
                )
    return issues, dict(breaks)
