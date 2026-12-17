"""Validated soft constraints and deterministic feedback for manual timetabling."""

from collections import defaultdict
from contextlib import suppress
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from math import ceil, hypot
from typing import Any, Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainInput
from bod_core.domain.service import require
from pydantic import Field, StrictInt, model_validator

from .checks import PREFERENCE_OBSERVATION_FIELDS, TimetableGapInterval, TimetableIssue
from .lunch import LunchParameters, evaluate_lunch, minutes


class ScopeParameters(DomainInput):
    scope: Literal["teacher", "student", "both"] = "both"


class GapParameters(ScopeParameters):
    max_gaps: StrictInt = Field(default=0, ge=0, le=30)
    student_weight: StrictInt = Field(default=1, ge=1, le=1000)


class LateParameters(ScopeParameters):
    latest_end: time = time(15)
    latest_end_by_day: dict[int, time | None] = Field(default_factory=dict)
    penalty_mode: Literal["days", "quarter_hours"] = "days"
    day_weights: dict[int, StrictInt] = Field(default_factory=dict)

    @model_validator(mode="after")
    def valid_days(self) -> "LateParameters":
        if any(day < 1 or day > 7 for day in self.latest_end_by_day):
            raise ValueError("late_end_day_invalid")
        if any(
            day < 1 or day > 7 or weight < 1 or weight > 10
            for day, weight in self.day_weights.items()
        ):
            raise ValueError("late_end_priority_invalid")
        return self


def preferred_end(parameters: dict[str, Any], weekday: int) -> time | None:
    overrides = parameters.get("latest_end_by_day", {})
    value = overrides.get(
        weekday, overrides.get(str(weekday), parameters["latest_end"])
    )
    if value is None or isinstance(value, time):
        return value
    return time.fromisoformat(value)


def late_end_priority(parameters: dict[str, Any], weekday: int) -> int:
    weights = parameters.get("day_weights", {})
    return int(weights.get(weekday, weights.get(str(weekday), 1)))


def late_end_units(parameters: dict[str, Any], weekday: int, actual_end: time) -> int:
    target = preferred_end(parameters, weekday)
    if target is None or actual_end <= target:
        return 0
    units = (
        ceil((minutes(actual_end) - minutes(target)) / 15)
        if parameters.get("penalty_mode", "days") == "quarter_hours"
        else 1
    )
    return units * late_end_priority(parameters, weekday)


class SpreadParameters(DomainInput):
    min_day_distance: StrictInt = Field(default=1, ge=1, le=6)
    max_periods_per_day: StrictInt = Field(default=1, ge=1, le=16)


class TeacherParameters(DomainInput):
    teacher_id: UUID
    earliest_start: time | None = None
    latest_end: time | None = None
    preferred_days: list[StrictInt] = Field(default_factory=lambda: [1, 2, 3, 4, 5])

    @model_validator(mode="after")
    def valid_window(self) -> "TeacherParameters":
        if (
            self.earliest_start
            and self.latest_end
            and self.earliest_start >= self.latest_end
        ):
            raise ValueError("Neplatné preferované časové okno.")
        if not self.preferred_days or any(d < 1 or d > 7 for d in self.preferred_days):
            raise ValueError("Neplatné preferované dny.")
        return self


class OfficeParameters(DomainInput):
    teacher_id: UUID
    office_room_id: UUID
    max_distance: StrictInt = Field(default=200, ge=0, le=100000)


class TeachingScopeParameters(DomainInput):
    teaching_assignment_id: UUID | None = None
    subject_id: UUID | None = None
    group_id: UUID | None = None

    @model_validator(mode="after")
    def single_target(self) -> "TeachingScopeParameters":
        if (
            sum(
                value is not None
                for value in (
                    self.teaching_assignment_id,
                    self.subject_id,
                    self.group_id,
                )
            )
            != 1
        ):
            raise ValueError("Zvol právě jedno zadání, předmět nebo skupinu.")
        return self


