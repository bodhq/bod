from dataclasses import dataclass
from typing import TYPE_CHECKING

from ortools.sat.python import cp_model_helper

if TYPE_CHECKING:
    from .model import Event, TimetableModel


def room_components(domains: list[list[int]]) -> dict[int, int]:
    parents = {room: room for domain in domains for room in domain if room != 0}

    def root(room: int) -> int:
        while parents[room] != room:
            parents[room] = parents[parents[room]]
            room = parents[room]
        return room

    for domain in {tuple(values) for values in domains}:
        rooms = [room for room in domain if room != 0]
        if rooms:
            for room in rooms[1:]:
                parents[root(room)] = root(rooms[0])
    return {room: root(room) for room in parents}


@dataclass
class ResourceSlots:
    occupied: list[cp_model_helper.Literal]
    presences: list[list[tuple["Event", cp_model_helper.Literal]]]
    changes: list[cp_model_helper.Literal] | None = None


def resource_slots(
    builder: "TimetableModel", rows: list["Event"]
) -> ResourceSlots | None:
    from .model import seconds

    key = tuple(sorted(event.key for event in rows))
    if key in builder.resource_sequences:
        return builder.resource_sequences[key]
    slots = builder.slots
    fixed_slots: dict[str, int] = {}
    aligned = all(
        left["end_time"] <= right["start_time"]
        for left, right in zip(slots, slots[1:], strict=False)
    )
    for event in rows:
        if event.period is not None:
            continue
        index = next(
            (
                i
                for i, slot in enumerate(slots)
                if event.start == seconds(slot["start_time"])
                and event.end == seconds(slot["end_time"])
            ),
            None,
        )
        if index is None:
            aligned = False
            break
        fixed_slots[event.key] = index
    if not aligned:
        builder.resource_sequences[key] = None
        return None

    presences: list[list[tuple[Event, cp_model_helper.Literal]]] = []
    occupied: list[cp_model_helper.Literal] = []
    for index in range(len(slots)):
        own = []
        for event in rows:
            if event.period is not None:
                present = builder.both(
                    event.present, builder.equal(event.period.slot, index)
                )
            elif fixed_slots[event.key] == index:
                present = event.present
            else:
                continue
            own.append((event, present))
        active = builder.model.new_bool_var(
            f"resource_slot_{len(builder.resource_sequences)}_{index}"
        )
        if all(event.period is not None for event, _ in own):
            # pohybliva vyuka stejne osoby se uz nesmi prekryvat
            # primo vyjadrime i neobsazenou pozici pro silnejsi propagaci
            builder.model.add_exactly_one([p for _, p in own] + [active.Not()])
        else:
            # pevne zaznamy mohou obsahovat zdedenou vzajemnou kolizi
            builder.model.add_max_equality(
                active, [p for _, p in own] or [builder.true.Not()]
            )
        presences.append(own)
        occupied.append(active)
    result = ResourceSlots(occupied, presences)
    builder.resource_sequences[key] = result
    return result


def compile_slot_transfers(
    builder: "TimetableModel", sequence: ResourceSlots, weight: int
) -> None:
    if sequence.changes is None:
        model = builder.model
        maximum_room = len(builder.room_ids) - 1
        previous = model.new_constant(-1)
        label = f"slot_transfer_{len(builder.costs)}"
        sequence.changes = []
        # prazdne hodiny zachovavaji posledni mistnost
        # vyuka bez ucebny ji nahradi nulou
        for index, occupied in enumerate(sequence.occupied):
            room = model.new_int_var(-1, maximum_room, f"{label}_{index}_room")
            for event, present in sequence.presences[index]:
                model.add(room == event.room).only_enforce_if(present)
            model.add(room == -1).only_enforce_if(occupied.Not())
            different = model.new_bool_var(f"{label}_{index}_different")
            model.add(room != previous).only_enforce_if(different)
            model.add(room == previous).only_enforce_if(different.Not())
            sequence.changes.append(
                builder.both(
                    occupied,
                    different,
                    builder.equal(previous, -1).Not(),
                    builder.equal(previous, 0).Not(),
                    builder.equal(room, 0).Not(),
                )
            )
            last = model.new_int_var(-1, maximum_room, f"{label}_{index}_last")
            model.add(last == room).only_enforce_if(occupied)
            model.add(last == previous).only_enforce_if(occupied.Not())
            previous = last
    builder.costs.extend(change * weight for change in sequence.changes)
