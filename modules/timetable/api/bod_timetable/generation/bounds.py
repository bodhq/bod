from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import date
from functools import cache
from typing import Any
from uuid import UUID

from ..preferences import late_end_units
from .model import Period, TimetableModel, seconds
from .objective import preference_rules

Subject = tuple[UUID, UUID]
Person = tuple[str, UUID]
Lunch = tuple[int, int, int] | None


def _late_costs(
    builder: TimetableModel,
    weekdays: dict[int, list[date]],
    params: dict[str, Any],
    lunches: tuple[Lunch, ...],
) -> list[int]:
    # pri posunu obeda pribude volna hodina pouze na konci vyucovaci hodiny
    # povolime i zacatky mimo domenu, tim muzeme mez jen oslabit
    times = [(seconds(s["start_time"]), seconds(s["end_time"])) for s in builder.slots]
    costs = [0]
    for (day, dates), lunch in zip(weekdays.items(), lunches, strict=True):
        starts = [0]
        duration = 0
        if lunch:
            earliest, latest, duration = lunch
            starts = [earliest, *(end for _, end in times if earliest <= end <= latest)]
        daily = [0]
        for start in starts:
            count = 0
            for slot, (left, right) in zip(builder.slots, times, strict=True):
                if left < start + duration and right > start:
                    continue
                count += 1
                value = len(dates) * late_end_units(params, day, slot["end_time"])
                if count == len(daily):
                    daily.append(value)
                else:
                    daily[count] = min(daily[count], value)
        # minimum pro kazdou tydenni dotaci bez omezeni ostatnich osob a uceben
        costs = [
            min(
                costs[n - i] + daily[i]
                for i in range(max(0, n - len(costs) + 1), min(n + 1, len(daily)))
            )
            for n in range(len(costs) + len(daily) - 1)
        ]
    return costs


def _late_bound(
    builder: TimetableModel,
    weekdays: dict[int, list[date]],
    people: dict[Person, list[Period]],
    params: dict[str, Any],
) -> int:
    @cache
    def costs(lunches: tuple[Lunch, ...]) -> list[int]:
        return _late_costs(builder, weekdays, params, lunches)

    enrolled = {row["student_id"] for row in builder.snapshot.rows("class_enrollments")}

    def lunch(person: Person, day: date) -> Lunch:
        _, identity = person
        if ("teacher", identity) in people and identity in enrolled:
            return None
        # jeden povinny obed omezuje stejne pozice i pri dalsich opakovanich cyklu
        intervals = builder.lunch_intervals.get((identity, day))
        if not intervals:
            return None
        start, duration = intervals[0]
        domain = tuple(start.proto.domain)
        return domain[0], domain[-1], duration

    total = 0
    for person, periods in people.items():
        if params["scope"] in {"both", person[0]}:
            values = costs(tuple(lunch(person, days[0]) for days in weekdays.values()))
            if len(periods) < len(values):
                total += values[len(periods)]
    return total


@dataclass(frozen=True)
class _Visits:
    rooms: frozenset[int]
    positions: tuple[int, ...]
    count: int


@dataclass
class _Itinerary:
    # zakladni navstevy disjunktnich mnozin a dalsi vyuka se stejnym rozvrhem
    anchors: dict[_Visits, tuple[int, ...]]
    others: dict[_Visits, tuple[int, ...]]
    home: list[int]
    home_rooms: set[int]


