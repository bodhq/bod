from collections import Counter, OrderedDict, defaultdict
from datetime import date, datetime, timedelta
from math import lcm
from threading import Lock
from typing import Any, Literal
from uuid import UUID

from bod_core.domain.schemas import DomainRead
from bod_core.domain.services import instant, overlaps, require
from bod_school.repository import RosterSnapshot
from pydantic import Field

from .checks import TimetableIssue
from .diagnostics import version_issues
from .mobility import qualification_interval_status
from .planning import validation_service
from .repository import PlanningSnapshot, content_hash, resolved_lessons
from .room_selection import assignment_rooms
from .services import TimetableService


def room_absences(snapshot: PlanningSnapshot) -> list[dict[str, Any]]:
    resources = {
        r["id"]: r["room_id"]
        for r in snapshot.rows("reservable_resources")
        if r["room_id"]
    }
    return snapshot.rows("room_unavailability") + [
        {
            "room_id": resources[r["resource_id"]],
            "starts_at": r["starts_at"],
            "ends_at": r["ends_at"],
        }
        for r in snapshot.rows("resource_reservations")
        if r["status"] == "active" and r["resource_id"] in resources
    ]


CALCULATION_VERSION = "timetable-analysis-3"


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


def analyze(
    current: TimetableService,
    snapshot: PlanningSnapshot,
    version_id: UUID,
    *,
    date_from: date | None = None,
    date_to: date | None = None,
    entity_type: Literal["school", "class", "group", "teacher", "room"] = "school",
    entity_id: UUID | None = None,
    offset: int = 0,
    limit: int = 100,
    issue_offset: int = 0,
    issue_limit: int = 100,
) -> TimetableAnalysis:
    version = snapshot.one("timetable_versions", id=version_id)
    plan = snapshot.one("teaching_plans", id=version["teaching_plan_id"])
    year = snapshot.one("school_years", id=plan["school_year_id"])
    start = date_from or version["valid_from"] or year["starts_on"]
    end = date_to or version["valid_to"] or year["ends_on"]
    require(
        max(year["starts_on"], version["valid_from"] or year["starts_on"])
        <= start
        < end
        <= min(year["ends_on"], version["valid_to"] or year["ends_on"]),
        "Období analýzy je mimo platnost rozvrhu.",
    )
    require(
        (entity_type == "school") == (entity_id is None),
        "Vyber konkrétní záznam rozsahu.",
    )
    if entity_id:
        table = {
            "class": "classes",
            "group": "teaching_groups",
            "teacher": "users",
            "room": "rooms",
        }[entity_type]
        target = snapshot.one(table, id=entity_id)
        if entity_type in {"class", "group"}:
            require(
                target["school_year_id"] == year["id"], "Rozsah má jiný školní rok."
            )
    assignments = snapshot.rows("teaching_assignments", teaching_plan_id=plan["id"])
    entries = snapshot.rows("timetable_entries", timetable_version_id=version_id)
    entry_map = {e["id"]: e for e in entries}

    def class_students_on(day: date) -> set[UUID]:
        return {
            r["student_id"]
            for r in snapshot.rows("class_enrollments", class_id=entity_id)
            if r["valid_from"] <= day and (r["valid_to"] is None or day < r["valid_to"])
        }

    all_lessons = resolved_lessons(snapshot, [version], date_from=start, date_to=end)

    def selected(row: dict[str, Any]) -> bool:
        if entity_type == "class":
            enrolled = {
                e["student_id"]
                for e in snapshot.rows("class_enrollments", class_id=entity_id)
                if e["valid_from"] <= row["starts_at"].date()
                and (e["valid_to"] is None or row["starts_at"].date() < e["valid_to"])
            }
            return bool(enrolled & row["students"])
        return entity_type == "school" or row[entity_type + "_id"] == entity_id

    lessons = [r for r in all_lessons if selected(r)]
    if entity_type == "class":
        lessons = [
            r | {"students": r["students"] & class_students_on(r["starts_at"].date())}
            for r in lessons
        ]
    own_ids = {r["timetable_entry_id"] for r in lessons}
    issues = [
        i
        for i in version_issues(
            validation_service(current, snapshot),
            version | {"valid_from": start, "valid_to": end},
        )
        if (entity_type == "school" or own_ids.intersection(i.entry_ids))
        and (i.first_date is None or start <= i.first_date < end)
    ]
    # preference se pocitaji ze stejneho validatoru pouze nad vybranym obdobim
    from .preferences import preference_issues

    issues = [i for i in issues if i.preference_id is None]
    issues.extend(
        i
        for i in preference_issues(snapshot, version, all_lessons)
        if entity_type == "school" or own_ids.intersection(i.entry_ids)
    )
    metrics: list[TimetableMetric] = []

    def emit(
        code: str,
        unit: Any,
        value: float | None,
        rows: list[dict[str, Any]],
        **kwargs: Any,
    ) -> None:
        metrics.append(
            TimetableMetric(
                code=code,
                unit=unit,
                value=value,
                sources=[
                    MetricSource(
                        entry_ids=sorted(
                            {r["timetable_entry_id"] for r in rows}, key=str
                        ),
                        teaching_assignment_ids=sorted(
                            {
                                entry_map[r["timetable_entry_id"]][
                                    "teaching_assignment_id"
                                ]
                                for r in rows
                            },
                            key=str,
                        ),
                        dates=sorted({r["starts_at"].date() for r in rows}),
                    )
                ]
                if rows
                else [],
                **kwargs,
            )
        )

    emit("actual_lessons", "periods", len(lessons), lessons)
    emit(
        "affected_students",
        "count",
        len(set().union(*(r["students"] for r in lessons))),
        lessons,
    )
    weeks = snapshot.rows("teaching_cycle_weeks", teaching_plan_id=plan["id"])
    loads = {
        (r["teaching_assignment_id"], r["cycle_week_id"]): r["periods"]
        for r in snapshot.rows("teaching_assignment_weeks")
    }
    counts = Counter((e["teaching_assignment_id"], e["cycle_week_id"]) for e in entries)
    for assignment in assignments:
        matching = [
            r
            for r in lessons
            if entry_map[r["timetable_entry_id"]]["teaching_assignment_id"]
            == assignment["id"]
        ]
        if entity_type == "teacher" and assignment["teacher_id"] != entity_id:
            continue
        if entity_type == "group" and assignment["group_id"] != entity_id:
            continue
        if entity_type in {"class", "room"} and not matching:
            continue
        for week in weeks:
            key = (assignment["id"], week["id"])
            expected = loads.get(key)
            metrics.append(
                TimetableMetric(
                    code="cycle_workload_coverage",
                    unit="periods",
                    value=counts[key],
                    denominator=expected,
                    status="verified" if expected is not None else "incomplete",
                    sources=[
                        MetricSource(
                            teaching_assignment_ids=[assignment["id"]],
                            cycle_week_id=week["id"],
                            entry_ids=[
                                e["id"]
                                for e in entries
                                if (e["teaching_assignment_id"], e["cycle_week_id"])
                                == key
                            ],
                        )
                    ],
                    parameters={
                        "basis": "recurring_cycle",
                        "missing_load_is_unknown": True,
                    },
                )
            )
    slots = sorted(
        snapshot.rows("time_slots", time_grid_id=version["time_grid_id"]),
        key=lambda s: s["start_time"],
    )
    daily: dict[tuple[str, UUID, date], list[dict[str, Any]]] = defaultdict(list)
    for row in lessons:
        day = row["starts_at"].date()
        daily[("teacher", row["teacher_id"], day)].append(row)
        for student in row["students"]:
            daily[("student", student, day)].append(row)
    for (kind, identity, day), rows in sorted(
        daily.items(), key=lambda item: str(item[0])
    ):
        if entity_type == "teacher" and (kind != "teacher" or identity != entity_id):
            continue
        if entity_type in {"class", "group"} and kind != "student":
            continue
        unique = {(r["timetable_entry_id"], r["starts_at"]): r for r in rows}
        rows = sorted(unique.values(), key=lambda r: r["starts_at"])
        first, last = (
            rows[0]["starts_at"].time(),
            max(r["ends_at"].time() for r in rows),
        )
        params = {
            "entity_type": kind,
            "entity_id": str(identity),
            "date": day.isoformat(),
        }
        gaps = sum(
            1
            for s in slots
            if first <= s["start_time"]
            and s["end_time"] <= last
            and not any(
                r["starts_at"].time() < s["end_time"]
                and s["start_time"] < r["ends_at"].time()
                for r in rows
            )
        )
        for code, unit, value in (
            ("daily_load", "periods", len(rows)),
            ("gaps", "periods", gaps),
            ("day_start", "minutes", first.hour * 60 + first.minute),
            ("day_end", "minutes", last.hour * 60 + last.minute),
            (
                "room_transfers",
                "count",
                sum(
                    1
                    for a, b in zip(rows, rows[1:], strict=False)
                    if a["room_id"] and b["room_id"] and a["room_id"] != b["room_id"]
                ),
            ),
        ):
            emit(code, unit, value, rows, parameters=params)
    by_subject: dict[tuple[UUID, UUID, date], list[dict[str, Any]]] = defaultdict(list)
    for row in lessons:
        by_subject[
            (row["group_id"], row["subject_id"], row["starts_at"].date())
        ].append(row)
    for (group_id, subject_id, day), rows in sorted(
        by_subject.items(), key=lambda item: str(item[0])
    ):
        emit(
            "subject_daily_load",
            "periods",
            len(rows),
            rows,
            parameters={
                "group_id": str(group_id),
                "subject_id": str(subject_id),
                "date": day.isoformat(),
            },
        )
    unavailable_rooms = room_absences(snapshot)
    calendar_weeks = {
        w["week_starts_on"]
        for w in snapshot.rows(
            "teaching_plan_calendar_weeks", teaching_plan_id=plan["id"]
        )
    }
    overrides = {
        d["calendar_date"]: d["is_teaching_day"]
        for d in snapshot.rows(
            "teaching_plan_calendar_days", teaching_plan_id=plan["id"]
        )
    }
    from zoneinfo import ZoneInfo

    school_zone = ZoneInfo(plan["timezone"])

    for room in snapshot.rows("rooms"):
        if not room["is_active"] or (entity_type == "room" and room["id"] != entity_id):
            continue
        used = [r for r in lessons if r["room_id"] == room["id"]]
        if entity_type != "school" and entity_type != "room" and not used:
            continue
        available = 0
        for index in range((end - start).days):
            day = start + timedelta(days=index)
            if day - timedelta(
                days=day.weekday()
            ) not in calendar_weeks or not overrides.get(day, day.weekday() < 5):
                continue
            for slot in slots:
                left, right = (
                    datetime.combine(day, slot[key], school_zone)
                    for key in ("start_time", "end_time")
                )
                if not any(
                    a["room_id"] == room["id"]
                    and overlaps(
                        left, right, instant(a["starts_at"]), instant(a["ends_at"])
                    )
                    for a in unavailable_rooms
                ):
                    available += 1
        emit(
            "room_utilization",
            "ratio",
            len(used) / available if available else None,
            used,
            denominator=available,
            status="verified" if available else "incomplete",
            parameters={
                "room_id": str(room["id"]),
                "room_type_code": room["room_type_code"],
                "availability_basis": (
                    "teaching_calendar_slots_minus_unavailability_and_reservations"
                ),
                "numerator_periods": len(used),
            },
        )
    for issue in issues:
        if issue.code in {"teacher_not_qualified", "teacher_qualification_unknown"}:
            metrics.append(
                TimetableMetric(
                    code=issue.code,
                    unit="count",
                    value=issue.occurrences
                    if issue.code == "teacher_not_qualified"
                    else None,
                    status="incomplete"
                    if issue.code == "teacher_qualification_unknown"
                    else "verified",
                    sources=[
                        MetricSource(
                            entry_ids=issue.entry_ids,
                            teaching_assignment_ids=issue.teaching_assignment_ids,
                            dates=[issue.first_date] if issue.first_date else [],
                        )
                    ],
                    parameters={
                        "teacher_id": str(issue.teacher_id),
                        "entry_ids": sorted(map(str, issue.entry_ids)),
                    },
                )
            )
        if issue.code in {"transfer_time_insufficient", "transfer_time_unknown"}:
            metrics.append(
                TimetableMetric(
                    code=issue.code,
                    unit="minutes",
                    value=(
                        (issue.required_transfer_seconds or 0)
                        - (issue.available_transfer_seconds or 0)
                    )
                    * issue.occurrences
                    / 60
                    if issue.required_transfer_seconds is not None
                    else None,
                    status="incomplete"
                    if issue.required_transfer_seconds is None
                    else "verified",
                    sources=[
                        MetricSource(
                            entry_ids=issue.entry_ids,
                            teaching_assignment_ids=issue.teaching_assignment_ids,
                            dates=[issue.first_date] if issue.first_date else [],
                        )
                    ],
                    parameters={
                        "from_room_id": str(issue.from_room_id),
                        "to_room_id": str(issue.to_room_id),
                        "entry_ids": sorted(map(str, issue.entry_ids)),
                        "required_seconds": issue.required_transfer_seconds,
                        "available_seconds": issue.available_transfer_seconds,
                        "occurrences": issue.occurrences,
                    },
                )
            )
        if issue.preference_id or issue.penalty:
            metrics.append(
                TimetableMetric(
                    code=issue.code,
                    unit="penalty",
                    value=issue.violation_units,
                    weight=issue.preference_weight,
                    penalty=issue.penalty,
                    status="incomplete"
                    if issue.code == "preference_invalid"
                    or (issue.code == "office_distance" and not issue.penalty)
                    else "verified",
                    sources=[
                        MetricSource(
                            entry_ids=issue.entry_ids,
                            teaching_assignment_ids=issue.teaching_assignment_ids,
                            dates=[issue.first_date] if issue.first_date else [],
                        )
                    ],
                    parameters={
                        "preference_id": str(issue.preference_id)
                        if issue.preference_id
                        else None,
                        "entry_ids": sorted(map(str, issue.entry_ids)),
                        "teacher_id": str(issue.teacher_id)
                        if issue.teacher_id
                        else None,
                        "student_ids": sorted(map(str, issue.student_ids)),
                        "room_id": str(issue.room_id) if issue.room_id else None,
                        "first_date": issue.first_date.isoformat()
                        if issue.first_date
                        else None,
                    },
                )
            )
    from .cycles import mondays

    calendar = {
        r["week_starts_on"]
        for r in snapshot.rows(
            "teaching_plan_calendar_weeks", teaching_plan_id=plan["id"]
        )
    }
    data_gaps = []
    if set(mondays(start, end)) - calendar:
        data_gaps.append("calendar_weeks_missing")
    if not slots:
        data_gaps.append("time_slots_missing")
    if not assignments:
        data_gaps.append("teaching_assignments_missing")
    for issue in issues:
        if issue.code in {
            "workload_missing",
            "empty_group",
            "group_composition_unknown",
            "preference_invalid",
            "room_missing",
            "transfer_time_unknown",
            "teacher_qualification_unknown",
        }:
            data_gaps.append(issue.code)
        if issue.code == "office_distance" and issue.penalty == 0:
            data_gaps.append("room_geometry_missing")
    if any(metric.status == "incomplete" for metric in metrics):
        data_gaps.append("incomplete_metrics")
    data_gaps = sorted(set(data_gaps))
    if data_gaps:
        for metric in metrics:
            if metric.status == "verified":
                metric.status = "incomplete"
    return TimetableAnalysis(
        timetable_version_id=version_id,
        revision=snapshot.revision(),
        scope=AnalysisScope(
            date_from=start,
            date_to=end,
            entity_type=entity_type,
            entity_id=entity_id,
            scoring_signature=content_hash(
                {
                    "version": CALCULATION_VERSION,
                    "start": start,
                    "end": end,
                    "preferences": sorted(
                        snapshot.rows(
                            "timetable_preferences", timetable_version_id=version_id
                        ),
                        key=lambda p: str(p["id"]),
                    ),
                }
            ),
            rules=[
                "half_open_dates",
                "distinct_student_ids",
                "gaps_count_empty_teaching_slots",
                "cycle_workloads_are_not_actual_lesson_counts",
                "room_availability_excludes_recorded_unavailability",
                "score_uses_shared_preferences",
                "recorded_directional_transfer_times",
                "recorded_subject_qualifications",
            ],
            unsupported_rules=[
                "unrecorded_transfer_routes",
                "unrecorded_teacher_qualifications",
            ],
        ),
        metrics=metrics[offset : offset + limit],
        total_metrics=len(metrics),
        offset=offset,
        limit=limit,
        soft_penalty=sum(i.penalty for i in issues),
        issues=issues[issue_offset : issue_offset + issue_limit],
        issue_offset=issue_offset,
        issue_limit=issue_limit,
        total_issues=len(issues),
        complete=not data_gaps,
        data_gaps=data_gaps,
    )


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


