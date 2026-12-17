import os
from collections import Counter, defaultdict
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from threading import Event, Thread
from time import monotonic
from typing import TYPE_CHECKING
from uuid import UUID

from ortools.sat.python import cp_model

if TYPE_CHECKING:
    from .model import TimetableModel


def solver_workers() -> int:
    available = (
        len(os.sched_getaffinity(0))
        if hasattr(os, "sched_getaffinity")
        else (os.cpu_count() or 1)
    )
    return max(1, min(4, available))


@contextmanager
def _fixed_values(
    variables: dict[int, cp_model.IntVar], values: list[int]
) -> Iterator[None]:
    # zname cele pripustne reseni. zuzenim domen zustane k dispozici i napoveda
    # pro volne hodiny, bez kopie modelu cele skoly pro kazdy den
    original = {i: tuple(v.proto.domain) for i, v in variables.items()}
    try:
        for i, variable in variables.items():
            domain = variable.proto.domain
            domain.clear()
            domain.extend((values[i], values[i]))
        yield
    finally:
        for i, variable in variables.items():
            domain = variable.proto.domain
            domain.clear()
            domain.extend(original[i])


def _class_neighborhoods(
    builder: "TimetableModel", values: list[int], cycle: int
) -> Iterator[tuple[dict[int, cp_model.IntVar], float]]:
    # zaci se stejnou vyukou sdileji vypocet, soubezne skupiny sdileji cas bloku
    schedules: dict[tuple[UUID, UUID], list[int]] = defaultdict(list)
    periods = builder.periods
    for i, p in enumerate(periods):
        for student in builder.stable_students[p.assignment["id"], p.week_id]:
            schedules[p.week_id, student].append(i)
    pressure: Counter[frozenset[int]] = Counter()
    for indices, size in Counter(tuple(row) for row in schedules.values()).items():
        ordered = sorted(indices, key=lambda i: values[periods[i].position.index])
        moves = 0
        previous_day = previous_room = 0
        for i in ordered:
            p = periods[i]
            day, room = values[p.day.index], values[p.room.index]
            if day == previous_day and room and previous_room and room != previous_room:
                moves += 1
            previous_day, previous_room = day, room
        if moves:
            pressure[frozenset(periods[i].day.index for i in indices)] += moves * size
    # pri stagnaci posuneme vyber. posledni pruchod muze vymenit hodiny dvou trid
    ranked = [blocks for blocks, _ in pressure.most_common()]
    if not ranked:
        return
    offset = (cycle * 3) % len(ranked)
    ranked = ranked[offset:] + ranked[:offset]
    width = 1 if cycle % 2 == 0 else 2
    for start in range(0, min(len(ranked), 3 * width), width):
        builder.checkpoint()
        free = frozenset[int]().union(*ranked[start : start + width])
        fixed = {
            v.index: v
            for p in periods
            if p.day.index not in free
            for v in (p.position, p.room)
        }
        if fixed:
            yield fixed, 0.3 * width


def _neighborhoods(
    builder: "TimetableModel", values: list[int], cycle: int
) -> Iterator[tuple[dict[int, cp_model.IntVar], float]]:
    # nejdrive zkusime priradit lepsi ucebny beze zmeny casu
    periods = builder.periods
    if cycle:
        yield from _class_neighborhoods(builder, values, cycle)
    elif any(len(builder.room_domains[p.room.index]) > 1 for p in periods):
        yield {p.position.index: p.position for p in periods}, 0.16

    # nejvytizenejsi dny maji nejvic moznosti pro vymeny mezi tridami
    days = Counter((p.week_id, values[p.day.index]) for p in periods)
    ranked = days.most_common()
    offset = cycle * 5 % max(1, len(ranked))
    for day, size in (ranked[offset:] + ranked[:offset])[:5]:
        if size < 2:
            continue
        fixed = {p.day.index: p.day for p in periods}
        for period in periods:
            if (period.week_id, values[period.day.index]) != day:
                fixed[period.slot.index] = period.slot
                fixed[period.room.index] = period.room
        yield fixed, 0.16

    if not cycle:
        yield from _class_neighborhoods(builder, values, cycle)

    # nakonec uvolnime posledni hodiny i pro presuny mezi dny
    # spolecny zacatek drzi cely blok i soubezne skupiny pohromade
    last: dict[tuple[UUID, UUID, int], tuple[int, int]] = {}
    for period in periods:
        position = values[period.slot.index], period.day.index
        for student in builder.stable_students[period.assignment["id"], period.week_id]:
            key = period.week_id, student, values[period.day.index]
            last[key] = max(last.get(key, position), position)
    free = {index for _, index in last.values()}
    if free:
        fixed = {
            variable.index: variable
            for period in periods
            if period.day.index not in free
            for variable in (period.position, period.room)
        }
        if fixed:
            yield fixed, 0.35


def improve_neighborhoods(
    builder: "TimetableModel",
    values: list[int],
    objective: float,
    record_nodes: Callable[[int], None],
    budget: float | None,
    cycle: int,
) -> cp_model.CpSolver | None:
    deadline = monotonic() + budget if budget is not None else None
    best = None
    current = values.copy()
    try:
        for fixed, effort in _neighborhoods(builder, current, cycle):
            builder.checkpoint()
            solver = cp_model.CpSolver()
            solver.parameters.num_workers = solver_workers()
            solver.parameters.random_seed = cycle
            solver.parameters.max_deterministic_time = effort * max(
                1, len(builder.periods) / 200
            )
            solver.parameters.cp_model_probing_level = 0
            solver.parameters.symmetry_level = 0
            solver.parameters.max_presolve_iterations = 1
            if deadline is not None:
                remaining = deadline - monotonic()
                if remaining <= 0:
                    break
                solver.parameters.max_time_in_seconds = remaining
            with (
                _fixed_values(fixed, current),
                controlled_search(solver, builder.checkpoint),
            ):
                status = solver.solve(builder.model)
                record_nodes(solver.num_branches)
            # mez omezeneho podproblemu nesmi ovlivnit globalni dukaz
            if (
                status in {cp_model.OPTIMAL, cp_model.FEASIBLE}
                and solver.objective_value < objective
            ):
                best = solver
                objective = solver.objective_value
                current[:] = solver.response_proto.solution
                builder.hint_values(current)
        return best
    finally:
        builder.hint_values(values)


@contextmanager
def controlled_search(
    solver: cp_model.CpSolver, checkpoint: Callable[[], None]
) -> Iterator[None]:
    finished = Event()
    errors: list[Exception] = []

    def monitor() -> None:
        while not finished.wait(0.2):
            try:
                checkpoint()
            except Exception as error:
                errors.append(error)
                solver.stop_search()
                return

    watcher = Thread(target=monitor, name="timetable-control", daemon=True)
    watcher.start()
    try:
        yield
    finally:
        finished.set()
        watcher.join()
        if errors:
            raise errors[0]