class TeachingTimeParameters(TeachingScopeParameters):
    earliest_start: time | None = None
    latest_end: time | None = None
    preferred_days: list[StrictInt] = Field(default_factory=lambda: [1, 2, 3, 4, 5])

    @model_validator(mode="after")
    def valid_window(self) -> "TeachingTimeParameters":
        if (
            self.earliest_start
            and self.latest_end
            and self.earliest_start >= self.latest_end
        ):
            raise ValueError("Neplatné preferované časové okno.")
        if not self.preferred_days or any(d < 1 or d > 7 for d in self.preferred_days):
            raise ValueError("Neplatné preferované dny.")
        return self


class PreferredRoomParameters(TeachingScopeParameters):
    room_id: UUID


class EmptyParameters(DomainInput):
    pass


PARAMETERS: dict[str, type[DomainInput]] = {
    "lunch_break": LunchParameters,
    "minimize_gaps": GapParameters,
    "avoid_late_ends": LateParameters,
    "spread_subjects": SpreadParameters,
    "teacher_time": TeacherParameters,
    "prefer_near_office": OfficeParameters,
    "minimize_transfers": ScopeParameters,
    "prefer_home_room": EmptyParameters,
    "teaching_time": TeachingTimeParameters,
    "prefer_room": PreferredRoomParameters,
}


def parse_parameters(code: str, values: dict[str, Any] | None) -> DomainInput:
    require(code in PARAMETERS, "Nepodporovaná preference.")
    return PARAMETERS[code].model_validate(values or {})


def validate_preference(service: Any, data: dict[str, Any]) -> None:
    parsed = parse_parameters(data["code"], data["parameters"])
    values = parsed.model_dump()
    if values.get("teacher_id"):
        service.user_role(values["teacher_id"], "teacher")
    if values.get("office_room_id"):
        room = service.repo.one("rooms", id=values["office_room_id"])
        require(room["is_active"], "Kabinet musí být aktivní místnost.")
    if values.get("room_id"):
        room = service.repo.one("rooms", id=values["room_id"])
        require(room["is_active"], "Preferovaná učebna musí být aktivní.")
    version = service.repo.one("timetable_versions", id=data["timetable_version_id"])
    plan = service.repo.one("teaching_plans", id=version["teaching_plan_id"])
    for key, table in (
        ("teaching_assignment_id", "teaching_assignments"),
        ("group_id", "teaching_groups"),
        ("subject_id", "subjects"),
    ):
        if values.get(key):
            target = service.repo.one(table, id=values[key])
            if key == "teaching_assignment_id":
                require(
                    target["teaching_plan_id"] == plan["id"], "Zadání má jiný plán."
                )
            if key == "group_id":
                if data["code"] == "lunch_break":
                    from .planning import fail

                    if target["source_class_id"] is None:
                        fail("lunch_scope_invalid", "lunch_scope_invalid")
                require(
                    target["school_year_id"] == plan["school_year_id"],
                    "Skupina má jiný školní rok.",
                )
    data["parameters"] = parsed.model_dump(mode="json")