def _paired_visits(left: _Itinerary, right: _Itinerary) -> int:
    # pro kazdou shodnou sadu pozic lze vybrat stejne zastupce jednotlivych dnu
    # pri soubezne vyuce maji obe skupiny ruzne ucebny. spolecna hodina se
    # proto muze shodovat nejvyse s jednou z nich
    candidates: list[tuple[int, frozenset[int]]] = []
    home_rooms = left.home_rooms | right.home_rooms
    for target, variables in left.others.items():
        other = right.others.get(target)
        if other is None or not target.rooms.isdisjoint(home_rooms):
            continue
        overlap = [a for a in left.anchors if not target.rooms.isdisjoint(a.rooms)]
        if other != variables:
            # pri rozdeleni tridy nemohou oba zaci zustat ve stejne spolecne
            # mistnosti. dve ruzne zakladni mistnosti uz by stacit mohly
            if not (
                len(overlap) == 1
                and left.anchors[overlap[0]] == right.anchors[overlap[0]]
                and set(variables).isdisjoint(other)
            ):
                continue
            additional = target.count
        else:
            covered = sum(
                anchor.count
                for anchor in overlap
                if not set(left.anchors[anchor]).isdisjoint(right.anchors[anchor])
            )
            additional = target.count - covered
        if additional > 0:
            # sdilena navsteva smi pokryt vice predmetu jen jednou. zahrneme
            # i vsechny zakladni mnoziny, ktere mohou danou navstevu nahradit
            support = target.rooms.union(*(anchor.rooms for anchor in overlap))
            candidates.append((additional, support))

    # disjunktni mnoziny mistnosti vyzaduji ruzne navstevy i ve stejnem dni
    # zacneme nejvetsim prispevkem, prekryvajici se odhady nikdy nescitame
    extra = 0
    used: set[int] = set()
    for count, rooms in sorted(candidates, key=lambda item: (-item[0], len(item[1]))):
        if used.isdisjoint(rooms):
            extra += count
            used.update(rooms)
    return extra


def _eligible_rooms(
    builder: TimetableModel, periods: list[Period], days: dict[int, list[date]]
) -> dict[int, frozenset[int]]:
    # stejny termin a ucebna musi vyhovet vsem opakovanim zvoleneho dne
    # z casove obsazenosti pouzijeme jen prokazane zakazy, ostatni vyuku ignorujeme
    slots = [(seconds(s["start_time"]), seconds(s["end_time"])) for s in builder.slots]
    blocked: dict[tuple[int, int], set[int]] = defaultdict(set)
    for weekday, dates in days.items():
        for day in dates:
            for kind, room_id, start, end in builder.absences.get(day, []):
                if kind == "room_unavailability" and room_id in builder.room_index:
                    blocked[weekday, builder.room_index[room_id]].update(
                        i
                        for i, (left, right) in enumerate(slots)
                        if left < end and start < right
                    )
    capacity = {
        builder.room_index[k]: room["capacity"] for k, room in builder.rooms.items()
    }

    @cache
    def needs(group: UUID) -> dict[int, int]:
        return {
            weekday: max(len(builder.roster.students(group, day)) for day in dates)
            for weekday, dates in days.items()
        }

    @cache
    def possible(group: UUID, rooms: tuple[int, ...]) -> frozenset[int]:
        return frozenset(
            room
            for room in rooms
            if room
            and any(
                capacity[room] >= size
                and len(blocked.get((weekday, room), ())) < len(slots)
                for weekday, size in needs(group).items()
            )
        )

    return {
        p.room.index: possible(
            p.assignment["group_id"], tuple(builder.room_domains[p.room.index])
        )
        for p in periods
    }


