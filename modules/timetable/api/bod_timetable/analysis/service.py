from collections import Counter, OrderedDict, defaultdict
from datetime import date, datetime, timedelta
from math import lcm
from threading import Lock
from typing import Any, Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from bod_core.domain.services import instant, overlaps, require
from bod_school.repository import RosterSnapshot

from ..checks import TimetableIssue
from ..diagnostics import version_issues
from ..lunch import evaluate_lunch
from ..mobility import qualification_interval_status
from ..planning import validation_service
from ..repository import PlanningSnapshot, content_hash, resolved_lessons
from ..room_selection import assignment_rooms
from ..services import TimetableService
from .daily import daily_profiles
from .result import AnalysisResult, MetricValue
from .schemas import (
    CALCULATION_VERSION,
    UNSUPPORTED_RULES,
    AnalysisScope,
    MetricSource,
    ReadinessFinding,
    ReadinessResource,
    ReadinessStatus,
    SchoolReadiness,
)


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
    metric_code: str | None = None,
    metric_group: Literal["summary", "all"] = "all",
    metric_entity_type: Literal["teacher", "student"] | None = None,
    minimum_value: float | None = None,
    metric_sort: Literal["source", "value_desc", "value_asc"] = "source",
    version_findings: list[TimetableIssue] | None = None,
) -> AnalysisResult:
    version = snapshot.one("timetable_versions", id=version_id)
    plan = snapshot.one("teaching_plans", id=version["teaching_plan_id"])
    year = snapshot.one("school_years", id=plan["school_year_id"])
    zone = ZoneInfo(plan["timezone"])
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
                if e["valid_from"] <= row["starts_at"].astimezone(zone).date()
                and (
                    e["valid_to"] is None
                    or row["starts_at"].astimezone(zone).date() < e["valid_to"]
                )
            }
            return bool(enrolled & row["students"])
        return entity_type == "school" or row[entity_type + "_id"] == entity_id

    lessons = [r for r in all_lessons if selected(r)]
    if entity_type == "class":
        lessons = [
            r
            | {
                "students": r["students"]
                & class_students_on(r["starts_at"].astimezone(zone).date())
            }
            for r in lessons
        ]
    own_ids = {r["timetable_entry_id"] for r in lessons}
    # sdilene nalezy plati jen pro cele obdobi stejneho nemenneho navrhu
    checked = (
        version_findings
        if version_findings is not None and date_from is None and date_to is None
        else version_issues(
            validation_service(current, snapshot),
            version | {"valid_from": start, "valid_to": end},
            include_preferences=False,
        )
    )
    issues = [
        i
        for i in checked
        if (entity_type == "school" or own_ids.intersection(i.entry_ids))
        and (i.first_date is None or start <= i.first_date < end)
    ]
    # preference se pocitaji ze stejneho validatoru pouze nad vybranym obdobim
    from ..preferences import preference_issues

    issues = [
        i
        for i in issues
        if i.preference_id is None
        or i.code in {"lunch_break_missing", "lunch_rule_invalid"}
    ]
    lunch_breaks = evaluate_lunch(snapshot, all_lessons)[1]
    issues.extend(
        i
        for i in preference_issues(
            snapshot, version, all_lessons, lunch_breaks=lunch_breaks
        )
        if entity_type == "school" or own_ids.intersection(i.entry_ids)
    )
    metrics: list[MetricValue] = []

    source_cache: dict[int, tuple[list[dict[str, Any]], list[MetricSource]]] = {}

    def emit(
        code: str,
        unit: Any,
        value: float | None,
        rows: list[dict[str, Any]],
        **kwargs: Any,
    ) -> None:
        sources: list[MetricSource] = []
        if rows:
            cached = source_cache.get(id(rows))
            if cached is None:
                sources = [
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
                        dates=sorted(
                            {r["starts_at"].astimezone(zone).date() for r in rows}
                        ),
                    )
                ]
                # drzeni radku zabranuje opetovnemu pouziti jejich id v tomto vypoctu
                source_cache[id(rows)] = (rows, sources)
            else:
                sources = cached[1]
        metrics.append(
            MetricValue(code=code, unit=unit, value=value, sources=sources, **kwargs)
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
                MetricValue(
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
    profiles = daily_profiles(
        all_lessons, lessons, slots, lunch_breaks, zone, entity_type, entity_id
    )
    for parameters, rows, values in profiles:
        for code, value in values.items():
            unit = (
                "periods"
                if code in {"daily_load", "gaps"}
                else "count"
                if code == "room_transfers"
                else "minutes"
            )
            emit(code, unit, value, rows, parameters=parameters)
    for kind in ("student", "teacher"):
        own = [
            (rows, values) for p, rows, values in profiles if p["entity_type"] == kind
        ]
        if not own:
            continue
        for suffix, value, unit in (
            ("gap_periods", sum(v["gaps"] for _, v in own), "periods"),
            ("days_with_gaps", sum(v["gaps"] > 0 for _, v in own), "count"),
            ("max_day_span", max(v["day_span"] for _, v in own), "minutes"),
        ):
            emit(
                f"{kind}_{suffix}",
                unit,
                value,
                [],
                parameters={"basis": "person_days", "entity_type": kind},
            )
    by_subject: dict[tuple[UUID, UUID, date], list[dict[str, Any]]] = defaultdict(list)
    for row in lessons:
        by_subject[
            (
                row["group_id"],
                row["subject_id"],
                row["starts_at"].astimezone(zone).date(),
            )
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
                MetricValue(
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
                MetricValue(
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
                MetricValue(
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
    from ..cycles import mondays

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
    # chybejici presuny nebo kvalifikace nezneplatnuji overene casy vyuky
    missing = set(data_gaps)
    for metric in metrics:
        uncertain = (
            bool(missing & {"calendar_weeks_missing", "teaching_assignments_missing"})
            and metric.code != "cycle_workload_coverage"
        )
        if missing & {"empty_group", "group_composition_unknown"}:
            uncertain |= (
                metric.parameters.get("entity_type") == "student"
                or metric.code.startswith("student_")
                or metric.code == "affected_students"
            )
        if "time_slots_missing" in missing:
            uncertain |= metric.code in {
                "gaps",
                "gap_minutes",
                "room_utilization",
                "student_gap_periods",
                "teacher_gap_periods",
                "student_days_with_gaps",
                "teacher_days_with_gaps",
            }
        if "room_missing" in missing:
            uncertain |= metric.code in {"room_transfers", "room_utilization"}
        if uncertain and metric.status == "verified":
            metric.status = "incomplete"
    if any(metric.status == "incomplete" for metric in metrics):
        data_gaps.append("incomplete_metrics")
    data_gaps = sorted(set(data_gaps))
    summary_codes = {"actual_lessons", "affected_students"} | {
        f"{kind}_{suffix}"
        for kind in ("student", "teacher")
        for suffix in ("gap_periods", "days_with_gaps", "max_day_span")
    }
    metrics = [
        metric
        for metric in metrics
        if (metric_group != "summary" or metric.code in summary_codes)
        and (metric_code is None or metric.code == metric_code)
        and (
            metric_entity_type is None
            or metric.parameters.get("entity_type") == metric_entity_type
        )
        and (
            minimum_value is None
            or metric.value is not None
            and metric.value >= minimum_value
        )
    ]
    if metric_sort != "source":
        metrics.sort(
            key=lambda m: (
                m.value is None,
                (-(m.value or 0) if metric_sort == "value_desc" else m.value or 0),
            )
        )
    return AnalysisResult(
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
            unsupported_rules=list(UNSUPPORTED_RULES),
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
    from ..cycles import mondays

    calendar_complete = bool(slots) and not (
        set(mondays(start, end)) - {w["week_starts_on"] for w in calendar}
    )
    days = {
        d["calendar_date"]: d["is_teaching_day"]
        for d in snapshot.rows(
            "teaching_plan_calendar_days", teaching_plan_id=plan["id"]
        )
    }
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