def assignment_structure_issues(
    repo: DomainRepository, version: dict[str, Any]
) -> list[TimetableIssue]:
    entries = repo.rows("timetable_entries", timetable_version_id=version["id"])
    slots = sorted(
        repo.rows("time_slots", time_grid_id=version["time_grid_id"]),
        key=lambda r: r["start_time"],
    )
    positions = {s["id"]: i for i, s in enumerate(slots)}
    assignments = {
        a["id"]: a
        for a in repo.rows(
            "teaching_assignments", teaching_plan_id=version["teaching_plan_id"]
        )
    }
    grouped: dict[tuple[Any, ...], list[dict[str, Any]]] = defaultdict(list)
    for entry in entries:
        if (
            entry["time_slot_id"] in positions
            and entry["teaching_assignment_id"] in assignments
        ):
            grouped[
                (
                    entry["teaching_assignment_id"],
                    entry["cycle_week_id"],
                    entry["day_of_week"],
                    entry["room_id"],
                )
            ].append(entry)
    issues = []
    for (assignment_id, week_id, _day, _room_id), rows in grouped.items():
        assignment = assignments[assignment_id]
        ordered = sorted(rows, key=lambda e: positions[e["time_slot_id"]])
        runs: list[list[dict[str, Any]]] = []
        for entry in ordered:
            if (
                not runs
                or positions[entry["time_slot_id"]]
                != positions[runs[-1][-1]["time_slot_id"]] + 1
            ):
                runs.append([])
            runs[-1].append(entry)
        for run in runs:
            context: dict[str, Any] = dict(
                entry_ids=[r["id"] for r in run],
                teaching_assignment_ids=[assignment_id],
                cycle_week_id=week_id,
            )
            if len(run) % assignment["consecutive_periods"]:
                issues.append(
                    TimetableIssue(
                        code="consecutive_periods",
                        message=(
                            f"Požadovaná délka: {assignment['consecutive_periods']} "
                            "navazujících hodin."
                        ),
                        recommendation="Spoj hodiny do požadované délky v jednom dni.",
                        recommendation_code="join_consecutive_periods",
                        required_consecutive_periods=assignment["consecutive_periods"],
                        actual_consecutive_periods=len(run),
                        **context,
                    )
                )
            preferred = assignment["preferred_start_position"]
            first = slots[positions[run[0]["time_slot_id"]]]
            if preferred is not None and first["position"] < preferred:
                issues.append(
                    TimetableIssue(
                        code="preferred_start",
                        severity="warning",
                        penalty=preferred - first["position"],
                        preference_weight=1,
                        violation_units=preferred - first["position"],
                        message="Výuka začíná dříve než v doporučené hodině.",
                        recommendation=(
                            f"Posuň začátek nejdříve na {preferred}. hodinu."
                        ),
                        recommendation_code="move_to_preferred_start",
                        preferred_start_position=preferred,
                        actual_start_position=first["position"],
                        **context,
                    )
                )
    return issues


def gap_intervals(
    rows: list[dict[str, Any]],
    slots: list[dict[str, Any]],
    windows: list[LunchParameters],
    zone: ZoneInfo,
) -> list[dict[str, Any]]:
    intervals: list[dict[str, Any]] = []
    previous_end: datetime | None = None
    for row in rows:
        start = row["starts_at"].astimezone(zone)
        end = row["ends_at"].astimezone(zone)
        if previous_end is not None and previous_end < start:
            count = sum(
                previous_end.time() <= slot["start_time"]
                and slot["end_time"] <= start.time()
                for slot in slots
            )
            if count:
                intervals.append(
                    {
                        "starts_at": previous_end,
                        "ends_at": start,
                        "free_periods": count,
                        "overlaps_lunch_window": any(
                            previous_end.time() < window.window_end
                            and window.window_start < start.time()
                            for window in windows
                        ),
                    }
                )
        previous_end = max(previous_end or end, end)
    return intervals


@dataclass(slots=True)
class _ScheduleDay:
    kind: str
    identity: UUID
    day: date
    rows: list[dict[str, Any]]
    occurrences: int = 1