_readiness_cache: OrderedDict[tuple[str, UUID, str], list[ReadinessFinding]] = (
    OrderedDict()
)
_readiness_lock = Lock()


def readiness(
    current: TimetableService,
    snapshot: PlanningSnapshot,
    version_id: UUID,
    offset: int,
    limit: int,
    *,
    status: ReadinessStatus | None = None,
    resource_type: ReadinessResource | None = None,
    code: str | None = None,
    cycle_week_id: UUID | None = None,
) -> SchoolReadiness:
    snapshot.one("timetable_versions", id=version_id)
    revision = snapshot.revision()
    key = (revision, version_id, CALCULATION_VERSION)
    with _readiness_lock:
        findings = _readiness_cache.get(key)
        if findings is not None:
            _readiness_cache.move_to_end(key)
    if findings is None:
        findings = _readiness_findings(current, snapshot, version_id)
        with _readiness_lock:
            _readiness_cache[key] = findings
            while len(_readiness_cache) > 8:
                _readiness_cache.popitem(last=False)
    counts: Counter[str] = Counter(f.status for f in findings)
    filtered = [
        f
        for f in findings
        if (status is None or f.status == status)
        and (resource_type is None or f.resource_type == resource_type)
        and (code is None or f.code == code)
        and (cycle_week_id is None or f.cycle_week_id == cycle_week_id)
    ]
    return SchoolReadiness(
        timetable_version_id=version_id,
        revision=revision,
        total_findings=len(findings),
        blocking_count=sum(
            f.status == "proven_shortage"
            or any(i.severity == "error" for i in f.issues)
            for f in findings
        ),
        incomplete_count=counts["incomplete"],
        status_counts={
            status: counts[status]
            for status in (
                "proven_shortage",
                "incomplete",
                "not_proven",
                "verified_bound",
            )
        },
        findings=filtered[offset : offset + limit],
        total=len(filtered),
        offset=offset,
        limit=limit,
    )


