from collections import Counter, defaultdict
from itertools import combinations, pairwise
from time import monotonic
from typing import Any
from uuid import UUID

from .construction import Construction, Resource


def _transfers(lessons: list[dict[str, Any]], order: dict[int, int]) -> int:
    return sum(
        lessons[a]["room_id"] != lessons[b]["room_id"]
        for a, b in pairwise(order[s] for s in sorted(order))
    )


def exchange_linked(
    state: Construction,
    entries: list[dict[str, Any]],
    deadline: float | None,
) -> None:
    # pro dvojici casu presouvame vzdy celou propojenou sadu hodin.
    # stejne obsazeni zaku zachova jejich obedy, okna i denni dotace.
    builder = state.builder
    weights: Counter[str] = Counter()
    for code, weight, params in state.preferences:
        if code in {"teacher_time", "teaching_time"}:
            return
        if code == "minimize_transfers":
            for kind in ("teacher", "student"):
                if params["scope"] in {kind, "both"}:
                    weights[kind] += weight
    if not weights:
        return
    slots = {s["id"]: i for i, s in enumerate(builder.slots)}
    periods = {(p.assignment["id"], p.week_id): p for p in builder.periods}
    fixed_ids = {e["id"] for e in builder.fixed}
    fixed = {
        (p.assignment["id"], b.week)
        for b in state.blocks
        if b.length > 1
        for p in b.periods
    }
    parallel = {
        (p.assignment["id"], block.week): block.family[1][0]
        for block in state.blocks
        if block.length == 1 and len(block.periods) > 1
        for p in block.periods
    }
    days: dict[tuple[UUID, int], list[dict[str, Any]]] = defaultdict(list)
    for row in entries:
        days[row["cycle_week_id"], row["day_of_week"]].append(row)
    for (week, day), lessons in days.items():
        builder.checkpoint()
        if deadline is not None and monotonic() >= deadline:
            return
        agenda: dict[Resource, dict[int, int]] = defaultdict(dict)
        resources: list[list[Resource]] = []
        locked: set[int] = set()
        for i, row in enumerate(lessons):
            key = row["teaching_assignment_id"], week
            a = periods[key].assignment
            group = a["group_id"]
            members = state.members[group, week]
            if (
                row["id"] in fixed_ids
                or key in fixed
                or not members
                or members != builder.stable_students[key]
            ):
                locked.add(i)
            own: list[Resource] = [
                ("teacher", a["teacher_id"]),
                ("room", row["room_id"]),
                ("group", group),
            ]
            own.extend(("student", student) for student in members)
            resources.append(own)
            for resource in own:
                agenda[resource][slots[row["time_slot_id"]]] = i

        # zaci se shodnym prubehem dne maji pri kazde vymene stejnou cestu
        representatives: dict[tuple[int, ...], Resource] = {}
        sizes: Counter[Resource] = Counter()
        for person, sequence in agenda.items():
            if person[0] == "student":
                representative = representatives.setdefault(
                    tuple(sequence.values()), person
                )
                sizes[representative] += 1
        resources = [
            [r for r in group if r[0] != "student" or r in sizes] for group in resources
        ]
        # clenove soubehu musi menit pozici spolecne i bez sdilenych zdroju
        partners: dict[tuple[UUID, int], list[int]] = defaultdict(list)
        linked: dict[int, list[int]] = {}
        for i, row in enumerate(lessons):
            family = parallel.get((row["teaching_assignment_id"], week))
            if family is not None:
                group_slots = partners[family, slots[row["time_slot_id"]]]
                group_slots.append(i)
                linked[i] = group_slots
        for left, right in combinations(range(len(slots)), 2):
            builder.checkpoint()
            if deadline is not None and monotonic() >= deadline:
                return
            seen: set[int] = set()
            for i, row in enumerate(lessons):
                if slots[row["time_slot_id"]] != left or i in seen:
                    continue
                stack = [i]
                affected: set[Resource] = set()
                valid = True
                while stack:
                    j = stack.pop()
                    if j in seen:
                        continue
                    seen.add(j)
                    if j in linked:
                        stack.extend(linked[j])
                    valid &= j not in locked
                    for resource in resources[j]:
                        if resource in affected:
                            continue
                        affected.add(resource)
                        schedule = agenda[resource]
                        for slot in (left, right):
                            if slot in schedule:
                                stack.append(schedule[slot])
                            elif resource[0] == "student" or (
                                state.unavailable.get((week, day, resource), 0)
                                & (1 << slot)
                            ):
                                valid = False
                if not valid:
                    continue
                delta = 0
                updates = {}
                for resource in affected:
                    old = agenda[resource]
                    new = old.copy()
                    for source, target in ((left, right), (right, left)):
                        if source in old:
                            new[target] = old[source]
                        else:
                            new.pop(target, None)
                    if resource[0] == "teacher" and old.keys() != new.keys():
                        mask = sum(1 << s for s in old)
                        after = state.day_cost(
                            resource, week, day, mask ^ (1 << left) ^ (1 << right)
                        )
                        if after is None:
                            valid = False
                            break
                        delta += after - (
                            state.day_cost(resource, week, day, mask) or 0
                        )
                    if weight := weights[resource[0]]:
                        delta += (
                            weight
                            * sizes.get(resource, 1)
                            * (_transfers(lessons, new) - _transfers(lessons, old))
                        )
                    updates[resource] = new
                if valid and delta < 0:
                    agenda.update(updates)
                    for resource, order in updates.items():
                        if resource[0] == "room":
                            for slot in (left, right):
                                if slot in order:
                                    lessons[order[slot]]["time_slot_id"] = (
                                        builder.slots[slot]["id"]
                                    )
