from datetime import date, datetime, time, timedelta
from typing import Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from bod_school.repository import RosterSnapshot

from ..lunch import lunch_results
from ..planning import fail
from ..repository import PlanningSnapshot, resolved_lessons
from .schemas import PlanningLunchBreak, PlanningLunchOverview


def planning_lunch(
    snapshot: PlanningSnapshot,
    version_id: UUID,
    date_from: date,
    date_to: date,
    group_id: UUID | None = None,
    teacher_id: UUID | None = None,
) -> PlanningLunchOverview:
    if not timedelta(0) < date_to - date_from <= timedelta(days=14) or (
        group_id and teacher_id
    ):
        fail("invalid_lunch_scope", "invalid_lunch_scope")
    version = snapshot.one("timetable_versions", id=version_id)
    plan = snapshot.one("teaching_plans", id=version["teaching_plan_id"])
    year = snapshot.one("school_years", id=plan["school_year_id"])
    if group_id:
        group = snapshot.one("teaching_groups", id=group_id)
        if group["school_year_id"] != year["id"]:
            fail("invalid_lunch_scope", "invalid_lunch_scope")
    if teacher_id:
        snapshot.one("people", id=teacher_id)
    start = max(
        date_from, version["valid_from"] or year["starts_on"], year["starts_on"]
    )
    end = min(date_to, version["valid_to"] or year["ends_on"], year["ends_on"])
    rules = snapshot.rows(
        "timetable_preferences", timetable_version_id=version_id, code="lunch_break"
    )
    issues, _, report = (
        lunch_results(
            snapshot,
            resolved_lessons(snapshot, [version], date_from=start, date_to=end),
            scoped_versions=[version],
            date_from=start,
            date_to=end,
        )
        if start < end
        else ([], {}, [])
    )
    roster = RosterSnapshot(snapshot)
    zone = ZoneInfo(plan["timezone"])
    breaks = []
    for row in report:
        if row["status"] == "disabled" or row["preference_id"] is None:
            continue
        scope: Literal["teacher", "class"] = (
            "teacher" if row.get("teacher_id") else "class"
        )
        entity_id = row["teacher_id"] if scope == "teacher" else row["class_id"]
        participants = {entity_id} if scope == "teacher" else row["students"]
        day = row["date"]
        if teacher_id and (scope != "teacher" or entity_id != teacher_id):
            continue
        if group_id and (
            scope != "class"
            or (
                row["group_id"] != group_id
                and not participants.intersection(roster.students(group_id, day))
            )
        ):
            continue
        midnight = datetime.combine(day, time.min, zone)
        interval = row["interval"]
        breaks.append(
            PlanningLunchBreak(
                day=day,
                preference_id=row["preference_id"],
                entity_type=scope,
                entity_id=entity_id,
                group_id=row["group_id"],
                participant_count=len(participants),
                status="unverified"
                if not participants or row["status"] == "invalid"
                else "available"
                if interval
                else "missing",
                starts_at=midnight + timedelta(minutes=interval[0])
                if interval
                else None,
                ends_at=midnight + timedelta(minutes=interval[1]) if interval else None,
            )
        )
    return PlanningLunchOverview(
        timetable_version_id=version_id,
        revision=snapshot.revision(),
        timezone=plan["timezone"],
        date_from=date_from,
        date_to=date_to,
        rule_count=sum(row["weight"] > 0 for row in rules),
        breaks=sorted(
            breaks,
            key=lambda row: (
                row.day,
                row.entity_type,
                str(row.entity_id),
                str(row.preference_id),
            ),
        ),
        issues=[issue for issue in issues if issue.code == "lunch_rule_invalid"],
    )
