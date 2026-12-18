from collections import Counter, defaultdict
from collections.abc import Iterator
from datetime import date, time
from math import hypot
from typing import TYPE_CHECKING, Any

from bod_core.access.repository import AccessError
from ortools.sat.python import cp_model_helper
from pydantic import ValidationError

from ..preferences import (
    late_end_priority,
    late_end_units,
    parse_parameters,
    preferred_end,
)
from .resource_slots import compile_slot_transfers, resource_slots

if TYPE_CHECKING:
    from .model import Event, TimetableModel


def preference_rules(
    builder: "TimetableModel",
) -> Iterator[tuple[str, int, dict[str, Any]]]:
    rules = builder.snapshot.rows(
        "timetable_preferences", timetable_version_id=builder.version["id"]
    )
    for rule in rules:
        builder.checkpoint()
        if rule["weight"] <= 0 or rule["code"] == "lunch_break":
            continue
        try:
            params = parse_parameters(rule["code"], rule["parameters"]).model_dump()
        except (ValidationError, AccessError):
            continue
        yield rule["code"], rule["weight"], params


def matches_assignment(params: dict[str, Any], assignment: dict[str, Any]) -> bool:
    return all(
        params.get(key) is None or params[key] == value
        for key, value in (
            ("teaching_assignment_id", assignment["id"]),
            ("subject_id", assignment["subject_id"]),
            ("group_id", assignment["group_id"]),
        )
    )