def _readiness_findings(
    current: TimetableService,
    snapshot: PlanningSnapshot,
    version_id: UUID,
) -> list[ReadinessFinding]:
    version = snapshot.one("timetable_versions", id=version_id)
    plan = snapshot.one("teaching_plans", id=version["teaching_plan_id"])
    year = snapshot.one("school_years", id=plan["school_year_id"])
    start, end = (
        version["valid_from"] or year["starts_on"],
        version["valid_to"] or year["ends_on"],
    )
    slots = snapshot.rows("time_slots", time_grid_id=version["time_grid_id"])
    assignments = snapshot.rows("teaching_assignments", teaching_plan_id=plan["id"])
    loads = {
        (r["teaching_assignment_id"], r["cycle_week_id"]): r["periods"]
        for r in snapshot.rows("teaching_assignment_weeks")
    }
    findings: list[ReadinessFinding] = []
    issues = version_issues(
        validation_service(current, snapshot), version, include_preferences=False
    )
    for issue in issues:
        if issue.code in {
            "workload_missing",
            "division_incomplete",
            "entry_integrity",
            "block_workload",
            "block_members",
            "empty_group",
            "group_composition_unknown",
        }:
            findings.append(
                ReadinessFinding(
                    code=issue.code,
                    status="incomplete",
                    resource_type="group" if issue.division_id else "assignment",
                    resource_id=issue.division_id,
                    cycle_week_id=issue.cycle_week_id,
                    teaching_assignment_ids=issue.teaching_assignment_ids,
                    issues=[issue],
                )
            )
    calendar = snapshot.rows(
        "teaching_plan_calendar_weeks", teaching_plan_id=plan["id"]
    )
    from .cycles import mondays

    calendar_complete = bool(slots) and not (
        set(mondays(start, end)) - {w["week_starts_on"] for w in calendar}
    )
    days = {
        d["calendar_date"]: d["is_teaching_day"]
        for d in snapshot.rows(
            "teaching_plan_calendar_days", teaching_plan_id=plan["id"]
        )
    }
    from zoneinfo import ZoneInfo

    school_zone = ZoneInfo(plan["timezone"])

    def windows(
        week_id: UUID, resource: str, identities: set[UUID]
    ) -> set[tuple[int, UUID]]:
        possible: set[tuple[int, UUID]] = set()
        absences = (
            snapshot.rows("teacher_unavailability")
            if resource == "teacher"
            else room_absences(snapshot)
        )
        for day_index in range(7):
            dates = [
                w["week_starts_on"] + timedelta(days=day_index)
                for w in calendar
                if w["cycle_week_id"] == week_id
            ]
            dates = [
                d for d in dates if start <= d < end and days.get(d, d.weekday() < 5)
            ]
            if not dates:
                continue
            for slot in slots:
                if any(
                    all(
                        not any(
                            a[resource + "_id"] == identity
                            and overlaps(
                                datetime.combine(d, slot["start_time"], school_zone),
                                datetime.combine(d, slot["end_time"], school_zone),
                                instant(a["starts_at"]),
                                instant(a["ends_at"]),
                            )
                            for a in absences
                        )
                        for d in dates
                    )
                    for identity in identities
                ):
                    possible.add((day_index + 1, slot["id"]))
        return possible

    for week in snapshot.rows("teaching_cycle_weeks", teaching_plan_id=plan["id"]):
        availability_known = calendar_complete and any(
            w["cycle_week_id"] == week["id"] for w in calendar
        )
        for teacher_id in sorted({a["teacher_id"] for a in assignments}, key=str):
            own = [a for a in assignments if a["teacher_id"] == teacher_id]
            known = all((a["id"], week["id"]) in loads for a in own)
            demand = sum(loads.get((a["id"], week["id"]), 0) for a in own)
            supply = len(windows(week["id"], "teacher", {teacher_id}))
            findings.append(
                ReadinessFinding(
                    code="teacher_time_capacity",
                    status="incomplete"
                    if not known or not availability_known
                    else "proven_shortage"
                    if demand > supply
                    else "verified_bound",
                    resource_type="teacher",
                    resource_id=teacher_id,
                    cycle_week_id=week["id"],
                    required_periods=demand if known else None,
                    available_periods=supply,
                    teaching_assignment_ids=[a["id"] for a in own],
                )
            )
        for room_type in sorted(
            {
                a["required_room_type_code"]
                for a in assignments
                if a["required_room_type_code"]
            }
        ):
            own = [a for a in assignments if a["required_room_type_code"] == room_type]
            rooms = {
                r["id"] for a in own for r in assignment_rooms(snapshot, version, a)
            }
            known = all((a["id"], week["id"]) in loads for a in own)
            demand = sum(loads.get((a["id"], week["id"]), 0) for a in own)
            supply = sum(len(windows(week["id"], "room", {r})) for r in rooms)
            findings.append(
                ReadinessFinding(
                    code="room_type_time_capacity",
                    status="incomplete"
                    if not known or not availability_known
                    else "proven_shortage"
                    if demand > supply
                    else "verified_bound",
                    resource_type="room_type",
                    room_type_code=room_type,
                    cycle_week_id=week["id"],
                    required_periods=demand if known else None,
                    available_periods=supply,
                    teaching_assignment_ids=[a["id"] for a in own],
                    parameters={
                        "room_ids": sorted(map(str, rooms)),
                        "capacity_basis": "sum_of_suitable_room_slots",
                        "joint_assignment_feasibility": "not_proven",
                    },
                )
            )
        for assignment in assignments:
            qualification = qualification_interval_status(
                snapshot, assignment["teacher_id"], assignment["subject_id"], start, end
            )
            if (
                loads.get((assignment["id"], week["id"]), 0) > 0
                and qualification != "qualified"
            ):
                findings.append(
                    ReadinessFinding(
                        code="teacher_qualification_unknown"
                        if qualification == "unknown"
                        else "teacher_not_qualified",
                        status="incomplete"
                        if qualification == "unknown"
                        else "not_proven",
                        resource_type="teacher",
                        resource_id=assignment["teacher_id"],
                        cycle_week_id=week["id"],
                        teaching_assignment_ids=[assignment["id"]],
                        parameters={
                            "subject_id": str(assignment["subject_id"]),
                            "date_from": start.isoformat(),
                            "date_to": end.isoformat(),
                            "basis": "qualification_must_cover_assessed_interval",
                        },
                    )
                )
            room_ids = {
                r["id"] for r in assignment_rooms(snapshot, version, assignment)
            }
            roster = RosterSnapshot(snapshot)
            if not roster.students(assignment["group_id"], start):
                findings.append(
                    ReadinessFinding(
                        code="group_composition_unknown",
                        status="incomplete",
                        resource_type="group",
                        resource_id=assignment["group_id"],
                        cycle_week_id=week["id"],
                        teaching_assignment_ids=[assignment["id"]],
                    )
                )
            if (
                not room_ids
                and assignment["required_room_type_code"] is not None
                and loads.get((assignment["id"], week["id"]), 0) > 0
            ):
                findings.append(
                    ReadinessFinding(
                        code="suitable_room_missing",
                        status="proven_shortage",
                        resource_type="assignment",
                        resource_id=assignment["id"],
                        cycle_week_id=week["id"],
                        required_periods=loads[(assignment["id"], week["id"])],
                        available_periods=0,
                    )
                )
        for block in snapshot.rows("teaching_blocks", cycle_week_id=week["id"]):
            members = snapshot.rows("teaching_block_members", block_id=block["id"])
            own = [
                a
                for a in assignments
                if a["id"] in {m["teaching_assignment_id"] for m in members}
            ]
            common: set[tuple[int, UUID]] | None = None
            for assignment in own:
                possible = windows(week["id"], "teacher", {assignment["teacher_id"]})
                if assignment["required_room_type_code"] is not None:
                    possible &= windows(
                        week["id"],
                        "room",
                        {
                            r["id"]
                            for r in assignment_rooms(snapshot, version, assignment)
                        },
                    )
                common = possible if common is None else common & possible
            required = max(
                (loads.get((a["id"], week["id"]), 0) for a in own), default=0
            )
            known_loads = all((a["id"], week["id"]) in loads for a in own)
            run_length = lcm(*(a["consecutive_periods"] for a in own)) if own else 1
            ordered_slots = sorted(slots, key=lambda slot: slot["start_time"])
            starts = [
                {
                    "day_of_week": day,
                    "time_slot_id": str(ordered_slots[index]["id"]),
                    "length": run_length,
                }
                for day in range(1, 8)
                for index in range(max(0, len(ordered_slots) - run_length + 1))
                if all(
                    (day, slot["id"]) in (common or set())
                    for slot in ordered_slots[index : index + run_length]
                )
            ]

            findings.append(
                ReadinessFinding(
                    code="block_common_windows",
                    status="incomplete"
                    if not availability_known or not known_loads
                    else "proven_shortage"
                    if len(common or set()) < required or (required > 0 and not starts)
                    else "not_proven",
                    resource_type="block",
                    resource_id=block["id"],
                    cycle_week_id=week["id"],
                    required_periods=required,
                    available_periods=len(common or set()),
                    teaching_assignment_ids=[a["id"] for a in own],
                    parameters={
                        "common_terms": [
                            {"day_of_week": d, "time_slot_id": str(s)}
                            for d, s in sorted(common or set(), key=str)
                        ],
                        "consecutive_start_terms": starts,
                        "required_consecutive_periods": run_length,
                        "distinct_room_allocation": "not_proven",
                        "transfer_feasibility": "not_proven",
                    },
                )
            )
    if not calendar:
        findings.append(
            ReadinessFinding(
                code="calendar_missing", status="incomplete", resource_type="calendar"
            )
        )
    return findings