def _daily_schedules(
    lessons: list[dict[str, Any]],
    scope: str,
    zone: ZoneInfo,
    lunch_breaks: dict[tuple[UUID, date], list[tuple[float, float]]],
    summarized: bool,
) -> list[_ScheduleDay]:
    daily: dict[tuple[str, UUID, date], list[dict[str, Any]]] = defaultdict(list)
    patterns: dict[int, tuple[Any, ...]] = {}
    for row in lessons:
        start = row["starts_at"].astimezone(zone)
        day = start.date()
        if scope in {"teacher", "both"}:
            daily["teacher", row["teacher_id"], day].append(row)
        if scope in {"student", "both"}:
            for student in row["students"]:
                daily["student", student, day].append(row)
        if summarized:
            end = row["ends_at"].astimezone(zone)
            patterns[id(row)] = (
                row["timetable_entry_id"],
                row["room_id"],
                start.time(),
                end.time(),
                end.date() - day,
                start.utcoffset(),
                end.utcoffset(),
            )

    # opakovani pocitame zvlast pro kazdeho zaka i ucitele. zmena hodiny,
    # mistnosti nebo obeda vytvori samostatny den pro posouzeni
    result: list[_ScheduleDay] = []
    repeated: dict[tuple[Any, ...], _ScheduleDay] = {}
    for (kind, identity, day), rows in daily.items():
        rows.sort(key=lambda r: r["starts_at"])
        if summarized:
            key = (
                kind,
                identity,
                day.isoweekday(),
                tuple(patterns[id(row)] for row in rows),
                tuple(lunch_breaks.get((identity, day), ())),
            )
            previous = repeated.get(key)
            if previous is not None:
                previous.occurrences += 1
                if day < previous.day:
                    previous.day, previous.rows = day, rows
                continue
        schedule = _ScheduleDay(kind, identity, day, rows)
        result.append(schedule)
        if summarized:
            repeated[key] = schedule
    return result


