from datetime import time
from types import SimpleNamespace
from uuid import uuid4

import pytest
from bod_timetable.generation.lunch import compile_lunch_start
from bod_timetable.generation.model import TimetableModel
from bod_timetable.generation.search import _neighborhoods
from bod_timetable.lunch import LunchParameters, select_lunch
from ortools.sat.python import cp_model


@pytest.mark.parametrize(
    ("occupied", "expected"),
    [
        ([(600, 645), (700, 745), (805, 850)], 745),
        ([(600, 645), (700, 850)], 660),
        ([(600, 645)], 660),
        ([(630, 690), (700, 850)], None),
        ([(620, 700), (730, 770), (800, 855)], 700),
    ],
)
def test_lunch_matches_validation(occupied, expected):
    rules = LunchParameters()
    result = select_lunch(occupied, rules)
    assert result == ((expected, expected + 30) if expected is not None else None)
    builder = TimetableModel.__new__(TimetableModel)
    model = builder.model = cp_model.CpModel()
    builder.true = model.new_constant(1)
    builder.conjunctions = {}
    builder.time_boundaries = {}
    builder.slots = [{"end_time": time(12, 15)}]
    events = [
        SimpleNamespace(start=a * 60, end=b * 60, present=builder.true)
        for a, b in occupied
    ]
    present = model.new_bool_var("optional")
    model.add(present == 0)
    events.append(
        SimpleNamespace(
            start=690 * 60,
            end=model.new_int_var(735 * 60, 735 * 60, "end"),
            present=present,
        )
    )
    start = compile_lunch_start(builder, rules, events, "lunch")
    solver = cp_model.CpSolver()
    solver.parameters.num_workers = 1
    status = solver.solve(model)
    if expected is None:
        assert status == cp_model.INFEASIBLE
    else:
        assert status == cp_model.OPTIMAL
        assert solver.value(start) == expected * 60


@pytest.mark.parametrize("shared_teacher", [True, False])
def test_first_repair_targets_same_room_gaps(shared_teacher):
    builder = TimetableModel.__new__(TimetableModel)
    model = builder.model = cp_model.CpModel()
    builder.checkpoint = lambda: None
    builder.periods = []
    builder.stable_students = {}
    week, teacher, student = uuid4(), uuid4(), uuid4()
    values = []
    for i, slot in enumerate([0, 3, 1]):
        assignment = uuid4()
        shared = i < 2
        builder.stable_students[assignment, week] = {
            student if shared and not shared_teacher else uuid4()
        }
        builder.periods.append(
            SimpleNamespace(
                assignment={
                    "id": assignment,
                    "teacher_id": teacher if shared and shared_teacher else uuid4(),
                },
                week_id=week,
                day=model.new_int_var(1, 5, "day"),
                slot=model.new_int_var(0, 6, "slot"),
                position=model.new_int_var(0, 35, "position"),
                room=model.new_int_var(1, 4, "room"),
            )
        )
        values.extend([1, slot, slot, 1])
    fixed, _ = next(_neighborhoods(builder, values, 0))
    unrelated = builder.periods[-1]
    assert set(fixed) == {unrelated.position.index, unrelated.room.index}


def test_repair_only_reuses_verified_improvements(monkeypatch):
    from bod_timetable.generation import search

    builder = TimetableModel.__new__(TimetableModel)
    builder.model = model = cp_model.CpModel()
    builder.checkpoint = lambda: None
    builder.periods = []
    x, y = [model.new_int_var(0, 3, name) for name in ("x", "y")]
    model.minimize(2 * x + y)
    seen = []

    def neighborhoods(*args):
        for fixed in (x, y, x):
            yield {fixed.index: fixed}, 0.1

    def accept(solver):
        seen.append((solver.value(x), solver.value(y)))
        return len(seen) > 1

    monkeypatch.setattr(search, "_neighborhoods", neighborhoods)
    best = search.improve_neighborhoods(
        builder, [3, 3], 9, lambda _: None, None, 0, accept
    )
    assert seen == [(3, 0), (0, 3), (0, 0)]
    assert best is not None and best.objective_value == 0
    assert list(model.proto.solution_hint.values) == [3, 3]
    assert list(x.proto.domain) == list(y.proto.domain) == [0, 3]