def _transfer_bound(
    domains: dict[int, frozenset[int]],
    days: int,
    people: dict[Person, list[Period]],
    weights: Counter[str],
    spread: int,
    limit: int,
    homes: dict[UUID, set[int]],
    home_weight: int,
) -> int:
    # v jednom dni vyzaduje k disjunktnich mnozin uceben aspon k - 1 presunu
    # delsi blok muze zvysit denni limit i ostatnim hodinam tehoz predmetu
    limits: dict[Subject, int] = {}
    for periods in people.values():
        for period in periods:
            a = period.assignment
            key = a["group_id"], a["subject_id"]
            limits[key] = max(limits.get(key, limit), a["consecutive_periods"])

    spent: Counter[Subject] = Counter()
    spent_home: Counter[int] = Counter()
    pairs: dict[frozenset[_Visits], list[_Itinerary]] = defaultdict(list)
    total = 0
    for (kind, _), periods in people.items():
        weight = weights[kind]
        if not weight:
            continue
        required: dict[tuple[Subject, frozenset[int]], list[Period]] = defaultdict(list)
        for period in periods:
            rooms = domains[period.room.index]
            if rooms:
                subject = period.assignment["group_id"], period.assignment["subject_id"]
                required[subject, rooms].append(period)
        visits = 0
        used: set[int] = set()
        charged: set[Subject] = set()
        route = _Itinerary({}, {}, [], set())
        for (subject, rooms), rows in sorted(
            required.items(), key=lambda item: (len(item[0][1]), -len(item[1]))
        ):
            anchor = used.isdisjoint(rooms)
            count = 1
            # kazdy chybejici den znamena nejmene jednu hodinu nad limit
            # vahu pravidla lze rozdelit mezi osoby jen jednou za predmet
            if (
                len(rows) > limits[subject]
                and subject not in charged
                and spent[subject] + weight <= spread
            ):
                count += (len(rows) - 1) // limits[subject]
                charged.add(subject)
            if anchor:
                used.update(rooms)
                visits += count
            if kind == "student":
                target = route.anchors if anchor else route.others
                key_visits = _Visits(
                    rooms, tuple(p.position.index for p in rows), count
                )
                target[key_visits] = tuple(p.room.index for p in rows)
        if visits < days:
            continue
        total += weight * (visits - days)
        spent.update({subject: weight for subject in charged})
        if kind == "student":
            # kmenova ucebna mimo zakladni mnoziny prida dalsi navstevu
            # jinak hodina nese cenu za vyuku mimo kmenovou ucebnu
            for period in periods:
                home = homes[period.assignment["group_id"]]
                if (
                    home
                    and used.isdisjoint(home)
                    and not home.isdisjoint(domains[period.room.index])
                ):
                    route.home.append(period.slot.index)
                    route.home_rooms.update(home)
            pairs[frozenset(route.anchors)].append(route)

    for routes in pairs.values():
        # propojime rozdilne skupiny, pokud maji soubezny rozvrh
        routes.sort(key=lambda route: tuple(route.anchors.values()))
        for i in range((len(routes) + 1) // 2):
            first = routes[i]
            second = routes[-1 - i] if 2 * i + 1 < len(routes) else None
            extra = _paired_visits(first, second) if second else 0
            total += extra * weights["student"]
            # spolecna hodina v kmenove ucebne muze uz byt zapoctena za dvojici
            # pro jeden dalsi presun staci jedna osoba, cenu hodiny nelze pouzit dvakrat
            for route in [first] if extra or second is None else [first, second]:
                available = weights["student"]
                for slot in route.home:
                    amount = min(available, home_weight - spent_home[slot])
                    total += amount
                    spent_home[slot] += amount
                    available -= amount
                    if not available:
                        break
    return total


def weekly_lower_bound(builder: TimetableModel) -> int:
    # pouze pravidelne hodiny po zajisteni uceben, bez nahrad a vyjimek
    if not builder.regular_calendar or not builder.costs:
        return 0
    transfers: Counter[str] = Counter()
    late = []
    home_weight = spread = 0
    limit = 1
    for code, weight, params in preference_rules(builder):
        if code == "minimize_transfers":
            for kind in ("student", "teacher"):
                if params["scope"] in {"both", kind}:
                    transfers[kind] += weight
        elif code == "spread_subjects" and weight > spread:
            spread, limit = weight, params["max_periods_per_day"]
        elif code == "prefer_home_room":
            home_weight += weight
        elif code == "avoid_late_ends":
            late.append((weight, params))

    homes: dict[UUID, set[int]] = defaultdict(set)
    for home in builder.snapshot.rows("group_home_rooms"):
        homes[home["group_id"]].add(builder.room_index[home["room_id"]])
    weeks: dict[UUID, list[Period]] = defaultdict(list)
    for period in builder.periods:
        weeks[period.week_id].append(period)
    total = 0
    for week, periods in weeks.items():
        builder.checkpoint()
        days = {day: builder.dates[week, day] for day in periods[0].weekdays}
        # cena se scita po dnech, i v nekompletnich kalendarnich tydnech
        repeats = min(map(len, days.values()))
        people: dict[Person, list[Period]] = defaultdict(list)
        domains = _eligible_rooms(builder, periods, days)
        weekly = 0
        for period in periods:
            assignment = period.assignment
            people["teacher", assignment["teacher_id"]].append(period)
            for student in builder.stable_students[assignment["id"], week]:
                people["student", student].append(period)
            home_rooms = homes[assignment["group_id"]]
            if home_rooms and home_rooms.isdisjoint(domains[period.room.index]):
                weekly += home_weight
        if transfers:
            weekly += _transfer_bound(
                domains, len(days), people, transfers, spread, limit, homes, home_weight
            )
        total += weekly * repeats
        for weight, params in late:
            total += weight * _late_bound(builder, days, people, params)
    return total