def preference_issues(
    repo: DomainRepository,
    version: dict[str, Any],
    lessons: list[dict[str, Any]],
    *,
    summarized: bool = False,
    lunch_breaks: dict[tuple[UUID, date], list[tuple[float, float]]] | None = None,
) -> list[TimetableIssue]:
    from bod_core.access.repository import AccessError
    from pydantic import ValidationError

    entries = {
        e["id"]: e
        for e in repo.rows("timetable_entries", timetable_version_id=version["id"])
    }
    slots = repo.rows("time_slots", time_grid_id=version["time_grid_id"])
    rooms = {r["id"]: r for r in repo.rows("rooms")}
    plan = repo.one("teaching_plans", id=version["teaching_plan_id"])
    zone = ZoneInfo(plan["timezone"])
    lunch_windows = []
    for rule in repo.rows(
        "timetable_preferences", timetable_version_id=version["id"], code="lunch_break"
    ):
        if rule["weight"] > 0:
            with suppress(ValidationError):
                lunch_windows.append(
                    LunchParameters.model_validate(rule["parameters"] or {})
                )
    homes: dict[Any, set[Any]] = defaultdict(set)
    for home in repo.rows("group_home_rooms"):
        homes[home["group_id"]].add(home["room_id"])
    issues: list[TimetableIssue] = []
    if lunch_breaks is None:
        lunch_breaks = evaluate_lunch(repo, lessons)[1]
    # lokalni casy a shodne denni rozvrhy pocitame jednou pro tuto kontrolu
    local_times: dict[int, tuple[date, time, time]] = {}
    for row in lessons:
        start = row["starts_at"].astimezone(zone)
        local_times[id(row)] = (
            start.date(),
            start.time(),
            row["ends_at"].astimezone(zone).time(),
        )
    slot_times = [
        (slot, minutes(slot["start_time"]), minutes(slot["end_time"])) for slot in slots
    ]
    gap_cache: dict[
        tuple[tuple[int, ...], tuple[tuple[float, float], ...]],
        tuple[list[dict[str, Any]], list[dict[str, Any]]],
    ] = {}
    schedules: dict[str, list[_ScheduleDay]] = {}
    for preference in repo.rows(
        "timetable_preferences", timetable_version_id=version["id"]
    ):
        if preference["weight"] == 0:
            continue
        try:
            params = parse_parameters(
                preference["code"], preference["parameters"]
            ).model_dump()
            if params.get("teacher_id"):
                repo.one("people", id=params["teacher_id"])
            if params.get("office_room_id"):
                repo.one("rooms", id=params["office_room_id"])
            for key, table in (
                ("teaching_assignment_id", "teaching_assignments"),
                ("group_id", "teaching_groups"),
                ("subject_id", "subjects"),
                ("room_id", "rooms"),
            ):
                if params.get(key):
                    target = repo.one(table, id=params[key])
                    if key == "teaching_assignment_id":
                        require(
                            target["teaching_plan_id"] == plan["id"],
                            "Zadání má jiný plán.",
                        )
                    if key == "group_id":
                        require(
                            target["school_year_id"] == plan["school_year_id"],
                            "Skupina má jiný školní rok.",
                        )
                    if key == "room_id":
                        require(target["is_active"], "Preferovaná učebna není aktivní.")
        except (ValidationError, AccessError):
            issues.append(
                TimetableIssue(
                    code="preference_invalid",
                    severity="warning",
                    preference_id=preference["id"],
                    message="Preference má neplatné parametry nebo odstraněnou vazbu.",
                )
            )
            continue

        repeated: dict[tuple[Any, ...], TimetableIssue] = {}

        def emit(
            code: Any,
            message: str,
            rows: list[dict[str, Any]],
            units: float,
            recommendation: str,
            recommendation_code: str,
            preference: dict[str, Any] = preference,
            repeated: dict[tuple[Any, ...], TimetableIssue] = repeated,
            occurrences: int = 1,
            **extra: Any,
        ) -> None:
            units *= occurrences
            entry_ids = sorted({r["timetable_entry_id"] for r in rows}, key=str)
            first_date = min(local_times[id(r)][0] for r in rows)
            key = (
                code,
                tuple(entry_ids),
                tuple(
                    (name, tuple(value) if isinstance(value, list) else value)
                    for name, value in sorted(extra.items())
                    if name not in PREFERENCE_OBSERVATION_FIELDS
                ),
            )
            previous = repeated.get(key) if summarized else None
            if previous is not None:
                previous.occurrences += occurrences
                previous.penalty += units * preference["weight"]
                previous.violation_units += units
                if previous.first_date is None or first_date < previous.first_date:
                    previous.first_date = first_date
                    for field in PREFERENCE_OBSERVATION_FIELDS:
                        if field in extra:
                            value = extra[field]
                            if field == "gap_intervals":
                                value = [
                                    TimetableGapInterval.model_validate(item)
                                    for item in value
                                ]
                            setattr(previous, field, value)
                return
            issue = TimetableIssue(
                code=code,
                severity="warning",
                message=message,
                preference_id=preference["id"],
                occurrences=occurrences,
                penalty=units * preference["weight"],
                preference_weight=preference["weight"],
                violation_units=units,
                entry_ids=entry_ids,
                teaching_assignment_ids=sorted(
                    {
                        entries[identity]["teaching_assignment_id"]
                        for identity in entry_ids
                    },
                    key=str,
                ),
                first_date=first_date,
                recommendation=recommendation,
                recommendation_code=recommendation_code,
                **extra,
            )
            issues.append(issue)
            if summarized:
                repeated[key] = issue

        code = preference["code"]
        if code in {"teaching_time", "prefer_room"}:
            for row in lessons:
                assignment_id = entries[row["timetable_entry_id"]][
                    "teaching_assignment_id"
                ]
                if any(
                    params.get(key) is not None and params[key] != value
                    for key, value in (
                        ("teaching_assignment_id", assignment_id),
                        ("subject_id", row["subject_id"]),
                        ("group_id", row["group_id"]),
                    )
                ):
                    continue
                if code == "prefer_room":
                    if row["room_id"] != params["room_id"]:
                        emit(
                            "room_preference",
                            "Výuka nevyužívá preferovanou učebnu.",
                            [row],
                            1,
                            "Zvaž preferovanou učebnu, pokud splňuje tvrdá pravidla.",
                            "consider_preferred_room",
                            room_id=row["room_id"],
                            preferred_room_id=params["room_id"],
                        )
                elif (
                    local_times[id(row)][0].isoweekday() not in params["preferred_days"]
                    or (
                        params["earliest_start"]
                        and local_times[id(row)][1] < params["earliest_start"]
                    )
                    or (
                        params["latest_end"]
                        and local_times[id(row)][2] > params["latest_end"]
                    )
                ):
                    emit(
                        "teaching_time_preference",
                        "Výuka je mimo preferované časové okno.",
                        [row],
                        1,
                        "Zvaž preferované dny a časové okno výuky.",
                        "consider_teaching_time_preference",
                    )
        elif code in {"minimize_gaps", "avoid_late_ends", "minimize_transfers"}:
            scope = params["scope"]
            if scope not in schedules:
                schedules[scope] = _daily_schedules(
                    lessons, scope, zone, lunch_breaks, summarized
                )
            for schedule in schedules[scope]:
                kind, identity = schedule.kind, schedule.identity
                _day, rows = schedule.day, schedule.rows
                context: dict[str, Any] = (
                    {"teacher_id": identity}
                    if kind == "teacher"
                    else {"student_ids": [identity]}
                )
                context["occurrences"] = schedule.occurrences
                if code == "avoid_late_ends":
                    last = max(rows, key=lambda r: r["ends_at"])
                    target_end = preferred_end(params, _day.isoweekday())
                    if target_end is not None and local_times[id(last)][2] > target_end:
                        emit(
                            "late_end",
                            "Výuka končí později než preferovaný konec.",
                            [last],
                            late_end_units(
                                params, _day.isoweekday(), local_times[id(last)][2]
                            ),
                            "Přesuň poslední hodinu do dřívějšího volného termínu.",
                            "move_last_lesson_earlier",
                            preferred_latest_end=target_end,
                            actual_latest_end=last["ends_at"].astimezone(zone).time(),
                            preferred_end=target_end,
                            actual_end=last["ends_at"].astimezone(zone),
                            timezone=plan["timezone"],
                            **context,
                        )
                elif code == "minimize_gaps":
                    # bezne prestavky a platny obed zaka nejsou volne vyucovaci hodiny
                    lunch_intervals = lunch_breaks.get((identity, _day), [])
                    profile = (tuple(id(row) for row in rows), tuple(lunch_intervals))
                    if profile not in gap_cache:
                        first = min(local_times[id(r)][1] for r in rows)
                        last_end = max(local_times[id(r)][2] for r in rows)
                        free_slots = [
                            slot
                            for slot, slot_start, slot_end in slot_times
                            if first <= slot["start_time"]
                            and slot["end_time"] <= last_end
                            and not any(
                                slot_start < end and start < slot_end
                                for start, end in lunch_intervals
                            )
                            and not any(
                                local_times[id(r)][1] < slot["end_time"]
                                and slot["start_time"] < local_times[id(r)][2]
                                for r in rows
                            )
                        ]
                        gap_cache[profile] = (
                            free_slots,
                            gap_intervals(
                                rows,
                                free_slots,
                                [] if lunch_intervals else lunch_windows,
                                zone,
                            ),
                        )
                    free_slots, intervals = gap_cache[profile]
                    gaps = len(free_slots)
                    if gaps > params["max_gaps"]:
                        emit(
                            "gaps",
                            f"Rozvrh obsahuje {gaps} volných hodin mezi výukou.",
                            rows,
                            (gaps - params["max_gaps"])
                            * (
                                params.get("student_weight", 1)
                                if kind == "student"
                                else 1
                            ),
                            "Přesuň krajní hodinu do mezery a znovu ověř kolize.",
                            "reduce_schedule_gaps",
                            actual_gaps=gaps,
                            allowed_gaps=params["max_gaps"],
                            gap_intervals=intervals,
                            gap_count=gaps,
                            gap_limit=params["max_gaps"],
                            timezone=plan["timezone"],
                            **context,
                        )
                else:
                    for previous, following in zip(rows, rows[1:], strict=False):
                        if (
                            previous["room_id"]
                            and following["room_id"]
                            and previous["room_id"] != following["room_id"]
                        ):
                            emit(
                                "room_transfer",
                                "Navazující výuka vyžaduje přesun mezi místnostmi.",
                                [previous, following],
                                1,
                                "Zvaž společnou vhodnou učebnu pro navazující výuku.",
                                "consider_shared_room",
                                **context,
                            )
        elif code == "spread_subjects":
            weekly: dict[tuple[Any, ...], list[dict[str, Any]]] = defaultdict(list)
            for row in lessons:
                day = row["starts_at"].astimezone(zone).date()
                weekly[
                    (
                        row["group_id"],
                        row["subject_id"],
                        day - timedelta(days=day.weekday()),
                    )
                ].append(row)
            assignments = {
                a["id"]: a
                for a in repo.rows(
                    "teaching_assignments", teaching_plan_id=version["teaching_plan_id"]
                )
            }
            for rows in weekly.values():
                by_day: dict[Any, list[dict[str, Any]]] = defaultdict(list)
                for row in rows:
                    by_day[local_times[id(row)][0]].append(row)
                days = sorted(by_day)
                for day_rows in by_day.values():
                    # pozadovany blok cviceni zamerne soustreduje vyuku
                    limit = max(
                        params["max_periods_per_day"],
                        max(
                            assignments[
                                entries[r["timetable_entry_id"]][
                                    "teaching_assignment_id"
                                ]
                            ]["consecutive_periods"]
                            for r in day_rows
                        ),
                    )
                    if len(day_rows) > limit:
                        emit(
                            "subject_distribution",
                            "Předmět má příliš mnoho hodin v jednom dni.",
                            day_rows,
                            len(day_rows) - limit,
                            "Rozlož část výuky předmětu do jiného dne.",
                            "spread_daily_subject_load",
                            actual_daily_periods=len(day_rows),
                            max_daily_periods=limit,
                        )
                for left, right in zip(days, days[1:], strict=False):
                    distance = (right - left).days
                    if distance < params["min_day_distance"]:
                        emit(
                            "subject_distribution",
                            "Výukové dny stejného předmětu jsou příliš blízko.",
                            by_day[left] + by_day[right],
                            params["min_day_distance"] - distance,
                            "Zvol mezi výukovými dny větší odstup.",
                            "increase_subject_day_spacing",
                            actual_day_distance=distance,
                            min_day_distance=params["min_day_distance"],
                        )
        elif code == "teacher_time":
            for row in lessons:
                if row["teacher_id"] != params["teacher_id"]:
                    continue
                if (
                    local_times[id(row)][0].isoweekday() not in params["preferred_days"]
                    or (
                        params["earliest_start"]
                        and local_times[id(row)][1] < params["earliest_start"]
                    )
                    or (
                        params["latest_end"]
                        and local_times[id(row)][2] > params["latest_end"]
                    )
                ):
                    emit(
                        "teacher_preference",
                        "Výuka je mimo osobní časovou preferenci učitele.",
                        [row],
                        1,
                        "Zvaž termín v preferovaných dnech a časovém okně učitele.",
                        "consider_teacher_time_preference",
                        teacher_id=row["teacher_id"],
                    )
        elif code == "prefer_home_room":
            for row in lessons:
                if (
                    homes[row["group_id"]]
                    and row["room_id"] not in homes[row["group_id"]]
                ):
                    emit(
                        "home_room",
                        "Výuka nevyužívá kmenovou učebnu skupiny.",
                        [row],
                        1,
                        "Zvaž kmenovou učebnu, pokud splňuje typ a kapacitu.",
                        "consider_home_room",
                        room_id=row["room_id"],
                    )
        elif code == "prefer_near_office":
            office = rooms[params["office_room_id"]]
            for row in lessons:
                if row["teacher_id"] != params["teacher_id"]:
                    continue
                room = rooms.get(row["room_id"])
                if room is None:
                    continue
                located = all(
                    r[k] is not None
                    for r in (office, room)
                    for k in ("floor_id", "x", "y", "width", "height")
                )
                if not located:
                    emit(
                        "office_distance",
                        "Blízkost kabinetu nelze vyhodnotit bez polohy místností.",
                        [row],
                        0,
                        "Doplň patro a polohu kabinetu i učebny.",
                        "provide_room_locations",
                        teacher_id=row["teacher_id"],
                        room_id=room["id"],
                    )
                elif (
                    office["floor_id"] != room["floor_id"]
                    or hypot(
                        office["x"]
                        + office["width"] / 2
                        - room["x"]
                        - room["width"] / 2,
                        office["y"]
                        + office["height"] / 2
                        - room["y"]
                        - room["height"] / 2,
                    )
                    > params["max_distance"]
                ):
                    emit(
                        "office_distance",
                        "Učebna je mimo preferovanou blízkost kabinetu.",
                        [row],
                        1,
                        "Zvaž vhodnou učebnu na stejném patře blíže ke kabinetu.",
                        "consider_room_near_office",
                        teacher_id=row["teacher_id"],
                        room_id=room["id"],
                    )
    return issues


