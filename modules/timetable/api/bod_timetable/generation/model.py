from collections import defaultdict
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, time, timedelta
from typing import TYPE_CHECKING, Any
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from bod_school.repository import RosterSnapshot
from ortools.sat.python import cp_model, cp_model_helper

from ..lunch import LunchParameters, lunch_rosters
from ..repository import PlanningSnapshot, resolved_lessons
from .availability import resource_absences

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
        self.room_ids: list[UUID | None] = [
            None,
            *sorted(
                self.rooms,
                key=lambda identity: (
                    self.rooms[identity]["room_type_code"] or "",
                    str(identity),
                ),
            ),
        ]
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
        self.time_boundaries: dict[tuple[int, int], cp_model_helper.Literal] = {}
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
                        if 0 in self.room_domains[rooms[segment].index]:
                            # jednotkou pokryti je hodina, vcetne kazde casti bloku
                            self.coverage_costs.append(self.equal(rooms[segment], 0))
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
        self.absences = resource_absences(
            snapshot,
            self.start,
            self.end,
            self.zone,
            {event.teacher_id for events in self.events.values() for event in events},
            {
                identity
                for indices in self.room_domains.values()
                for index in indices
                if (identity := self.room_ids[index]) is not None
            }
            | {
                identity
                for events in self.events.values()
                for event in events
                if isinstance(event.room, int)
                and (identity := self.room_ids[event.room]) is not None
            },
        )
        self.compile_resources()
        self.compile_lunch()
        if optimize:
            self.enable_preferences()
        elif self.coverage_costs:
            self.model.minimize(sum(self.coverage_costs))

    def enable_preferences(self) -> None:
        # stejne promenne i omezeni zustavaji v platnosti po sestaveni prvniho navrhu
        self.model.proto.clear_objective()
        self.compile_preferred_starts()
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
                # stejna hodina se stejnym slozenim ma v modelu jediny interval
                recurring: dict[tuple[int, frozenset[UUID]], Event] = {}
                for day in self.dates[(period.week_id, weekday)]:
                    replaced = [
                        (entry, match, changes[(entry["id"], day)])
                        for entry, match in own_changes
                        if (entry["id"], day) in changes
                    ]
                    base_present = self.both(
                        present, *[match.Not() for _, match, _ in replaced]
                    )
                    students = frozenset(
                        self.roster.students(period.assignment["group_id"], day)
                    )
                    occurrence = base_present.index, students
                    if occurrence not in recurring:
                        recurring[occurrence] = Event(
                            f"period_{i}_{weekday}_{base_present.index}",
                            period.assignment,
                            period.start,
                            period.end,
                            period.duration,
                            period.room,
                            base_present,
                            students,
                            period.assignment["teacher_id"],
                            period,
                        )
                    self.events[day].append(recurring[occurrence])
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
        self.regular_calendar = all(
            a["end_time"] <= b["start_time"]
            for a, b in zip(self.slots, self.slots[1:], strict=False)
        ) and all(
            event.period is not None
            and event.present.index == event.period.weekdays[day.isoweekday()].index
            for day, events in self.events.items()
            for event in events
        )
        if self.regular_calendar:
            self.compile_weekly_resources()
        unique: set[tuple[int, ...]] = set()
        unique_rooms: set[tuple[tuple[int, int], ...]] = set()
        capacity_checks: set[tuple[int, int, int]] = set()
        regular_days: dict[tuple[int, ...], date] = {}
        self.repeated_days: dict[date, date] = {}
        for day, events in self.events.items():
            self.checkpoint()
            # sdilime shodne vyskyty vcetne zaku, nedostupnosti resime zvlast
            if self.regular_calendar and not self.absences.get(day):
                signature = tuple(map(id, events))
                first = regular_days.setdefault(signature, day)
                if first != day:
                    self.repeated_days[day] = first
                    continue
            room_obstacles = any(
                kind == "room_unavailability" for kind, *_ in self.absences.get(day, [])
            )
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
                    if self.regular_calendar and not room_obstacles:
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
                        self.regular_calendar and resource[0] in {"teacher", "group"}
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
        from .resource_slots import room_components

        components = room_components(list(self.room_domains.values()))
        weeks: dict[
            tuple[UUID, int], list[tuple[cp_model.IntervalVar, cp_model.IntervalVar]]
        ] = defaultdict(list)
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
            room_domain = self.room_domains[period.room.index]
            component = next(
                (components[room] for room in room_domain if room != 0), None
            )
            if component is None:
                continue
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
            # nesdilene mnoziny uceben spolu nemohou kolidovat
            weeks[(period.week_id, component)].append((interval, room))
        capacities = {
            component: sum(value == component for value in components.values())
            for component in set(components.values())
        }
        for (_week, component), intervals in weeks.items():
            self.model.add_no_overlap_2d(
                [x for x, _ in intervals], [y for _, y in intervals]
            )
            # pocet skutecnych uceben, nikoli sirka mezer mezi jejich indexy
            if len(intervals) > capacities[component]:
                self.model.add_cumulative(
                    [x for x, _ in intervals],
                    [1] * len(intervals),
                    capacities[component],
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
        for table in ("teacher_unavailability", "room_unavailability"):
            by_identity: dict[UUID, list[tuple[int, int]]] = defaultdict(list)
            for kind, identity, start, end in self.absences.get(day, []):
                if kind == table:
                    by_identity[identity].append((start, end))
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
        teachers = {
            a["teacher_id"]
            for a in self.snapshot.rows(
                "teaching_assignments", teaching_plan_id=self.plan["id"]
            )
        }
        enrollments = self.snapshot.rows("class_enrollments")
        group_ids = {group["id"] for group in groups}
        rosters: dict[date, dict[UUID, set[UUID]]] = {}
        reused_days = set(self.repeated_days.values())
        for day, events in self.events.items():
            self.checkpoint()
            students_by_group, groups_by_student = lunch_rosters(
                groups, enrollments, day
            )
            # zmena tridy muze ovlivnit obed i pri nezmenenych vyukovych skupinach
            first = self.repeated_days.get(day)
            if first is not None and rosters.get(first) == students_by_group:
                for identity in teachers | groups_by_student.keys():
                    intervals = self.lunch_intervals.get((identity, first))
                    if intervals:
                        self.lunch_intervals[identity, day] = intervals.copy()
                continue
            if day in reused_days:
                rosters[day] = students_by_group
            events_by_group: dict[UUID, list[Event]] = defaultdict(list)
            for event in events:
                identity = event.assignment["group_id"]
                targets = {identity} if identity in group_ids else set()
                for student in event.students:
                    targets.update(groups_by_student.get(student, ()))
                for group_id in targets:
                    events_by_group[group_id].append(event)
            for group in groups:
                specific = [
                    (r, p)
                    for r, p in rules
                    if p.scope == "class" and p.group_id == group["id"]
                ]
                selected = specific or [
                    (r, p)
                    for r, p in rules
                    if p.scope == "class" and p.group_id is None
                ]
                students = students_by_group.get(group["id"], set())
                relevant = events_by_group.get(group["id"], [])
                for rule, params in selected:
                    if rule["weight"] <= 0 or not relevant:
                        continue
                    self.require_lunch(rule, params, relevant, students, day, unique)
            by_teacher: dict[UUID, list[Event]] = defaultdict(list)
            for event in events:
                by_teacher[event.teacher_id].append(event)
            for teacher_id, relevant in by_teacher.items():
                if teacher_id not in teachers:
                    continue
                specific = [
                    (r, p)
                    for r, p in rules
                    if p.scope == "teacher" and p.teacher_id == teacher_id
                ]
                selected = specific or [
                    (r, p)
                    for r, p in rules
                    if p.scope == "teacher" and p.teacher_id is None
                ]
                for rule, params in selected:
                    if rule["weight"] > 0:
                        self.require_lunch(
                            rule, params, relevant, {teacher_id}, day, unique
                        )

    def require_lunch(
        self,
        rule: dict[str, Any],
        params: LunchParameters,
        relevant: list[Event],
        identities: set[UUID],
        day: date,
        unique: dict[tuple[Any, ...], cp_model.IntVar],
    ) -> None:
        from .lunch import compile_lunch_start

        key = (
            rule["id"],
            tuple(sorted({self.interval(e).index for e in relevant})),
        )
        if key in unique:
            for identity in identities:
                self.lunch_intervals[(identity, day)].append(
                    (unique[key], params.duration_minutes * 60)
                )
            return
        start = compile_lunch_start(self, params, relevant, f"lunch_{len(unique)}")
        interval = self.model.new_fixed_size_interval_var(
            start,
            params.duration_minutes * 60,
            f"lunch_{len(unique)}_interval",
        )
        unique[key] = start
        for identity in identities:
            self.lunch_intervals[(identity, day)].append(
                (start, params.duration_minutes * 60)
            )
        for event in relevant:
            self.model.add_no_overlap([interval, self.interval(event)])

    def compile_preferred_starts(self) -> None:
        cohorts: dict[tuple[UUID, UUID], list[Period]] = defaultdict(list)
        for period in self.periods:
            if period.assignment["preferred_start_position"] is not None:
                cohorts[(period.assignment["id"], period.week_id)].append(period)
        for periods in cohorts.values():
            for index, period in enumerate(periods):
                self.checkpoint()
                preferred = period.assignment["preferred_start_position"]
                costs = [max(0, preferred - slot["position"]) for slot in self.slots]
                early = self.model.new_int_var(0, max(costs), "preferred_start")
                self.model.add_element(period.slot, costs, early)
                previous = []
                for other in periods:
                    if other is period:
                        continue
                    adjacent = self.model.new_bool_var("preferred_start_adjacent")
                    self.model.add(other.slot + 1 == period.slot).only_enforce_if(
                        adjacent
                    )
                    self.model.add(other.slot + 1 != period.slot).only_enforce_if(
                        adjacent.Not()
                    )
                    same_day = self.model.new_bool_var("preferred_start_same_day")
                    self.model.add(other.day == period.day).only_enforce_if(same_day)
                    self.model.add(other.day != period.day).only_enforce_if(
                        same_day.Not()
                    )
                    previous.append(self.both(adjacent, same_day))
                first = self.both(*[value.Not() for value in previous])
                cost = self.model.new_int_var(
                    0, max(costs), f"preferred_start_cost_{index}"
                )
                self.model.add(cost == early).only_enforce_if(first)
                self.model.add(cost == 0).only_enforce_if(first.Not())
                self.costs.append(cost)

    def compile_preferences(self) -> None:
        from .objective import compile_preferences

        compile_preferences(self)

    def hint_values(self, values: list[int]) -> bool:
        if len(values) != len(self.model.proto.variables):
            return False
        self.model.proto.clear_solution_hint()
        self.model.proto.solution_hint.vars.extend(range(len(values)))
        self.model.proto.solution_hint.values.extend(values)
        return True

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
