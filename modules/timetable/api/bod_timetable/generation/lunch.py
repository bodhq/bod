from typing import TYPE_CHECKING, Any

from ortools.sat.python import cp_model, cp_model_helper

from ..lunch import LunchParameters, lunch_candidates, lunch_distance, minutes

if TYPE_CHECKING:
    from .model import Event, TimetableModel


def compile_lunch_start(
    builder: "TimetableModel",
    parameters: LunchParameters,
    events: list["Event"],
    label: str,
) -> cp_model.IntVar:
    model = builder.model
    duration = parameters.duration_minutes * 60
    ends = [minutes(slot["end_time"]) for slot in builder.slots]
    ends.extend(event.end / 60 for event in events if isinstance(event.end, int))
    candidates = [round(value * 60) for value in lunch_candidates(ends, parameters)]

    def at_most(value: Any, boundary: int) -> cp_model_helper.Literal:
        if isinstance(value, int):
            return builder.true if value <= boundary else builder.true.Not()
        key = (value.index, boundary)
        if key in builder.time_boundaries:
            return builder.time_boundaries[key]
        literal = model.new_bool_var(label + "_boundary")
        model.add(value <= boundary).only_enforce_if(literal)
        model.add(value > boundary).only_enforce_if(literal.Not())
        builder.time_boundaries[key] = literal
        return literal

    unions: dict[tuple[int, ...], cp_model_helper.Literal] = {}

    def either(values: list[cp_model_helper.Literal]) -> cp_model_helper.Literal:
        key = tuple(sorted({value.index for value in values}))
        if key not in unions:
            result = model.new_bool_var(label + "_any")
            model.add_max_equality(result, values or [builder.true.Not()])
            unions[key] = result
        return unions[key]

    available, internal = [], []
    for start in candidates:
        before = [at_most(event.end, start) for event in events]
        after = [at_most(event.start, start + duration - 1).Not() for event in events]
        available.append(
            builder.both(
                *[
                    either([event.present.Not(), left, right])
                    for event, left, right in zip(events, before, after, strict=True)
                ]
            )
        )
        # Only real lesson ends can begin a break, not ends of empty slots.
        if start != candidates[0]:
            available[-1] = builder.both(
                available[-1],
                either(
                    [
                        builder.both(e.present, b, at_most(e.end, start - 1).Not())
                        for e, b in zip(events, before, strict=True)
                    ]
                ),
            )
        internal.append(
            builder.both(
                available[-1],
                either(
                    [
                        builder.both(e.present, b)
                        for e, b in zip(events, before, strict=True)
                    ]
                ),
                either(
                    [
                        builder.both(e.present, a)
                        for e, a in zip(events, after, strict=True)
                    ]
                ),
            )
        )
    order = sorted(
        range(len(candidates)),
        key=lambda i: lunch_distance(candidates[i] / 60, parameters),
    )
    # Prefer an internal break near midday, then the earliest external one.
    choices = [internal[i] for i in order] + available
    starts = [candidates[i] for i in order] + candidates
    selected = []
    previous = builder.true.Not()
    for choice in choices:
        selected.append(builder.both(choice, previous.Not()))
        previous = either([previous, choice])
    model.add_exactly_one(selected)
    start_variable = model.new_int_var_from_domain(
        cp_model.Domain.from_values(candidates), label
    )
    model.add(
        start_variable
        == sum(value * chosen for value, chosen in zip(starts, selected, strict=True))
    )
    return start_variable