def consecutive_occurrence_issues(
    repo: DomainRepository, lessons: list[dict[str, Any]]
) -> list[TimetableIssue]:
    """Protect required practical blocks when substitutions change concrete lessons."""
    entries = {e["id"]: e for e in repo.rows("timetable_entries")}
    assignments = {a["id"]: a for a in repo.rows("teaching_assignments")}
    grids: dict[Any, list[dict[str, Any]]] = defaultdict(list)
    for slot in repo.rows("time_slots"):
        grids[slot["time_grid_id"]].append(slot)
    positions = {
        (slot["time_grid_id"], slot["start_time"], slot["end_time"]): index
        for slots in grids.values()
        for index, slot in enumerate(sorted(slots, key=lambda s: s["start_time"]))
    }
    versions = {v["id"]: v for v in repo.rows("timetable_versions")}
    grouped: dict[tuple[Any, ...], list[dict[str, Any]]] = defaultdict(list)
    for row in lessons:
        assignment = assignments[
            entries[row["timetable_entry_id"]]["teaching_assignment_id"]
        ]
        if assignment["consecutive_periods"] > 1:
            grouped[
                (
                    assignment["id"],
                    row["timetable_version_id"],
                    row["starts_at"].date(),
                    row["teacher_id"],
                    row["room_id"],
                )
            ].append(row)
    issues = []
    for (assignment_id, version_id, _day, teacher_id, room_id), rows in grouped.items():
        grid_id = versions[version_id]["time_grid_id"]

        def position(row: dict[str, Any], grid_id: Any = grid_id) -> int:
            return positions[(grid_id, row["starts_at"].time(), row["ends_at"].time())]

        runs: list[list[dict[str, Any]]] = []
        for row in sorted(rows, key=position):
            if not runs or position(row) != position(runs[-1][-1]) + 1:
                runs.append([])
            runs[-1].append(row)
        length = assignments[assignment_id]["consecutive_periods"]
        for run in runs:
            if len(run) % length:
                issues.append(
                    TimetableIssue(
                        code="consecutive_substitution",
                        required_consecutive_periods=length,
                        actual_consecutive_periods=len(run),
                        message=(
                            "Konkrétní výuka nedodržuje požadovanou délku "
                            "navazujícího bloku."
                        ),
                        entry_ids=sorted(
                            (r["timetable_entry_id"] for r in run), key=str
                        ),
                        teaching_assignment_ids=[assignment_id],
                        teacher_id=teacher_id,
                        room_id=room_id,
                        first_date=run[0]["starts_at"].date(),
                    )
                )
    return issues
