from collections import Counter
from collections.abc import Callable
from typing import TYPE_CHECKING, Any

from ortools.sat.python import cp_model

from .search import controlled_search, solver_workers

if TYPE_CHECKING:
    from .construction import Construction


def repair_construction(
    construction: "Construction",
    entries: list[dict[str, Any]],
    on_nodes: Callable[[int], None] | None = None,
) -> list[dict[str, Any]]:
    builder = construction.builder
    required = Counter((p.assignment["id"], p.week_id) for p in builder.periods)
    placed = Counter((e["teaching_assignment_id"], e["cycle_week_id"]) for e in entries)
    missing = {scope for scope, count in required.items() if placed[scope] < count}
    resources = {
        (block.week, resource)
        for block in construction.blocks
        if any(
            (period.assignment["id"], period.week_id) in missing
            for period in block.periods
        )
        for resource in block.resources
    }
    builder.model.proto.clear_solution_hint()
    builder.hint(entries)
    hints = list(
        zip(
            builder.model.proto.solution_hint.vars,
            builder.model.proto.solution_hint.values,
            strict=True,
        )
    )
    builder.model.proto.clear_solution_hint()
    for effort in (2, 32):
        builder.checkpoint()
        neighborhood = [
            block
            for block in construction.blocks
            if any((block.week, resource) in resources for resource in block.resources)
        ]
        free = {
            variable.index
            for block in neighborhood
            for period in block.periods
            for variable in (period.day, period.slot, period.room)
        }
        # i pevne hodiny mohou uvolnit ucebnu bez presunu sve vyuky
        free.update(period.room.index for period in builder.periods)
        model = builder.model.clone()
        for index, value in hints:
            model.add_hint(model.get_int_var_from_proto_index(index), value)
            if index not in free:
                model.add(model.get_int_var_from_proto_index(index) == value)
        solver = cp_model.CpSolver()
        solver.parameters.num_workers = solver_workers()
        solver.parameters.max_deterministic_time = effort
        solver.parameters.max_time_in_seconds = effort * 4
        solver.parameters.stop_after_first_solution = True
        with controlled_search(solver, builder.checkpoint):
            try:
                status = solver.solve(model)
            finally:
                if on_nodes is not None:
                    on_nodes(solver.num_branches)
        if status in {cp_model.OPTIMAL, cp_model.FEASIBLE}:
            return builder.entries(solver)
        # neuplna lokalni oprava nedokazuje neresitelnost skoly
        resources.update(
            (block.week, resource)
            for block in neighborhood
            for resource in block.resources
        )
    return entries