def compile_preferences(builder: "TimetableModel") -> None:
    from .model import seconds

    model = builder.model
    false = model.new_constant(0)
    terms: dict[int, cp_model_helper.Literal] = {}
    weights: Counter[int] = Counter()
    predicates: dict[tuple[Any, ...], cp_model_helper.Literal] = {}
    disjunctions: dict[tuple[int, ...], cp_model_helper.Literal] = {}
    interval_patterns: dict[tuple[str, ...], tuple[int, ...]] = {}

    def either(values: list[cp_model_helper.Literal]) -> cp_model_helper.Literal:
        key = tuple(sorted({v.index for v in values}))
        if not key:
            return false
        if len(key) == 1:
            return values[0]
        if key not in disjunctions:
            result = model.new_bool_var(f"any_{len(disjunctions)}")
            model.add_bool_or(values).only_enforce_if(result)
            model.add_bool_and([v.Not() for v in values]).only_enforce_if(result.Not())
            disjunctions[key] = result
        return disjunctions[key]

    def compare(value: Any, operator: str, other: Any) -> cp_model_helper.Literal:
        if isinstance(value, int) and isinstance(other, int):
            return (
                builder.true
                if {"lt": value < other, "gt": value > other, "ne": value != other}[
                    operator
                ]
                else false
            )
        key = (
            getattr(value, "index", ("constant", value)),
            operator,
            getattr(other, "index", ("constant", other)),
        )
        if key not in predicates:
            result = model.new_bool_var(f"compare_{len(predicates)}")
            expression = (
                value < other
                if operator == "lt"
                else value > other
                if operator == "gt"
                else value != other
            )
            model.add(expression).only_enforce_if(result)
            inverse = (
                value >= other
                if operator == "lt"
                else value <= other
                if operator == "gt"
                else value == other
            )
            model.add(inverse).only_enforce_if(result.Not())
            predicates[key] = result
        return predicates[key]

    def cost(value: cp_model_helper.Literal, weight: int) -> None:
        terms[value.index] = value
        weights[value.index] += weight

    def room_in(value: Any, indices: set[int]) -> cp_model_helper.Literal:
        return either([compare(value, "ne", i).Not() for i in indices])

    homes: dict[Any, set[int]] = defaultdict(set)
    for home in builder.snapshot.rows("group_home_rooms"):
        homes[home["group_id"]].add(builder.room_index[home["room_id"]])
    own = {
        day: [
            e for e in events if e.assignment["teaching_plan_id"] == builder.plan["id"]
        ]
        for day, events in builder.events.items()
    }
    lesson_patterns: dict[tuple[int, str], tuple[date, Event, int]] = {}
    for day, events in own.items():
        for event in events:
            key = (day.isoweekday(), event.key)
            previous = lesson_patterns.get(key)
            # opakovane tydny meni vahu, nikoli stejne podminky jedne hodiny
            lesson_patterns[key] = (
                previous[0] if previous else day,
                previous[1] if previous else event,
                previous[2] + 1 if previous else 1,
            )
    for code, weight, params in preference_rules(builder):
        if code in {
            "teacher_time",
            "teaching_time",
            "prefer_room",
            "prefer_home_room",
            "prefer_near_office",
        }:
            for day, event, multiplier in lesson_patterns.values():
                if (
                    code in {"teacher_time", "prefer_near_office"}
                    and event.teacher_id != params["teacher_id"]
                ):
                    continue
                if code in {"teaching_time", "prefer_room"} and not matches_assignment(
                    params, event.assignment
                ):
                    continue
                bad: cp_model_helper.Literal = false
                if code in {"teacher_time", "teaching_time"}:
                    bad = either(
                        [
                            builder.true
                            if day.isoweekday() not in params["preferred_days"]
                            else false,
                            compare(
                                event.start, "lt", seconds(params["earliest_start"])
                            )
                            if params["earliest_start"]
                            else false,
                            compare(event.end, "gt", seconds(params["latest_end"]))
                            if params["latest_end"]
                            else false,
                        ]
                    )
                elif code == "prefer_room":
                    index = builder.room_index.get(params["room_id"])
                    if index is not None:
                        bad = compare(event.room, "ne", index)
                elif code == "prefer_home_room" and homes[event.assignment["group_id"]]:
                    bad = room_in(event.room, homes[event.assignment["group_id"]]).Not()
                elif code == "prefer_near_office":
                    office = builder.rooms.get(params["office_room_id"])
                    if office is None:
                        continue
                    unsuitable = set()
                    for identity, room in builder.rooms.items():
                        located = all(
                            r[k] is not None
                            for r in (office, room)
                            for k in ("floor_id", "x", "y", "width", "height")
                        )
                        if located and (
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
                            unsuitable.add(builder.room_index[identity])
                    bad = room_in(event.room, unsuitable)
                cost(builder.both(event.present, bad), weight * multiplier)
        elif code == "spread_subjects":
            weekly: dict[tuple[Any, ...], dict[Any, list[Event]]] = defaultdict(
                lambda: defaultdict(list)
            )
            from datetime import timedelta

            for day, events in own.items():
                for event in events:
                    weekly[
                        (
                            event.assignment["group_id"],
                            event.assignment["subject_id"],
                            day - timedelta(days=day.weekday()),
                        )
                    ][day].append(event)
            patterns: dict[
                tuple[tuple[int, tuple[tuple[int, int], ...]], ...],
                tuple[dict[Any, list[Event]], int],
            ] = {}
            # shodne tydny sdileji vyraz a jejich pocet zustava ve vaze skore
            for by_day in weekly.values():
                pattern = tuple(
                    (
                        day.weekday(),
                        tuple(
                            sorted(
                                (e.present.index, e.assignment["consecutive_periods"])
                                for e in events
                            )
                        ),
                    )
                    for day, events in sorted(by_day.items())
                )
                previous_pattern = patterns.get(pattern)
                patterns[pattern] = (
                    by_day,
                    (previous_pattern[1] if previous_pattern else 0) + 1,
                )
            for by_day, multiplier in patterns.values():
                active_days: dict[Any, cp_model_helper.Literal] = {}
                for day, events in by_day.items():
                    literals = [e.present for e in events]
                    active_days[day] = either(literals)
                    limit = model.new_int_var(
                        params["max_periods_per_day"],
                        16,
                        f"spread_limit_{len(builder.costs)}",
                    )
                    model.add_max_equality(
                        limit,
                        [
                            params["max_periods_per_day"],
                            *[
                                e.present * e.assignment["consecutive_periods"]
                                for e in events
                            ],
                        ],
                    )
                    excess = model.new_int_var(
                        0, len(events), f"spread_excess_{len(builder.costs)}"
                    )
                    model.add_max_equality(excess, [0, sum(literals) - limit])
                    builder.costs.append(excess * weight * multiplier)
                days = sorted(active_days)
                for i, left in enumerate(days):
                    for j in range(i + 1, len(days)):
                        right = days[j]
                        distance = (right - left).days
                        if distance < params["min_day_distance"]:
                            cost(
                                builder.both(
                                    active_days[left],
                                    active_days[right],
                                    *[active_days[d].Not() for d in days[i + 1 : j]],
                                ),
                                (params["min_day_distance"] - distance)
                                * weight
                                * multiplier,
                            )
        elif code in {"avoid_late_ends", "minimize_gaps", "minimize_transfers"}:
            cohorts: dict[
                tuple[Any, ...], tuple[list[Event], int, list[Any], time | None, int]
            ] = {}
            for cohort_day, events in own.items():
                target_end = (
                    preferred_end(params, cohort_day.isoweekday())
                    if code == "avoid_late_ends"
                    else None
                )
                if code == "avoid_late_ends" and target_end is None:
                    continue
                people: dict[tuple[str, Any], list[Event]] = defaultdict(list)
                for event in events:
                    if params["scope"] in {"teacher", "both"}:
                        people[("teacher", event.teacher_id)].append(event)
                    if params["scope"] in {"student", "both"}:
                        for student in event.students:
                            people[("student", student)].append(event)
                for (kind, _identity), rows in people.items():
                    lunches = (
                        builder.lunch_intervals.get((_identity, cohort_day), [])
                        if code == "minimize_gaps"
                        else []
                    )
                    event_pattern = tuple(event.key for event in rows)
                    if event_pattern not in interval_patterns:
                        # shodnou vyuku cele skupiny netridime znovu pro kazdeho zaka
                        interval_patterns[event_pattern] = tuple(
                            sorted(builder.interval(event).index for event in rows)
                        )
                    cohort_key = (
                        0 if kind == "teacher" else 1,
                        seconds(target_end) if target_end is not None else -1,
                        late_end_priority(params, cohort_day.isoweekday())
                        if code == "avoid_late_ends"
                        else 1,
                        tuple(
                            sorted(
                                (start.index, duration) for start, duration in lunches
                            )
                        ),
                        interval_patterns[event_pattern],
                    )
                    existing = cohorts.get(cohort_key)
                    cohorts[cohort_key] = (
                        rows,
                        (existing[1] if existing else 0)
                        + (
                            params.get("student_weight", 1)
                            if code == "minimize_gaps" and kind == "student"
                            else 1
                        ),
                        lunches,
                        target_end,
                        cohort_day.isoweekday(),
                    )
            for rows, multiplier, lunches, target_end, weekday in cohorts.values():
                if code == "avoid_late_ends" and target_end is not None:
                    ends = {
                        seconds(slot["end_time"]): slot["end_time"]
                        for slot in builder.slots
                    }
                    for event in rows:
                        if isinstance(event.end, int):
                            end = event.end
                            ends[end] = time(end // 3600, end // 60 % 60, end % 60)
                    previous_end, previous_units = seconds(target_end), 0
                    # soucet kroku presne vyjadruje cenu posledni hodiny
                    for end, end_time in sorted(ends.items()):
                        if end <= seconds(target_end):
                            continue
                        units = late_end_units(params, weekday, end_time)
                        if units > previous_units:
                            cost(
                                either(
                                    [
                                        builder.both(
                                            e.present,
                                            compare(e.end, "gt", previous_end),
                                        )
                                        for e in rows
                                    ]
                                ),
                                (units - previous_units) * weight * multiplier,
                            )
                        previous_end, previous_units = end, units
                elif code == "minimize_gaps":
                    gaps = []
                    sequence = resource_slots(builder, rows)
                    for index, slot in enumerate(builder.slots):
                        start, end = (
                            seconds(slot["start_time"]),
                            seconds(slot["end_time"]),
                        )
                        before = either(
                            sequence.occupied[: index + 1]
                            if sequence is not None
                            else [
                                builder.both(
                                    e.present, compare(e.start, "gt", start).Not()
                                )
                                for e in rows
                            ]
                        )
                        after = either(
                            sequence.occupied[index:]
                            if sequence is not None
                            else [
                                builder.both(e.present, compare(e.end, "lt", end).Not())
                                for e in rows
                            ]
                        )
                        occupied = (
                            sequence.occupied[index]
                            if sequence is not None
                            else either(
                                [
                                    builder.both(
                                        e.present,
                                        compare(e.start, "lt", end),
                                        compare(e.end, "gt", start),
                                    )
                                    for e in rows
                                ]
                            )
                        )
                        lunch_overlap = either(
                            [
                                builder.both(
                                    compare(lunch_start, "lt", end),
                                    compare(lunch_start, "gt", start - duration),
                                )
                                for lunch_start, duration in lunches
                            ]
                        )
                        gaps.append(
                            builder.both(
                                before, after, occupied.Not(), lunch_overlap.Not()
                            )
                        )
                    excess = model.new_int_var(
                        0, len(gaps), f"gap_excess_{len(builder.costs)}"
                    )
                    model.add_max_equality(excess, [0, sum(gaps) - params["max_gaps"]])
                    builder.costs.append(excess * weight * multiplier)
                else:
                    sequence = resource_slots(builder, rows)
                    if sequence is not None:
                        compile_slot_transfers(builder, sequence, weight * multiplier)
                        continue
                    route_active = either([e.present for e in rows])
                    arcs: list[tuple[int, int, cp_model_helper.Literal]] = [
                        (0, 0, route_active.Not())
                    ]
                    for i, event in enumerate(rows, 1):
                        arcs.append((i, i, event.present.Not()))
                        arcs.append(
                            (
                                0,
                                i,
                                model.new_bool_var(
                                    f"route_start_{len(builder.costs)}_{i}"
                                ),
                            )
                        )
                        arcs.append(
                            (
                                i,
                                0,
                                model.new_bool_var(
                                    f"route_end_{len(builder.costs)}_{i}"
                                ),
                            )
                        )
                        for j, following in enumerate(rows, 1):
                            if i == j:
                                continue
                            edge = model.new_bool_var(
                                f"route_{len(builder.costs)}_{i}_{j}"
                            )
                            model.add(following.start >= event.end).only_enforce_if(
                                edge
                            )
                            arcs.append((i, j, edge))
                            change = builder.both(
                                edge,
                                compare(event.room, "ne", 0),
                                compare(following.room, "ne", 0),
                                compare(event.room, "ne", following.room),
                            )
                            cost(change, weight * multiplier)
                    model.add_circuit(arcs)
    builder.costs.extend(terms[index] * weight for index, weight in weights.items())
