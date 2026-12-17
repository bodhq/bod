from collections import Counter, defaultdict
from time import monotonic
from typing import Any
from uuid import UUID

from ortools.graph.python import min_cost_flow  # type: ignore[import-untyped]

from .construction import Construction, Resource
from .objective import matches_assignment


def _match(rows: list[dict[str, Any]], options: list[dict[UUID, int]]) -> None:
    # kazda hodina potrebuje prave jednu mistnost, kazda mistnost pojme jednu hodinu
    flow = min_cost_flow.SimpleMinCostFlow()
    sink = len(rows)
    rooms: dict[UUID, int] = {}
    edges: list[tuple[int, int, UUID]] = []
    for lesson, choices in enumerate(options):
        flow.set_node_supply(lesson, 1)
        for room, saving in choices.items():
            if room not in rooms:
                rooms[room] = sink + 1 + len(rooms)
                flow.add_arc_with_capacity_and_unit_cost(rooms[room], sink, 1, 0)
            # pri shodnem poctu presunu zachovame maximum puvodnich uceben
            cost = -saving * (len(rows) + 1) + int(rows[lesson]["room_id"] != room)
            edge = flow.add_arc_with_capacity_and_unit_cost(
                lesson, rooms[room], 1, cost
            )
            edges.append((edge, lesson, room))
    flow.set_node_supply(sink, -len(rows))
    if flow.solve() == flow.OPTIMAL:
        for edge, lesson, room in edges:
            if flow.flow(edge):
                rows[lesson]["room_id"] = room


def match_rooms(
    state: Construction, entries: list[dict[str, Any]], deadline: float | None
) -> None:
    builder = state.builder
    fixed_ids = {row["id"] for row in builder.fixed}
    weights: Counter[str] = Counter()
    home = 0
    preferred = []
    for code, weight, params in state.preferences:
        if code == "minimize_transfers":
            for kind in ("teacher", "student"):
                if params["scope"] in {kind, "both"}:
                    weights[kind] += weight
        elif code == "prefer_home_room":
            home += weight
        elif code == "prefer_room":
            preferred.append((weight, params))
    if not (weights or home or preferred):
        return
    homes: dict[UUID, set[UUID]] = defaultdict(set)
    for row in builder.snapshot.rows("group_home_rooms"):
        homes[row["group_id"]].add(row["room_id"])
    periods = {(p.assignment["id"], p.week_id): p for p in builder.periods}
    savings: dict[tuple[UUID, UUID], Counter[UUID]] = {}
    for key, period in periods.items():
        assignment = period.assignment
        values = Counter({room: home for room in homes[assignment["group_id"]]})
        for weight, params in preferred:
            if matches_assignment(params, assignment):
                values[params["room_id"]] += weight
        savings[key] = values
    slots = {s["id"]: i for i, s in enumerate(builder.slots)}
    days: dict[tuple[UUID, int], dict[int, list[dict[str, Any]]]] = defaultdict(
        lambda: defaultdict(list)
    )
    for entry in entries:
        day = entry["cycle_week_id"], entry["day_of_week"]
        days[day][slots[entry["time_slot_id"]]].append(entry)

    for (week, weekday), lessons in days.items():
        # odkazy na sousedni hodiny zustavaji platne i po zmene mistnosti
        previous: dict[Resource, UUID] = {}
        before: dict[UUID, Counter[UUID]] = defaultdict(Counter)
        after: dict[UUID, Counter[UUID]] = defaultdict(Counter)
        by_id = {r["id"]: r for rows in lessons.values() for r in rows}
        candidates: dict[UUID, dict[UUID, int]] = {}
        for slot, rows in sorted(lessons.items()):
            builder.checkpoint()
            for row in rows:
                key = row["teaching_assignment_id"], week
                period = periods[key]
                assignment = period.assignment
                identity = row["id"]
                people: list[Resource] = [("teacher", assignment["teacher_id"])]
                people.extend(
                    ("student", student) for student in builder.stable_students[key]
                )
                for person in people:
                    if person in previous:
                        other = previous[person]
                        before[identity][other] += weights[person[0]]
                        after[other][identity] += weights[person[0]]
                    previous[person] = identity
                # delsi cviceni drzi puvodni mistnost po celou dobu bloku
                if identity in fixed_ids or assignment["consecutive_periods"] > 1:
                    candidates[identity] = {row["room_id"]: 0}
                    continue
                candidates[identity] = {
                    room: savings[key][room]
                    for index in builder.room_domains[period.room.index]
                    if (room := builder.room_ids[index]) is not None
                    and builder.rooms[room]["capacity"]
                    >= state.sizes[assignment["group_id"], week]
                    and not state.unavailable[week, weekday, ("room", room)]
                    & (1 << slot)
                }

        # prvni pruchod spoji navazujici hodiny. zpetny a zaverecny pruchod
        # uz porovnavaji oba sousedy, aby usetreny presun nevznikl o hodinu dal
        for turn in range(3 if weights else 1):
            for slot in sorted(lessons, reverse=turn == 1):
                builder.checkpoint()
                if deadline is not None and monotonic() >= deadline:
                    return
                options = []
                for row in lessons[slot]:
                    identity = row["id"]
                    choices = candidates[identity].copy()
                    links = [before[identity]]
                    if turn:
                        links.append(after[identity])
                    for neighbors in links:
                        for other, benefit in neighbors.items():
                            room = by_id[other]["room_id"]
                            if room in choices:
                                choices[room] += benefit
                    options.append(choices)
                _match(lessons[slot], options)
