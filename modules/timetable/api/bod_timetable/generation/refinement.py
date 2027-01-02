from collections import Counter, defaultdict
from collections.abc import Callable
from functools import cache
from time import monotonic
from typing import Any
from uuid import UUID

from pydantic import ValidationError

from .construction import Block, Construction, Placement, Resource
from .linked_exchange import exchange_linked
from .model import TimetableModel
from .objective import matches_assignment
from .room_matching import match_rooms

Position = tuple[int, int]
DayCost = Callable[[int, tuple[int, ...]], int | None]
Available = Callable[[int, int, int], bool]
EMPTY = -1
CONTINUATION = -2


def _compact_days(
    state: Construction, entries: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    """Remove shared empty slots before refining individual groups.

    Move whole columns together so parallel classes, split groups, consecutive
    blocks and room sequences stay aligned. The solver validates the full result.
    """
    if (
        state.builder.fixed
        or state.lunch_rules
        or any(
            code in {"teacher_time", "teaching_time"}
            for code, _, _ in state.preferences
        )
        or not any(
            code in {"minimize_gaps", "avoid_late_ends"} for code, _, _ in state.rules
        )
    ):
        return entries
    slots = [slot["id"] for slot in state.builder.slots]
    order = {slot: i for i, slot in enumerate(slots)}
    occupied: dict[tuple[UUID, int], set[UUID]] = defaultdict(set)
    blocked = {
        (week, day) for (week, day, _), mask in state.unavailable.items() if mask
    }
    for row in entries:
        if row["time_slot_id"] not in order:
            return entries
        occupied[row["cycle_week_id"], row["day_of_week"]].add(row["time_slot_id"])
    shifts: dict[tuple[UUID, int, UUID], UUID] = {}
    for (week, day), used in occupied.items():
        state.builder.checkpoint()
        if (week, day) in blocked:
            continue
        for index, slot in enumerate(sorted(used, key=order.__getitem__)):
            if slot != slots[index]:
                shifts[week, day, slot] = slots[index]
    if not shifts:
        return entries
    return [
        row
        | {
            "time_slot_id": shifts.get(
                (row["cycle_week_id"], row["day_of_week"], row["time_slot_id"]),
                row["time_slot_id"],
            )
        }
        for row in entries
    ]


def _placements(
    state: Construction, entries: list[dict[str, Any]]
) -> dict[int, Placement] | None:
    slots = {s["id"]: i for i, s in enumerate(state.builder.slots)}
    by_scope: dict[tuple[UUID, UUID], list[dict[str, Any]]] = defaultdict(list)
    for row in entries:
        if row["room_id"] is None or row["time_slot_id"] not in slots:
            return None
        by_scope[row["teaching_assignment_id"], row["cycle_week_id"]].append(row)
    for rows in by_scope.values():
        rows.sort(
            key=lambda r: (r["day_of_week"], slots[r["time_slot_id"]]), reverse=True
        )
    result = {}
    for block in state.blocks:
        key = block.periods[0].day.index
        for period in block.periods:
            identity = period.assignment["id"]
            rows = by_scope[identity, block.week]
            if not rows:
                return None
            row = rows.pop()
            offset = block.offsets[period.position.index]
            slot = slots[row["time_slot_id"]] - offset
            day = row["day_of_week"]
            if day not in period.weekdays or not 0 <= slot <= len(slots) - block.length:
                return None
            if key not in result:
                result[key] = Placement(day, slot, {})
            choice = result[key]
            if (choice.day, choice.slot) != (day, slot):
                return None
            choice.rooms[identity, offset] = row["room_id"]
        state.mark(block, result[key])
    return None if any(by_scope.values()) else result


def _rotate(
    grid: dict[int, list[int]],
    sizes: list[int],
    cost: DayCost,
    available: Available,
    checkpoint: Callable[[], None],
    deadline: float | None,
) -> None:
    # pri zamene mezi tremi ruznymi dny se denni ceny scitaji. kazdou
    # moznost staci ohodnotit jednou, pak uz jen hledame zaporny cyklus
    slots = [
        (day, slot)
        for day, row in grid.items()
        for slot, i in enumerate(row)
        if i == EMPTY or (i >= 0 and sizes[i] == 1)
    ]
    if len(grid) < 3 or len(slots) < 3:
        return
    for _ in range(3):
        edges: dict[Position, dict[Position, int]] = {p: {} for p in slots}
        for day, slot in slots:
            checkpoint()
            if deadline is not None and monotonic() >= deadline:
                return
            row = grid[day].copy()
            before = cost(day, tuple(row))
            if before is None:
                return
            for source, start in slots:
                i = grid[source][start]
                if (
                    day == source
                    or i == row[slot]
                    or (i >= 0 and not available(i, day, slot))
                ):
                    continue
                row[slot] = i
                after = cost(day, tuple(row))
                row[slot] = grid[day][slot]
                if after is not None:
                    edges[source, start][day, slot] = after - before

        best = 0
        cycle = None
        for a, first in edges.items():
            if deadline is not None and monotonic() >= deadline:
                return
            for b, ab in first.items():
                if b < a:
                    continue
                for c, bc in edges[b].items():
                    if c < a or a not in edges[c]:
                        continue
                    delta = ab + bc + edges[c][a]
                    if delta < best:
                        best, cycle = delta, (a, b, c)
        if cycle is None:
            break
        (d, i), (e, j), (f, k) = cycle
        grid[e][j], grid[f][k], grid[d][i] = grid[d][i], grid[e][j], grid[f][k]


def _exchange(
    grid: dict[int, list[int]],
    sizes: list[int],
    cost: DayCost,
    available: Available,
    checkpoint: Callable[[], None],
    deadline: float | None,
) -> None:
    length = len(next(iter(grid.values())))
    scores = {d: cost(d, tuple(row)) for d, row in grid.items()}
    if None in scores.values():
        return

    def fits(sequence: list[int], day: int, start: int) -> bool:
        for offset, block in enumerate(sequence):
            if block >= 0 and not available(block, day, start + offset):
                return False
        return True

    # nejdrive jednotlive bloky, pak dvojice a trojice a nakonec jednotlive
    # hodiny na mistech, ktera se uvolnila pri vetsich vymenach
    for width in (1, 1, 2, 3, 1):
        for day in grid:
            checkpoint()
            if deadline is not None and monotonic() >= deadline:
                return
            for slot in range(length):
                i = grid[day][slot]
                if i < 0:
                    continue
                size = max(width, sizes[i])
                end = slot + size
                if end > length or (end < length and grid[day][end] == CONTINUATION):
                    continue
                source = grid[day][slot:end]
                best = 0
                move = None
                for target, row in grid.items():
                    for start in range(length - size + 1):
                        if target == day and abs(start - slot) < size:
                            continue
                        # vymena dvouhodinovky muze vratit i dve ruzne hodiny
                        # z ciloveho dne, ale nesmi rozdelit zadny blok
                        if row[start] == CONTINUATION or (
                            start + size < length and row[start + size] == CONTINUATION
                        ):
                            continue
                        other = row[start : start + size]
                        if not fits(source, target, start) or not fits(
                            other, day, slot
                        ):
                            continue
                        left = grid[day].copy()
                        right = left if day == target else row.copy()
                        left[slot : slot + size], right[start : start + size] = (
                            other,
                            source,
                        )
                        a = cost(day, tuple(left))
                        b = a if day == target else cost(target, tuple(right))
                        if a is None or b is None:
                            continue
                        delta = a - (scores[day] or 0)
                        if day != target:
                            delta += b - (scores[target] or 0)
                        if delta < best:
                            best = delta
                            move = target, left, right, a, b
                if move is not None:
                    target, left, right, a, b = move
                    grid[day], grid[target] = left, right
                    scores[day], scores[target] = a, b


def _time_costs(
    state: Construction, blocks: list[Block]
) -> Counter[tuple[int, int, int]]:
    # okna ucitelu a preferovany cas vyuky jsou nezavisle na soubezne vyuce
    costs: Counter[tuple[int, int, int]] = Counter()
    slots = state.builder.slots
    for code, weight, params in state.preferences:
        if code not in {"teacher_time", "teaching_time"}:
            continue
        for index, block in enumerate(blocks):
            for period in block.periods:
                if code == "teacher_time":
                    if params["teacher_id"] != period.assignment["teacher_id"]:
                        continue
                elif not matches_assignment(params, period.assignment):
                    continue
                offset = block.offsets[period.position.index]
                for day in period.weekdays:
                    for start in range(len(slots) - block.length + 1):
                        slot = slots[start + offset]
                        if (
                            day not in params["preferred_days"]
                            or (
                                params["earliest_start"]
                                and slot["start_time"] < params["earliest_start"]
                            )
                            or (
                                params["latest_end"]
                                and slot["end_time"] > params["latest_end"]
                            )
                        ):
                            costs[index, day, start] += weight
    return costs


def _day_cost(
    state: Construction,
    blocks: list[Block],
    students: frozenset[UUID],
    teachers: list[list[Resource]],
) -> DayCost:
    builder = state.builder
    week = blocks[0].week
    days = blocks[0].periods[0].weekdays
    repeats = {d: len(builder.dates[week, d]) for d in days}
    # po odebrani presouvanych hodin zustavaji v masce delene hodiny
    # a jine vyuky. stejne dny zaku vyhodnotime jen jednou.
    cohorts: dict[int, Counter[int]] = {}
    student: Resource = ("student", min(students))
    for day in days:
        cohorts[day] = Counter(state.busy[week, day, ("student", s)] for s in students)
    sizes = [block.length for block in blocks]
    subjects = [
        [(p.assignment["group_id"], p.assignment["subject_id"]) for p in b.periods]
        for b in blocks
    ]
    time_costs = _time_costs(state, blocks)
    limits = [[p.assignment["consecutive_periods"] for p in b.periods] for b in blocks]
    transfers: int = sum(
        weight
        for code, weight, params in state.rules
        if code == "minimize_transfers" and params["scope"] != "teacher"
    )
    spread = [
        (weight, params["max_periods_per_day"])
        for code, weight, params in state.rules
        if code == "spread_subjects"
    ]

    @cache
    def personal(resource: Resource, day: int, mask: int) -> int | None:
        return state.day_cost(resource, week, day, mask)

    # odhadneme jen nezbytne presuny mezi neslucitelnymi typy mistnosti
    domains = [
        [
            (
                state.members[p.assignment["group_id"], week],
                set(builder.room_domains[p.room.index]) - {0},
            )
            for p in block.periods
            if block.offsets[p.position.index] == 0
        ]
        for block in blocks
    ]

    @cache
    def transitions(left: int, right: int) -> int:
        # jedna ucebna muze navazat nejvyse na jednu z paralelnich skupin
        def can_stay(source: int, target: int) -> int:
            return sum(
                max(
                    (
                        len(a & b)
                        for b, second in domains[target]
                        if not first.isdisjoint(second)
                    ),
                    default=0,
                )
                for a, first in domains[source]
            )

        return transfers * (
            len(students) - min(can_stay(left, right), can_stay(right, left))
        )

    @cache
    def cost(day: int, grid: tuple[int, ...]) -> int | None:
        mask = 0
        teacher_masks: dict[Resource, int] = {}
        counts: dict[tuple[UUID, UUID], int] = {}
        longest: dict[tuple[UUID, UUID], int] = {}
        total = 0
        last = -1
        for slot, i in enumerate(grid):
            if i < 0:
                continue
            bits = ((1 << sizes[i]) - 1) << slot
            mask |= bits
            if time_costs:
                total += time_costs[i, day, slot]
            if last >= 0 and transfers:
                total += transitions(last, i)
            last = i
            for teacher in teachers[i]:
                teacher_masks[teacher] = teacher_masks.get(teacher, 0) | bits
            for subject, limit in zip(subjects[i], limits[i], strict=True):
                counts[subject] = counts.get(subject, 0) + 1
                longest[subject] = max(longest.get(subject, 0), limit)
        for occupied, count in cohorts[day].items():
            if occupied & mask:
                return None
            own = personal(student, day, occupied | mask)
            if own is None:
                return None
            total += count * own
        for teacher, added in teacher_masks.items():
            before = state.busy[week, day, teacher]
            after = personal(teacher, day, before | added)
            if after is None:
                return None
            total += after - (personal(teacher, day, before) or 0)
        for weight, limit in spread:
            total += weight * sum(
                max(0, count - max(limit, longest[subject]))
                for subject, count in counts.items()
            )
        return total * repeats[day]

    return cost


def _class_week(
    state: Construction,
    blocks: list[Block],
    placed: dict[int, Placement],
    students: frozenset[UUID],
    deadline: float | None,
) -> bool:
    # behem upravy jsou ostatni tridy pevne. vsechny bloky teto tridy
    # pokryvaji stejne zaky, vcetne soubeznych delenych hodin
    builder = state.builder
    week = blocks[0].week
    days = blocks[0].periods[0].weekdays
    length = len(builder.slots)
    original = [placed[b.periods[0].day.index] for b in blocks]
    teachers = [[r for r in b.resources if r[0] == "teacher"] for b in blocks]
    sizes = [block.length for block in blocks]
    for block, choice in zip(blocks, original, strict=True):
        state.mark(block, choice, remove=True)
    # spolecny obed musi respektovat i zbyle hodiny jinych skupin
    for resource, _ in state.student_lunches[min(students)]:
        for day in days:
            busy = 0
            for member in state.lunch_members[resource]:
                busy |= state.busy[week, day, ("student", member)]
            state.busy[week, day, resource] = busy

    cost = _day_cost(state, blocks, students, teachers)

    @cache
    def available(i: int, day: int, slot: int) -> bool:
        bits = ((1 << sizes[i]) - 1) << slot
        if any(
            (state.busy[week, day, teacher] | state.unavailable[week, day, teacher])
            & bits
            for teacher in teachers[i]
        ):
            return False
        # pro samostatnou hodinu staci overit prvni volnou ucebnu
        if len(blocks[i].periods) == 1:
            return any(
                not (
                    state.busy[week, day, ("room", room)]
                    | state.unavailable[week, day, ("room", room)]
                )
                & bits
                for index in builder.room_domains[blocks[i].periods[0].room.index]
                if (room := builder.room_ids[index]) is not None
            )
        rooms = state.rooms(blocks[i], day, slot)
        return rooms is not None and None not in rooms.values()

    grid = {d: [EMPTY] * length for d in days}
    for i, choice in enumerate(original):
        grid[choice.day][choice.slot : choice.slot + sizes[i]] = [i] + [
            CONTINUATION
        ] * (sizes[i] - 1)
    _exchange(grid, sizes, cost, available, builder.checkpoint, deadline)
    _rotate(grid, sizes, cost, available, builder.checkpoint, deadline)

    selected: dict[int, Placement] = {}
    for day, row in grid.items():
        for slot, i in enumerate(row):
            if i < 0:
                continue
            # Keep the original room assignment when possible. Removing an
            # entire group temporarily also removes its room-use statistics.
            rooms: dict[tuple[UUID, int], UUID | None] | None = original[i].rooms
            if any(
                room is None
                or (
                    state.busy[week, day, ("room", room)]
                    | state.unavailable[week, day, ("room", room)]
                )
                & (1 << (slot + offset))
                for (_, offset), room in original[i].rooms.items()
            ):
                rooms = state.rooms(blocks[i], day, slot)
            if rooms and None not in rooms.values():
                selected[i] = Placement(day, slot, rooms)
    changed = False
    for i, block in enumerate(blocks):
        choice = selected[i] if len(selected) == len(blocks) else original[i]
        changed |= (choice.day, choice.slot) != (original[i].day, original[i].slot)
        placed[block.periods[0].day.index] = choice
        state.mark(block, choice)
    return changed


def refine(
    builder: TimetableModel, entries: list[dict[str, Any]], deadline: float | None
) -> list[dict[str, Any]] | None:
    try:
        state = Construction(builder)
    except ValidationError:
        return None
    if not state.preferences:
        return None
    placed = _placements(state, _compact_days(state, entries))
    if not placed:
        return None

    # zamceny blok nebo hodinu s ulozenym vyskytem nechame v obsazenosti.
    # ostatni tridy muzeme zlepsovat i pri castecne uzamcenem rozvrhu
    anchored = {
        (row["teaching_assignment_id"], row["cycle_week_id"]) for row in builder.fixed
    }

    # cas lze menit po tridach jen tam, kde se kazdy zak ucastni celeho bloku
    # a slozeni skupiny se behem cyklu nemeni
    groups: dict[tuple[UUID, frozenset[UUID]], list[Block]] = defaultdict(list)
    for block in state.blocks:
        roster = frozenset(r[1] for r in block.resources if r[0] == "student")
        groups[block.week, roster].append(block)
    eligible = []
    for (week, students), blocks in groups.items():
        builder.checkpoint()
        if deadline is not None and monotonic() >= deadline:
            break
        if any(
            (p.assignment["id"], week) in anchored
            for block in blocks
            for p in block.periods
        ):
            continue
        if not students:
            continue
        if any(
            builder.stable_students[p.assignment["id"], week]
            != state.members[p.assignment["group_id"], week]
            for block in blocks
            for p in block.periods
        ):
            continue
        lunches = state.student_lunches[min(students)]
        if any(state.student_lunches[s] != lunches for s in students):
            continue
        eligible.append((blocks, students))

    # uvolnene hodiny ucitelu pomohou i tridam zpracovanym na zacatku
    time_deadline = (
        None if deadline is None else deadline - max(0, deadline - monotonic()) * 0.1
    )
    adjust_times = state.rules or any(
        code in {"teacher_time", "teaching_time"} for code, _, _ in state.preferences
    )
    for _ in range(5 if adjust_times else 0):
        changed = False
        for blocks, students in eligible:
            if time_deadline is not None and monotonic() >= time_deadline:
                break
            changed |= _class_week(state, blocks, placed, students, time_deadline)
        if not changed:
            break
        eligible.reverse()
    proposed = state.entries(placed)
    if builder.fixed:
        # ulozene identifikatory musi prezit nove serazeni stejnych uvazku
        def coordinate(row: dict[str, Any]) -> tuple[UUID, UUID, int, UUID]:
            return (
                row["teaching_assignment_id"],
                row["cycle_week_id"],
                row["day_of_week"],
                row["time_slot_id"],
            )

        anchors = {coordinate(row): row for row in builder.fixed}
        for i, row in enumerate(proposed):
            original = anchors.pop(coordinate(row), None)
            if original is not None:
                proposed[i] = original.copy()
        if anchors:
            return None
    match_rooms(state, proposed, deadline)
    exchange_linked(state, proposed, deadline)
    return proposed
