from collections import Counter, defaultdict
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any
from uuid import UUID, uuid4

from pydantic import ValidationError

from ..lunch import LunchParameters, lunch_distance, select_lunch
from ..preferences import late_end_units
from .model import Period, TimetableModel, seconds
from .objective import preference_rules

Resource = tuple[str, UUID]
Family = tuple[UUID, tuple[UUID, ...]]


@dataclass
class Block:
    periods: list[Period]
    resources: set[Resource]
    lunches: set[Resource]
    offsets: dict[int, int]

    @property
    def length(self) -> int:
        return len(self.offsets)

    @property
    def week(self) -> UUID:
        return self.periods[0].week_id

    @property
    def family(self) -> tuple[UUID, tuple[UUID, ...]]:
        return self.week, tuple(sorted({p.assignment["id"] for p in self.periods}))


@dataclass
class Placement:
    day: int
    slot: int
    rooms: dict[tuple[UUID, int], UUID | None]


class Construction:
    def __init__(self, builder: TimetableModel) -> None:
        self.builder = builder
        self.busy: dict[tuple[UUID, int, Resource], int] = defaultdict(int)
        self.subjects: Counter[tuple[UUID, UUID, UUID, int]] = Counter()
        self.room_use: Counter[tuple[UUID, UUID, UUID | None]] = Counter()
        self.preferences = list(preference_rules(builder))
        self.rules = [
            rule
            for rule in self.preferences
            if rule[0]
            in {
                "minimize_gaps",
                "avoid_late_ends",
                "spread_subjects",
                "minimize_transfers",
            }
        ]
        self.members: dict[tuple[UUID, UUID], set[UUID]] = {}
        self.sizes: dict[tuple[UUID, UUID], int] = {}
        for period in builder.periods:
            key = period.assignment["group_id"], period.week_id
            if key not in self.members:
                builder.checkpoint()
                cohorts = [
                    builder.roster.students(key[0], day)
                    for (week, _), dates in builder.dates.items()
                    if week == key[1]
                    for day in dates
                ]
                self.members[key] = set().union(*cohorts)
                self.sizes[key] = max(map(len, cohorts), default=0)
        self.lunch_rules: dict[Resource, list[LunchParameters]] = defaultdict(list)
        class_students: dict[Resource, set[UUID]] = {}
        groups = [
            g
            for g in builder.roster.groups.values()
            if g["source_class_id"] is not None
            and g["school_year_id"] == builder.plan["school_year_id"]
        ]
        teachers = {p.assignment["teacher_id"] for p in builder.periods}
        for row in builder.snapshot.rows(
            "timetable_preferences",
            timetable_version_id=builder.version["id"],
            code="lunch_break",
        ):
            if row["weight"] <= 0:
                continue
            params = LunchParameters.model_validate(row["parameters"] or {})
            if params.scope == "teacher":
                for teacher in teachers:
                    if params.teacher_id is None or params.teacher_id == teacher:
                        self.lunch_rules[("teacher", teacher)].append(params)
            else:
                for group in groups:
                    if params.group_id is not None and params.group_id != group["id"]:
                        continue
                    key = ("lunch", group["id"])
                    self.lunch_rules[key].append(params)
                    class_students[key] = set().union(
                        *(
                            builder.roster.students(group["id"], day)
                            for dates in builder.dates.values()
                            for day in dates
                        )
                    )
        for key, lunch_options in self.lunch_rules.items():
            specific = [
                p
                for p in lunch_options
                if (p.teacher_id if key[0] == "teacher" else p.group_id) == key[1]
            ]
            if specific:
                self.lunch_rules[key] = specific
        self.lunch_members = class_students
        by_day: dict[int, list[Period]] = defaultdict(list)
        for period in builder.periods:
            by_day[period.day.index].append(period)
        self.blocks = []
        for periods in by_day.values():
            resources: set[Resource] = set()
            students: set[UUID] = set()
            for period in periods:
                resources.update(
                    (
                        ("teacher", period.assignment["teacher_id"]),
                        ("group", period.assignment["group_id"]),
                    )
                )
                students.update(
                    self.members[(period.assignment["group_id"], period.week_id)]
                )
            resources.update(("student", student) for student in students)
            lunches = {key for key, own in class_students.items() if own & students}
            lunches.update(key for key in resources if key in self.lunch_rules)
            offsets = {
                index: i
                for i, index in enumerate(
                    dict.fromkeys(p.position.index for p in periods)
                )
            }
            self.blocks.append(Block(periods, resources, lunches, offsets))
        self.starts = [seconds(s["start_time"]) for s in builder.slots]
        self.ends = [seconds(s["end_time"]) for s in builder.slots]
        self.unavailable = self.absences()
        self.free_lunches: dict[tuple[int, int, int, int], tuple[int, int] | None] = {}
        self.student_lunches: dict[UUID, list[tuple[Resource, LunchParameters]]] = (
            defaultdict(list)
        )
        for key, students in class_students.items():
            for student in students:
                self.student_lunches[student].extend(
                    (key, p) for p in self.lunch_rules[key]
                )

    def absences(self) -> dict[tuple[UUID, int, Resource], int]:
        unavailable: dict[tuple[UUID, int, Resource], int] = defaultdict(int)
        for day, rows in self.builder.absences.items():
            week = next(
                (
                    week
                    for (week, weekday), dates in self.builder.dates.items()
                    if weekday == day.isoweekday() and day in dates
                ),
                None,
            )
            if week is None:
                continue
            for kind, identity, lower, upper in rows:
                resource = (
                    "teacher" if kind == "teacher_unavailability" else "room",
                    identity,
                )
                mask = sum(
                    1 << index
                    for index, (left, right) in enumerate(
                        zip(self.starts, self.ends, strict=True)
                    )
                    if left < upper and lower < right
                )
                unavailable[(week, day.isoweekday(), resource)] |= mask
        return unavailable

    def lunch(self, mask: int, params: LunchParameters) -> tuple[int, int] | None:
        key = (
            mask,
            seconds(params.window_start),
            seconds(params.window_end),
            params.duration_minutes,
        )
        if key not in self.free_lunches:
            interval = select_lunch(
                [
                    (start / 60, end / 60)
                    for index, (start, end) in enumerate(
                        zip(self.starts, self.ends, strict=True)
                    )
                    if mask & (1 << index)
                ],
                params,
            )
            self.free_lunches[key] = (
                (round(interval[0] * 60), round(interval[1] * 60)) if interval else None
            )
        return self.free_lunches[key]

    def lunch_options(
        self, resource: Resource, week: UUID, day: int, added: int = 0
    ) -> list[tuple[LunchParameters, int]]:
        targets = (
            self.student_lunches[resource[1]]
            if resource[0] == "student"
            else [(resource, p) for p in self.lunch_rules.get(resource, [])]
        )
        return [(p, self.busy[(week, day, key)] | added) for key, p in targets]

    def gaps(
        self, mask: int, resource: Resource, week: UUID, day: int, added: int = 0
    ) -> int:
        if not mask:
            return 0
        lower = (mask & -mask).bit_length() - 1
        free = ((1 << mask.bit_length()) - (1 << lower)) & ~mask
        # obed zaka vychazi ze spolecne pauzy tridy, ne z mezery jeho podskupiny
        for params, occupied in self.lunch_options(resource, week, day, added):
            # pri presunu se u ucitele pocita uz nova obsazenost celeho dne
            interval = self.lunch(
                mask if resource[0] == "teacher" else occupied, params
            )
            if interval is not None:
                for i, (start, end) in enumerate(
                    zip(self.starts, self.ends, strict=True)
                ):
                    if start < interval[1] and interval[0] < end:
                        free &= ~(1 << i)
        return free.bit_count()

    def day_cost(
        self, resource: Resource, week: UUID, day: int, mask: int
    ) -> int | None:
        if not mask:
            return 0
        if any(
            self.lunch(mask if resource[0] == "teacher" else occupied, rule) is None
            for rule, occupied in self.lunch_options(resource, week, day, mask)
        ):
            return None
        cost = 0
        for code, weight, params in self.rules:
            if params.get("scope", "both") not in {resource[0], "both"}:
                continue
            if code == "minimize_gaps":
                gaps = self.gaps(mask, resource, week, day, mask)
                factor = (
                    params.get("student_weight", 1) if resource[0] == "student" else 1
                )
                cost += weight * factor * max(0, gaps - params["max_gaps"])
            elif code == "avoid_late_ends":
                end = self.builder.slots[mask.bit_length() - 1]["end_time"]
                cost += weight * late_end_units(params, day, end)
        return cost

    def rooms(
        self, block: Block, day: int, slot: int
    ) -> dict[tuple[UUID, int], UUID | None] | None:
        groups: dict[int, list[Period]] = defaultdict(list)
        for period in block.periods:
            groups[period.room.index].append(period)
        selected: dict[tuple[UUID, int], UUID | None] = {}
        occupied: dict[UUID, int] = defaultdict(int)
        transfers = any(code == "minimize_transfers" for code, _, _ in self.rules)
        for index, periods in sorted(
            groups.items(), key=lambda item: len(self.builder.room_domains[item[0]])
        ):
            mask = sum(1 << (slot + block.offsets[p.position.index]) for p in periods)
            group = periods[0].assignment["group_id"]
            options: list[tuple[bool, int, int, UUID | None]] = []
            for room_index in self.builder.room_domains[index]:
                room = self.builder.room_ids[room_index]
                if room is None:
                    options.append((True, 0, room_index, room))
                elif (
                    not (
                        self.busy[(block.week, day, ("room", room))]
                        | self.unavailable[(block.week, day, ("room", room))]
                        | occupied[room]
                    )
                    & mask
                ):
                    options.append(
                        (
                            False,
                            -self.room_use[(block.week, group, room)]
                            if transfers
                            else 0,
                            room_index,
                            room,
                        )
                    )
            if not options:
                return None
            room = min(options)[3]
            if room is not None:
                occupied[room] |= mask
            for period in periods:
                selected[
                    (period.assignment["id"], block.offsets[period.position.index])
                ] = room
        return selected

    def score(self, block: Block, day: int, mask: int) -> tuple[float, int, float]:
        # lokalni odhad radi pozice, skutecne skore kandidata urcuje plna kontrola
        preference = 0.0
        balance = 0
        distance = 0.0
        profiles: Counter[tuple[str, int, tuple[tuple[int, int, int, int], ...]]] = (
            Counter()
        )
        representatives = {}
        for resource in block.resources:
            if resource[0] == "group":
                continue
            before = self.busy[(block.week, day, resource)]
            lunches = tuple(
                (
                    seconds(p.window_start),
                    seconds(p.window_end),
                    p.duration_minutes,
                    occupied,
                )
                for p, occupied in self.lunch_options(resource, block.week, day)
            )
            profile = resource[0], before, lunches
            profiles[profile] += 1
            representatives[profile] = resource
            if resource[0] == "student":
                balance += (before | mask).bit_count() ** 2 - before.bit_count() ** 2
        for (kind, before, lunches), count in profiles.items():
            after = before | mask
            representative = representatives[(kind, before, lunches)]
            for code, weight, params in self.rules:
                if params.get("scope", "both") not in {kind, "both"}:
                    continue
                if code == "minimize_gaps":
                    limit = params["max_gaps"]
                    preference += (
                        weight
                        * count
                        * (params.get("student_weight", 1) if kind == "student" else 1)
                        * (
                            max(
                                0,
                                self.gaps(after, representative, block.week, day, mask)
                                - limit,
                            )
                            - max(
                                0,
                                self.gaps(before, representative, block.week, day)
                                - limit,
                            )
                        )
                    )
                elif code == "avoid_late_ends":
                    preference += (
                        weight
                        * count
                        * (
                            late_end_units(
                                params,
                                day,
                                self.builder.slots[after.bit_length() - 1]["end_time"],
                            )
                            - (
                                late_end_units(
                                    params,
                                    day,
                                    self.builder.slots[before.bit_length() - 1][
                                        "end_time"
                                    ],
                                )
                                if before
                                else 0
                            )
                        )
                    )
        seen = set()
        for period in block.periods:
            a = period.assignment
            key = block.week, a["group_id"], a["subject_id"]
            if key in seen:
                continue
            seen.add(key)
            length = sum(p.assignment["id"] == a["id"] for p in block.periods)
            before = self.subjects[(*key, day)]
            for code, weight, params in self.rules:
                if code != "spread_subjects":
                    continue
                limit = max(params["max_periods_per_day"], a["consecutive_periods"])
                preference += weight * (
                    max(0, before + length - limit) - max(0, before - limit)
                )
                for other in period.weekdays:
                    if self.subjects[(*key, other)]:
                        separation = abs(day - other)
                        if separation < params["min_day_distance"]:
                            preference += weight
                        distance += weight / (separation + 1)
        return preference, balance, distance

    def _at(self, block: Block, day: int, slot: int) -> Placement | None:
        mask = ((1 << block.length) - 1) << slot
        if any(
            (self.busy[block.week, day, r] | self.unavailable[block.week, day, r])
            & mask
            for r in block.resources
        ):
            return None
        if any(
            self.lunch(self.busy[block.week, day, r] | mask, rule) is None
            for r in block.lunches
            for rule in self.lunch_rules[r]
        ):
            return None
        rooms = self.rooms(block, day, slot)
        return Placement(day, slot, rooms) if rooms is not None else None

    def _best(self, block: Block) -> Placement | None:
        def rank(choice: Placement) -> tuple[int, float, int, float, int, int, int]:
            mask = ((1 << block.length) - 1) << choice.slot
            lunch_cost = 0
            for resource in block.lunches:
                occupied = self.busy[block.week, choice.day, resource] | mask
                for rule in self.lunch_rules[resource]:
                    pause = self.lunch(occupied, rule)
                    if (
                        pause
                        and self.ends[occupied.bit_length() - 1] > pause[1]
                        and self.starts[(occupied & -occupied).bit_length() - 1]
                        < pause[0]
                    ):
                        lunch_cost += lunch_distance(pause[0] / 60, rule)
            return (
                sum(room is None for room in choice.rooms.values()),
                *self.score(block, choice.day, mask),
                lunch_cost,
                choice.slot,
                choice.day,
            )

        return min(
            (
                choice
                for day in block.periods[0].weekdays
                for slot in range(len(self.builder.slots) - block.length + 1)
                if (choice := self._at(block, day, slot)) is not None
            ),
            key=rank,
            default=None,
        )

    def mark(self, block: Block, choice: Placement, *, remove: bool = False) -> None:
        mask = ((1 << block.length) - 1) << choice.slot
        delta = -1 if remove else 1
        for resource in block.resources:
            key = block.week, choice.day, resource
            if remove:
                self.busy[key] &= ~mask
            else:
                self.busy[key] |= mask
        # pri vymene zustava trida ve stejnem case obsazena. prestavku
        # muze sdilet i dalsi skupina, proto ji pri odebrani bloku neuvolnime
        if not remove:
            for resource in block.lunches:
                self.busy[block.week, choice.day, resource] |= mask
        for period in block.periods:
            offset = block.offsets[period.position.index]
            a = period.assignment
            room = choice.rooms[a["id"], offset]
            if room is not None:
                key = block.week, choice.day, ("room", room)
                bit = 1 << (choice.slot + offset)
                if remove:
                    self.busy[key] &= ~bit
                else:
                    self.busy[key] |= bit
            self.room_use[block.week, a["group_id"], room] += delta
            self.subjects[block.week, a["group_id"], a["subject_id"], choice.day] += (
                delta
            )

    def _insert(self, block: Block, placed: dict[int, Placement]) -> Placement | None:
        # presuneme jeden sousedni blok na volny termin. stejne dlouhy blok
        # se stejnym obedem zachova obsazeni puvodniho casu pro celou tridu
        for other in self.blocks:
            key = other.periods[0].day.index
            if (
                key not in placed
                or other.week != block.week
                or other.length != block.length
                or other.lunches != block.lunches
                or other.resources.isdisjoint(block.resources)
            ):
                continue
            self.builder.checkpoint()
            old = placed[key]
            self.mark(other, old, remove=True)
            incoming = self._at(block, old.day, old.slot)
            if incoming and None not in incoming.rooms.values():
                self.mark(block, incoming)
                alternative = self._best(other)
                if alternative and None not in alternative.rooms.values():
                    placed[key] = alternative
                    self.mark(other, alternative)
                    return incoming
                self.mark(block, incoming, remove=True)
            self.mark(other, old)
        return None

    def build(self, priorities: Counter[Family] | None = None) -> list[dict[str, Any]]:
        self.busy.clear()
        self.subjects.clear()
        self.room_use.clear()
        degrees: Counter[tuple[UUID, Resource]] = Counter()
        for block in self.blocks:
            for resource in block.resources:
                degrees[(block.week, resource)] += block.length
        ordered = sorted(
            self.blocks,
            key=lambda b: (
                -b.length,
                -(priorities[b.family] if priorities else 0),
                min(len(self.builder.room_domains[p.room.index]) for p in b.periods),
                -sum(degrees[(b.week, r)] for r in b.resources),
                str(b.family),
                b.periods[0].day.index,
            ),
        )
        placements: dict[int, Placement] = {}
        missing: list[Block] = []
        for block in ordered:
            self.builder.checkpoint()
            choice = self._best(block)
            if choice is None:
                missing.append(block)
                continue
            self.mark(block, choice)
            placements[block.periods[0].day.index] = choice
        if len(missing) <= max(1, len(ordered) // 20):
            for block in missing:
                inserted = self._insert(block, placements)
                if inserted:
                    placements[block.periods[0].day.index] = inserted
        return self.entries(placements)

    def entries(self, placements: dict[int, Placement]) -> list[dict[str, Any]]:
        placed: dict[Family, list[Placement]] = defaultdict(list)
        for block in self.blocks:
            choice = placements.get(block.periods[0].day.index)
            if choice:
                placed[block.family].append(choice)
        entries = []
        families: dict[tuple[UUID, tuple[UUID, ...]], list[Block]] = defaultdict(list)
        for block in self.blocks:
            families[block.family].append(block)
        # opakovani bloku seradime podle souradnic stejne jako v modelu
        for family, blocks in families.items():
            for block, choice in zip(
                blocks,
                sorted(placed[family], key=lambda p: (p.day, p.slot)),
                strict=False,
            ):
                for period in block.periods:
                    offset = block.offsets[period.position.index]
                    entries.append(
                        dict(
                            id=uuid4(),
                            timetable_version_id=self.builder.version["id"],
                            teaching_assignment_id=period.assignment["id"],
                            cycle_week_id=block.week,
                            day_of_week=choice.day,
                            time_slot_id=self.builder.slots[choice.slot + offset]["id"],
                            room_id=choice.rooms[(period.assignment["id"], offset)],
                            is_locked=False,
                        )
                    )
        return entries


def construct(
    builder: TimetableModel, on_nodes: Callable[[int], None] | None = None
) -> list[dict[str, Any]]:
    # slozite nebo rozpracovane zadani zachovava puvodni hledani bez uprav
    if (
        builder.fixed
        or builder.snapshot.rows(
            "timetable_entries", timetable_version_id=builder.version["id"]
        )
        or any(e.period is None for events in builder.events.values() for e in events)
    ):
        return []
    if any(
        a["end_time"] > b["start_time"]
        for a, b in zip(builder.slots, builder.slots[1:], strict=False)
    ):
        return []
    try:
        construction = Construction(builder)
        priorities: Counter[Family] = Counter()
        required = Counter(
            (period.assignment["id"], period.week_id) for period in builder.periods
        )
        families = {
            (period.assignment["id"], period.week_id): block.family
            for block in construction.blocks
            for period in block.periods
        }
        best: list[dict[str, Any]] = []
        # dalsi pokus zacina od uvazku, ktere predchozi poradi nedokazalo umistit
        for _ in range(4):
            builder.checkpoint()
            entries = construction.build(priorities)
            if len(entries) > len(best):
                best = entries
            if len(entries) == len(builder.periods):
                return entries
            placed = Counter(
                (entry["teaching_assignment_id"], entry["cycle_week_id"])
                for entry in entries
            )
            priorities.update(
                {
                    families[scope]
                    for scope, count in required.items()
                    if placed[scope] < count
                }
            )
        from .repair import repair_construction

        return repair_construction(construction, best, on_nodes)
    except ValidationError:
        return []
