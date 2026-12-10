from collections import defaultdict
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from typing import TYPE_CHECKING, Any
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from bod_school.repository import RosterSnapshot
from ortools.sat.python import cp_model, cp_model_helper

from ..lunch import LunchParameters, lunch_rosters
from ..repository import PlanningSnapshot, resolved_lessons

if TYPE_CHECKING:
    from .resource_slots import ResourceSlots


def seconds(value: time) -> int:
    return value.hour * 3600 + value.minute * 60 + value.second


@dataclass
class Period:
    assignment: dict[str, Any]
    week_id: UUID
    day: cp_model.IntVar
    slot: cp_model.IntVar
    position: cp_model.IntVar
    room: cp_model.IntVar
    start: cp_model.IntVar
    end: cp_model.IntVar
    duration: cp_model.IntVar
    weekdays: dict[int, cp_model.IntVar]


@dataclass
class Event:
    key: str
    assignment: dict[str, Any]
    start: cp_model.IntVar | int
    end: cp_model.IntVar | int
    duration: cp_model.IntVar | int
    room: cp_model.IntVar | int
    present: cp_model_helper.Literal
    students: frozenset[UUID]
    teacher_id: UUID
    period: Period | None = None


class TimetableModel:
    def __init__(
        self,
        snapshot: PlanningSnapshot,
        version: dict[str, Any],
        tasks: list[tuple[list[dict[str, Any]], UUID, int, int]],
        scopes: set[tuple[UUID, UUID]],
        fixed: list[dict[str, Any]],
        slots: list[dict[str, Any]],
        room_options: dict[UUID, list[dict[str, Any]]],
        checkpoint: Callable[[], None],
        *,
        optimize: bool = True,
    ) -> None:
        self.model = cp_model.CpModel()
        self.snapshot, self.version, self.scopes = snapshot, version, scopes
        self.slots, self.fixed, self.checkpoint = slots, fixed, checkpoint
        self.periods: list[Period] = []
        self.room_domains: dict[int, list[int]] = {}
        self.stable_students: dict[tuple[UUID, UUID], frozenset[UUID]] = {}
        self.decisions: list[cp_model.IntVar] = []
        self.costs: list[Any] = []
        self.coverage_costs: list[Any] = []
        self.resource_sequences: dict[tuple[str, ...], ResourceSlots | None] = {}
        self.rooms = {r["id"]: r for r in snapshot.rows("rooms")}
        self.room_ids: list[UUID | None] = [None, *sorted(self.rooms, key=str)]
        self.room_index = {identity: i for i, identity in enumerate(self.room_ids)}
        self.plan = snapshot.one("teaching_plans", id=version["teaching_plan_id"])
        self.year = snapshot.one("school_years", id=self.plan["school_year_id"])
        self.start = version["valid_from"] or self.year["starts_on"]
        self.end = version["valid_to"] or self.year["ends_on"]
        self.zone = ZoneInfo(self.plan["timezone"])
        self.roster = RosterSnapshot(snapshot)
        self.true = self.model.new_constant(1)
        self.events: dict[date, list[Event]] = defaultdict(list)
        self.intervals: dict[str, cp_model.IntervalVar] = {}
        self.lunch_intervals: dict[
            tuple[UUID, date], list[tuple[cp_model.IntVar, int]]
        ] = defaultdict(list)
        self.equalities: dict[tuple[int, int], cp_model.IntVar] = {}
        self.conjunctions: dict[tuple[int, ...], cp_model.IntVar] = {}
        self.dates: dict[tuple[UUID, int], list[date]] = defaultdict(list)
        calendar = {
            r["week_starts_on"]: r["cycle_week_id"]
            for r in snapshot.rows(
                "teaching_plan_calendar_weeks", teaching_plan_id=self.plan["id"]
            )
        }
        overrides = {
            r["calendar_date"]: r["is_teaching_day"]
            for r in snapshot.rows(
                "teaching_plan_calendar_days", teaching_plan_id=self.plan["id"]
            )
        }
        day = self.start
        while day < self.end:
            if overrides.get(day, day.weekday() < 5):
                week = calendar.get(day - timedelta(days=day.weekday()))
                if week is not None:
                    self.dates[(week, day.isoweekday())].append(day)
            day += timedelta(days=1)
        default_spread = optimize and not snapshot.rows(
            "timetable_preferences",
            timetable_version_id=version["id"],
            code="spread_subjects",
        )
        for own, week_id, length, required in tasks:
            self.checkpoint()
            days = [d for d in range(1, 8) if self.dates[(week_id, d)]]
            if not days or length > len(slots):
                self.model.add(False)
                continue
            previous = None
            cohorts = {
                assignment["id"]: [
                    self.roster.students(assignment["group_id"], day)
                    for weekday in days
                    for day in self.dates[(week_id, weekday)]
                ]
                for assignment in own
            }
            minimum_sizes = {
                identity: min(map(len, rows), default=0)
                for identity, rows in cohorts.items()
            }
            # minimum zachovava i mensi ucebny vyuzitelne po zmene clenstvi
            for identity, rows in cohorts.items():
                self.stable_students[(identity, week_id)] = (
                    frozenset(set.intersection(*rows)) if rows else frozenset()
                )
            for number in range(required // length):
                label = f"block_{week_id}_{own[0]['id']}_{number}"
                day_var = self.model.new_int_var_from_domain(
                    cp_model.Domain.from_values(days), label + "_day"
                )
                offset = self.model.new_int_var(0, len(slots) - length, label + "_slot")
                coordinate = self.model.new_int_var(
                    0, 7 * len(slots), label + "_coordinate"
                )
                self.model.add(coordinate == (day_var - 1) * len(slots) + offset)
                if previous is not None:
                    self.model.add(previous < coordinate)
                previous = coordinate
                if default_spread:
                    target = (
                        3
                        if required == length
                        else 1 + round(number * 4 / (required // length - 1))
                    )
                    distance = self.model.new_int_var(0, 6, label + "_day_distance")
                    self.model.add_abs_equality(distance, day_var - target)
                    self.costs.append(distance)
                self.decisions.extend([day_var, offset])
                weekdays = {d: self.equal(day_var, d) for d in days}
                positions = [
                    self.model.new_int_var(
                        0, 7 * len(slots) - 1, label + f"_position_{relative}"
                    )
                    for relative in range(length)
                ]
                for relative, position in enumerate(positions):
                    self.model.add(position == coordinate + relative)
                for assignment in own:
                    rooms: dict[int, cp_model.IntVar] = {}
                    for relative in range(length):
                        segment = relative // assignment["consecutive_periods"]
                        if segment not in rooms:
                            values = [
                                self.room_index[r["id"]]
                                for r in room_options[assignment["id"]]
                                if r["id"] is None
                                or self.rooms[r["id"]]["capacity"]
                                >= minimum_sizes[assignment["id"]]
                            ]
                            if not values:
                                self.model.add(False)
                                values = [0]
                            room_var = self.model.new_int_var_from_domain(
                                cp_model.Domain.from_values(values),
                                f"{label}_{assignment['id']}_{segment}_room",
                            )
                            rooms[segment] = room_var
                            self.room_domains[room_var.index] = values
                            self.decisions.append(room_var)
                            if 0 in values:
                                missing_room = self.equal(room_var, 0) * 100000
                                self.costs.append(missing_room)
                                self.coverage_costs.append(missing_room)
                        slot = self.model.new_int_var(
                            0, len(slots) - 1, label + f"_{relative}_period"
                        )
                        self.model.add(slot == offset + relative)
                        starts = [seconds(s["start_time"]) for s in slots]
                        ends = [seconds(s["end_time"]) for s in slots]
                        start_var = self.model.new_int_var(
                            min(starts), max(starts), label + f"_{relative}_start"
                        )
                        end_var = self.model.new_int_var(
                            min(ends), max(ends), label + f"_{relative}_end"
                        )
                        duration = self.model.new_int_var(
                            min(e - s for s, e in zip(starts, ends, strict=True)),
                            max(e - s for s, e in zip(starts, ends, strict=True)),
                            label + f"_{relative}_duration",
                        )
                        self.model.add_element(slot, starts, start_var)
                        self.model.add_element(slot, ends, end_var)
                        self.model.add(end_var == start_var + duration)
                        preferred = assignment["preferred_start_position"]
                        if (
                            optimize
                            and relative % assignment["consecutive_periods"] == 0
                            and preferred is not None
                        ):
                            early_costs = [
                                max(0, preferred - s["position"]) for s in slots
                            ]
                            early = self.model.new_int_var(
                                0, max(early_costs), label + "_early"
                            )
                            self.model.add_element(slot, early_costs, early)
                            self.costs.append(early)
                        self.periods.append(
                            Period(
                                assignment,
                                week_id,
                                day_var,
                                slot,
                                positions[relative],
                                rooms[segment],
                                start_var,
                                end_var,
                                duration,
                                weekdays,
                            )
                        )
        self.matches: dict[tuple[int, UUID], cp_model_helper.Literal] = {}
        for entry in fixed:
            if (entry["teaching_assignment_id"], entry["cycle_week_id"]) not in scopes:
                continue
            matching = []
            index = next(
                i for i, s in enumerate(slots) if s["id"] == entry["time_slot_id"]
            )
            for i, period in enumerate(self.periods):
                if (
                    period.assignment["id"] != entry["teaching_assignment_id"]
                    or period.week_id != entry["cycle_week_id"]
                ):
                    continue
                match = self.both(
                    self.equal(period.day, entry["day_of_week"]),
                    self.equal(period.slot, index),
                )
                self.matches[(i, entry["id"])] = match
                self.model.add(
                    period.room == self.room_index[entry["room_id"]]
                ).only_enforce_if(match)
                matching.append(match)
            self.model.add(sum(matching) == 1)
        self.compile_events()
        self.compile_resources()
        self.compile_lunch()
        if optimize:
            self.compile_preferences()
        if self.costs:
            self.model.minimize(sum(self.costs))

    def equal(self, variable: cp_model.IntVar, value: int) -> cp_model.IntVar:
        key = (variable.index, value)
        if key not in self.equalities:
            literal = self.model.new_bool_var(f"equal_{key[0]}_{value}")
            self.model.add(variable == value).only_enforce_if(literal)
            self.model.add(variable != value).only_enforce_if(literal.Not())
            self.equalities[key] = literal
        return self.equalities[key]

    def both(self, *literals: cp_model_helper.Literal) -> cp_model_helper.Literal:
        key = tuple(sorted({literal.index for literal in literals}))
        if not key:
            return self.true
        if len(key) == 1:
            return literals[0]
        if key not in self.conjunctions:
            result = self.model.new_bool_var("and_" + "_".join(map(str, key)))
            self.model.add_bool_and(literals).only_enforce_if(result)
            self.model.add_bool_or(
                [literal.Not() for literal in literals]
            ).only_enforce_if(result.Not())
            self.conjunctions[key] = result
        return self.conjunctions[key]

    def interval(self, event: Event) -> cp_model.IntervalVar:
        if event.key not in self.intervals:
            self.intervals[event.key] = self.model.new_optional_interval_var(
                event.start, event.duration, event.end, event.present, event.key
            )
        return self.intervals[event.key]

    def compile_events(self) -> None:
        selected_fixed = [
            e
            for e in self.fixed
            if (e["teaching_assignment_id"], e["cycle_week_id"]) in self.scopes
        ]
        fixed_snapshot = self.snapshot.with_entries(selected_fixed)
        fixed_lessons = resolved_lessons(
            fixed_snapshot, [self.version], include_cancelled=True
        )
        changes: dict[tuple[UUID, date], dict[str, Any]] = {
            (r["timetable_entry_id"], r["scheduled_date"]): r
            for r in fixed_lessons
            if r["change_type"] is not None
        }
        for i, period in enumerate(self.periods):
            self.checkpoint()
            own_changes = [
                (entry, self.matches[(i, entry["id"])])
                for entry in selected_fixed
                if (i, entry["id"]) in self.matches
            ]
            for weekday, present in period.weekdays.items():
                for day in self.dates[(period.week_id, weekday)]:
                    replaced = [
                        (entry, match, changes[(entry["id"], day)])
                        for entry, match in own_changes
                        if (entry["id"], day) in changes
                    ]
                    base_present = self.both(
                        present, *[match.Not() for _, match, _ in replaced]
                    )
                    key = f"period_{i}_{weekday}_{base_present.index}"
                    self.events[day].append(
                        Event(
                            key,
                            period.assignment,
                            period.start,
                            period.end,
                            period.duration,
                            period.room,
                            base_present,
                            frozenset(
                                self.roster.students(period.assignment["group_id"], day)
                            ),
                            period.assignment["teacher_id"],
                            period,
                        )
                    )
                    for entry, match, row in replaced:
                        if row["change_type"] == "cancelled":
                            continue
                        actual_day = row["starts_at"].astimezone(self.zone).date()
                        start, end = (
                            seconds(row["starts_at"].astimezone(self.zone).time()),
                            seconds(row["ends_at"].astimezone(self.zone).time()),
                        )
                        self.events[actual_day].append(
                            Event(
                                f"change_{i}_{entry['id']}_{day}",
                                period.assignment,
                                start,
                                end,
                                end - start,
                                self.room_index[row["room_id"]],
                                match,
                                frozenset(row["students"]),
                                row["teacher_id"],
                            )
                        )
        own_nonselected = [
            e
            for e in self.fixed
            if (e["teaching_assignment_id"], e["cycle_week_id"]) not in self.scopes
        ]
        fixed_source = self.snapshot.with_entries(
            [
                e
                for e in self.snapshot.rows("timetable_entries")
                if e["timetable_version_id"] != self.version["id"]
            ]
            + own_nonselected
        )
        plans = {p["id"]: p for p in self.snapshot.rows("teaching_plans")}
        versions = [
            v
            for v in self.snapshot.rows("timetable_versions")
            if v["status"] != "draft"
            and plans[v["teaching_plan_id"]]["school_year_id"]
            != self.plan["school_year_id"]
        ] + [self.version]
        assignments = {a["id"]: a for a in self.snapshot.rows("teaching_assignments")}
        entries = {e["id"]: e for e in fixed_source.rows("timetable_entries")}
        for row in resolved_lessons(
            fixed_source, versions, date_from=self.start, date_to=self.end
        ):
            start, end = (
                seconds(row["starts_at"].astimezone(self.zone).time()),
                seconds(row["ends_at"].astimezone(self.zone).time()),
            )
            day = row["starts_at"].astimezone(self.zone).date()
            assignment = assignments[
                entries[row["timetable_entry_id"]]["teaching_assignment_id"]
            ]
            self.events[day].append(
                Event(
                    f"fixed_{row['timetable_entry_id']}_{start}_{end}_{row['teacher_id']}_{row['room_id']}",
                    assignment,
                    start,
                    end,
                    end - start,
                    self.room_index[row["room_id"]],
                    self.true,
                    frozenset(row["students"]),
                    row["teacher_id"],
                )
            )
        from bod_core.operations.configuration import school_zone

        school_timezone = school_zone(self.snapshot)
        for extra in self.snapshot.rows("timetable_extra_lessons", status="published"):
            if extra["school_year_id"] != self.plan["school_year_id"]:
                continue
            local_start = extra["starts_at"].astimezone(self.zone)
            local_end = extra["ends_at"].astimezone(self.zone)
            roster_day = extra["starts_at"].astimezone(school_timezone).date()
            students = frozenset(self.roster.students(extra["group_id"], roster_day))
            assignment = {
                "id": extra["id"],
                "group_id": extra["group_id"],
                "subject_id": extra["subject_id"],
                "teacher_id": extra["teacher_id"],
                "teaching_plan_id": None,
                "consecutive_periods": 1,
            }
            day = local_start.date()
            while day <= local_end.date():
                if self.start <= day < self.end:
                    start = (
                        seconds(local_start.time()) if day == local_start.date() else 0
                    )
                    end = (
                        seconds(local_end.time()) if day == local_end.date() else 86400
                    )
                    if start < end:
                        self.events[day].append(
                            Event(
                                f"extra_{extra['id']}_{day}",
                                assignment,
                                start,
                                end,
                                end - start,
                                self.room_index[extra["room_id"]],
                                self.true,
                                students,
                                extra["teacher_id"],
                            )
                        )
                day += timedelta(days=1)

    def compile_resources(self) -> None:
        # pravidelnou vyuku kompilujeme jednou za cyklus, vyjimky zustavaji po datech
        weekly_rooms = (
            not self.snapshot.rows("lesson_changes")
            and not self.snapshot.rows("room_unavailability")
            and not self.snapshot.rows("resource_reservations")
            and all(
                a["end_time"] <= b["start_time"]
                for a, b in zip(self.slots, self.slots[1:], strict=False)
            )
            and all(
                event.period is not None
                for events in self.events.values()
                for event in events
            )
        )
        if weekly_rooms:
            self.compile_weekly_resources()
        unique: set[tuple[int, ...]] = set()
        unique_rooms: set[tuple[tuple[int, int], ...]] = set()
        capacity_checks: set[tuple[int, int, int]] = set()
        for day, events in self.events.items():
            self.checkpoint()
            obstacles: set[int] = set()
            resources: dict[tuple[str, UUID], list[cp_model.IntervalVar]] = defaultdict(
                list
            )
            room_x, room_y = [], []
            for event in events:
                interval = self.interval(event)
                if isinstance(event.start, int) and isinstance(event.end, int):
                    obstacles.add(interval.index)
                resources[("teacher", event.teacher_id)].append(interval)
                resources[("group", event.assignment["group_id"])].append(interval)
                for student in event.students:
                    resources[("student", student)].append(interval)
                if isinstance(event.room, int):
                    if event.room == 0:
                        continue
                    present = event.present
                else:
                    present = event.present
                    capacity_key = (
                        event.room.index,
                        present.index,
                        len(event.students),
                    )
                    domain = self.room_domains[event.room.index]
                    if capacity_key not in capacity_checks and any(
                        self.room_ids[index] is not None
                        and self.rooms[self.room_ids[index]]["capacity"]
                        < len(event.students)
                        for index in domain
                    ):
                        allowed = [
                            [index]
                            for identity, index in self.room_index.items()
                            if identity is None
                            or self.rooms[identity]["capacity"] >= len(event.students)
                        ]
                        self.model.add_allowed_assignments(
                            [event.room], allowed
                        ).only_enforce_if(event.present)
                        capacity_checks.add(capacity_key)
                    if weekly_rooms:
                        continue
                    present = self.both(event.present, self.equal(event.room, 0).Not())
                room_event = Event(
                    event.key + "_room",
                    event.assignment,
                    event.start,
                    event.end,
                    event.duration,
                    event.room,
                    present,
                    event.students,
                    event.teacher_id,
                )
                room_interval = self.interval(room_event)
                room_x.append(room_interval)
                if isinstance(event.start, int) and isinstance(event.end, int):
                    obstacles.add(room_interval.index)
                room_key = event.key + "_room_axis"
                if room_key not in self.intervals:
                    self.intervals[room_key] = (
                        self.model.new_optional_fixed_size_interval_var(
                            event.room, 1, present, room_key
                        )
                    )
                room_y.append(self.intervals[room_key])
            obstacles.update(self.add_absences(day, resources, room_x, room_y))
            for resource, intervals in resources.items():
                key = tuple(sorted({interval.index for interval in intervals}))
                if len(key) > 1 and key not in unique:
                    moving = list(
                        {
                            i.index: i for i in intervals if i.index not in obstacles
                        }.values()
                    )
                    if len(moving) > 1 and not (
                        weekly_rooms and resource[0] in {"teacher", "group"}
                    ):
                        self.model.add_no_overlap(moving)
                    if moving:
                        for obstacle in {
                            i.index: i for i in intervals if i.index in obstacles
                        }.values():
                            self.model.add_no_overlap([*moving, obstacle])
                    unique.add(key)
            key_rooms = tuple(
                sorted(
                    {(x.index, y.index) for x, y in zip(room_x, room_y, strict=True)}
                )
            )
            if len(key_rooms) > 1 and key_rooms not in unique_rooms:
                moving_boxes = [
                    (x, y)
                    for x, y in zip(room_x, room_y, strict=True)
                    if x.index not in obstacles
                ]
                if len(moving_boxes) > 1:
                    self.model.add_no_overlap_2d(
                        [x for x, _ in moving_boxes], [y for _, y in moving_boxes]
                    )
                if moving_boxes:
                    for x, y in zip(room_x, room_y, strict=True):
                        if x.index in obstacles:
                            self.model.add_no_overlap_2d(
                                [a for a, _ in moving_boxes] + [x],
                                [b for _, b in moving_boxes] + [y],
                            )
                unique_rooms.add(key_rooms)

    def compile_weekly_resources(self) -> None:
        weeks: dict[UUID, list[tuple[cp_model.IntervalVar, cp_model.IntervalVar]]] = (
            defaultdict(list)
        )
        resources: dict[tuple[UUID, str, UUID], list[cp_model.IntVar]] = defaultdict(
            list
        )
        for index, period in enumerate(self.periods):
            self.checkpoint()
            resources[
                (period.week_id, "teacher", period.assignment["teacher_id"])
            ].append(period.position)
            resources[(period.week_id, "group", period.assignment["group_id"])].append(
                period.position
            )
            for student in self.stable_students[
                (period.assignment["id"], period.week_id)
            ]:
                # tydenni omezeni plati jen pro zaka pritomneho ve vsech moznych datech
                resources[(period.week_id, "student", student)].append(period.position)
            present = self.equal(period.room, 0).Not()
            interval = self.model.new_optional_fixed_size_interval_var(
                period.position,
                1,
                present,
                f"weekly_time_{index}",
            )
            room = self.model.new_optional_fixed_size_interval_var(
                period.room, 1, present, f"weekly_room_{index}"
            )
            weeks[period.week_id].append((interval, room))
        for intervals in weeks.values():
            self.model.add_no_overlap_2d(
                [x for x, _ in intervals], [y for _, y in intervals]
            )
        unique: set[tuple[int, ...]] = set()
        for positions_for_resource in resources.values():
            key = tuple(sorted(position.index for position in positions_for_resource))
            if len(key) > 1 and key not in unique:
                self.model.add_all_different(positions_for_resource)
                unique.add(key)

    def add_absences(
        self, day: date, resources: dict[Any, Any], xs: list[Any], ys: list[Any]
    ) -> set[int]:
        obstacles: set[int] = set()
        for table, field in (
            ("teacher_unavailability", "teacher_id"),
            ("room_unavailability", "room_id"),
        ):
            by_identity: dict[UUID, list[tuple[int, int]]] = defaultdict(list)
            rows = self.snapshot.rows(table)
            if table == "room_unavailability":
                rooms = {
                    r["id"]: r["room_id"]
                    for r in self.snapshot.rows("reservable_resources")
                    if r["room_id"] is not None
                }
                rows += [
                    r | {"room_id": rooms[r["resource_id"]]}
                    for r in self.snapshot.rows("resource_reservations")
                    if r["status"] == "active" and r["resource_id"] in rooms
                ]
            lower = datetime.combine(day, time.min, self.zone)
            upper = lower + timedelta(days=1)
            for row in rows:
                start, end = (
                    max(lower, row["starts_at"].astimezone(self.zone)),
                    min(upper, row["ends_at"].astimezone(self.zone)),
                )
                if start < end:
                    by_identity[row[field]].append(
                        (
                            int((start - lower).total_seconds()),
                            int((end - lower).total_seconds()),
                        )
                    )
            for identity, spans in by_identity.items():
                merged: list[tuple[int, int]] = []
                for start, end in sorted(spans):
                    if merged and start <= merged[-1][1]:
                        merged[-1] = merged[-1][0], max(end, merged[-1][1])
                    else:
                        merged.append((start, end))
                for start, end in merged:
                    key = f"absence_{table}_{identity}_{start}_{end}"
                    if key not in self.intervals:
                        self.intervals[key] = self.model.new_fixed_size_interval_var(
                            start, end - start, key
                        )
                    interval = self.intervals[key]
                    obstacles.add(interval.index)
                    if table == "teacher_unavailability":
                        resources[("teacher", identity)].append(interval)
                    elif identity in self.room_index:
                        xs.append(interval)
                        ykey = key + "_axis"
                        if ykey not in self.intervals:
                            self.intervals[ykey] = (
                                self.model.new_fixed_size_interval_var(
                                    self.room_index[identity], 1, ykey
                                )
                            )
                        ys.append(self.intervals[ykey])
        return obstacles

    def compile_lunch(self) -> None:
        groups = [
            g
            for g in self.snapshot.rows(
                "teaching_groups", school_year_id=self.plan["school_year_id"]
            )
            if g["source_class_id"] is not None
        ]
        rules = [
            (r, LunchParameters.model_validate(r["parameters"] or {}))
            for r in self.snapshot.rows(
                "timetable_preferences",
                timetable_version_id=self.version["id"],
                code="lunch_break",
            )
        ]
        if not rules:
            return
        unique: dict[tuple[Any, ...], cp_model.IntVar] = {}
        enrollments = self.snapshot.rows("class_enrollments")
        group_ids = {group["id"] for group in groups}
        for day, events in self.events.items():
            self.checkpoint()
            students_by_group, groups_by_student = lunch_rosters(
                groups, enrollments, day
            )
            events_by_group: dict[UUID, list[Event]] = defaultdict(list)
            for event in events:
                identity = event.assignment["group_id"]
                targets = {identity} if identity in group_ids else set()
                for student in event.students:
                    targets.update(groups_by_student.get(student, ()))
                for group_id in targets:
                    events_by_group[group_id].append(event)
            for group in groups:
                specific = [(r, p) for r, p in rules if p.group_id == group["id"]]
                selected = specific or [
                    (r, p)
                    for r, p in rules
                    if p.group_id is None and p.teacher_id is None
                ]
                students = students_by_group.get(group["id"], set())
                relevant = events_by_group.get(group["id"], [])
                for rule, params in selected:
                    if rule["weight"] <= 0 or not relevant:
                        continue
                    key = (
                        rule["id"],
                        tuple(sorted({self.interval(e).index for e in relevant})),
                    )
                    if key in unique:
                        for student in students:
                            self.lunch_intervals[(student, day)].append(
                                (unique[key], params.duration_minutes * 60)
                            )
                        continue
                    lower = seconds(params.window_start)
                    upper = seconds(params.window_end) - params.duration_minutes * 60
                    boundaries = {lower} | {
                        seconds(slot["end_time"]) for slot in self.slots
                    }
                    # platny obed lze posunout k zacatku okna nebo konci hodiny
                    boundaries.update(
                        event.end for event in relevant if isinstance(event.end, int)
                    )
                    start = self.model.new_int_var_from_domain(
                        cp_model.Domain.from_values(
                            sorted(
                                value for value in boundaries if lower <= value <= upper
                            )
                        ),
                        f"lunch_{len(unique)}",
                    )
                    interval = self.model.new_fixed_size_interval_var(
                        start,
                        params.duration_minutes * 60,
                        f"lunch_{len(unique)}_interval",
                    )
                    unique[key] = start
                    for student in students:
                        self.lunch_intervals[(student, day)].append(
                            (start, params.duration_minutes * 60)
                        )
                    for event in relevant:
                        self.model.add_no_overlap([interval, self.interval(event)])
            for rule, params in rules:
                if params.teacher_id is None or rule["weight"] <= 0:
                    continue
                relevant = [
                    event for event in events if event.teacher_id == params.teacher_id
                ]
                if not relevant:
                    continue
                key = (
                    rule["id"],
                    tuple(sorted({self.interval(event).index for event in relevant})),
                )
                if key in unique:
                    continue
                lower = seconds(params.window_start)
                upper = seconds(params.window_end) - params.duration_minutes * 60
                boundaries = {lower} | {
                    seconds(slot["end_time"]) for slot in self.slots
                }
                boundaries.update(
                    event.end for event in relevant if isinstance(event.end, int)
                )
                start = self.model.new_int_var_from_domain(
                    cp_model.Domain.from_values(
                        sorted(value for value in boundaries if lower <= value <= upper)
                    ),
                    f"teacher_lunch_{len(unique)}",
                )
                interval = self.model.new_fixed_size_interval_var(
                    start,
                    params.duration_minutes * 60,
                    f"teacher_lunch_{len(unique)}_interval",
                )
                unique[key] = start
                for event in relevant:
                    self.model.add_no_overlap([interval, self.interval(event)])

    def compile_preferences(self) -> None:
        from .objective import compile_preferences

        compile_preferences(self)

    def hint(self, entries: list[dict[str, Any]]) -> None:
        positions = {slot["id"]: i for i, slot in enumerate(self.slots)}
        by_scope: dict[tuple[UUID, UUID], list[dict[str, Any]]] = defaultdict(list)
        for entry in entries:
            if entry["time_slot_id"] in positions:
                by_scope[
                    (entry["teaching_assignment_id"], entry["cycle_week_id"])
                ].append(entry)
        periods: dict[tuple[UUID, UUID], list[Period]] = defaultdict(list)
        for period in self.periods:
            periods[(period.assignment["id"], period.week_id)].append(period)
        hints: dict[int, tuple[cp_model.IntVar, set[int]]] = {}
        for scope, rows in by_scope.items():
            ordered = sorted(
                rows,
                key=lambda row: (row["day_of_week"], positions[row["time_slot_id"]]),
            )
            for period, entry in zip(periods.get(scope, []), ordered, strict=False):
                for variable, value in (
                    (period.day, entry["day_of_week"]),
                    (period.slot, positions[entry["time_slot_id"]]),
                    (period.room, self.room_index.get(entry["room_id"], 0)),
                ):
                    if variable.index not in hints:
                        hints[variable.index] = (variable, set())
                    hints[variable.index][1].add(value)
        for variable, values in hints.values():
            if len(values) == 1:
                self.model.add_hint(variable, next(iter(values)))
        # vychozi ucebny jsou pouze napoveda, nikoli dalsi pevne omezeni
        homes: dict[UUID, set[int]] = defaultdict(set)
        for home in self.snapshot.rows("group_home_rooms"):
            index = self.room_index.get(home["room_id"])
            if index is not None:
                homes[home["group_id"]].add(index)
        usage: dict[int, int] = defaultdict(int)
        for variable, values in hints.values():
            if variable.index in self.room_domains and len(values) == 1:
                usage[next(iter(values))] += 1
        for period in self.periods:
            if period.room.index in hints:
                continue
            candidates = [i for i in self.room_domains[period.room.index] if i != 0]
            if not candidates:
                continue
            home_options = homes[period.assignment["group_id"]].intersection(candidates)
            room = min(home_options or candidates, key=lambda i: (usage[i], i))
            self.model.add_hint(period.room, room)
            hints[period.room.index] = (period.room, {room})
            usage[room] += period.assignment["consecutive_periods"]

    def entries(self, solution: Any) -> list[dict[str, Any]]:
        result = [
            e
            for e in self.fixed
            if (e["teaching_assignment_id"], e["cycle_week_id"]) not in self.scopes
        ]
        retained = {
            (
                e["teaching_assignment_id"],
                e["cycle_week_id"],
                e["day_of_week"],
                e["time_slot_id"],
            ): e
            for e in self.fixed
        }
        for period in self.periods:
            day, slot, room = (
                solution.value(period.day),
                self.slots[solution.value(period.slot)]["id"],
                self.room_ids[solution.value(period.room)],
            )
            old = retained.get((period.assignment["id"], period.week_id, day, slot))
            result.append(
                old
                if old is not None
                else dict(
                    id=uuid4(),
                    timetable_version_id=self.version["id"],
                    teaching_assignment_id=period.assignment["id"],
                    cycle_week_id=period.week_id,
                    day_of_week=day,
                    time_slot_id=slot,
                    room_id=room,
                    is_locked=False,
                )
            )
        return result

    def exclude(self, solution: Any) -> None:
        self.model.add_forbidden_assignments(
            self.decisions, [[solution.value(variable) for variable in self.decisions]]
        )
