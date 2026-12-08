from collections.abc import Callable
from itertools import product
from math import lcm
from time import monotonic
from uuid import UUID

from bod_core.access.repository import AccessError
from bod_core.domain.services import require

from .diagnostics import version_issues
from .generation_schemas import GenerationRequest, GenerationResult
from .planning import placement_issues, placement_state, validation_service
from .planning_schemas import AssignmentWeekPlacement, PlacementTerm, ScoreComponent
from .repository import PlanningSnapshot, resolved_lessons
from .room_selection import room_type_matches
from .services import TimetableService


class SearchStopped(Exception):
    def __init__(self, reason: str) -> None:
        self.reason = reason


def solve(
    current: TimetableService,
    snapshot: PlanningSnapshot,
    version_id: UUID,
    payload: GenerationRequest,
    progress: Callable[[int], bool],
) -> tuple[str, GenerationResult | None, int]:
    started = monotonic()
    nodes = 0
    version = snapshot.one("timetable_versions", id=version_id)
    require(version["status"] == "draft", "Generátor pracuje pouze s návrhem.")
    assignments = snapshot.rows(
        "teaching_assignments", teaching_plan_id=version["teaching_plan_id"]
    )
    require(len(assignments) <= 200, "Běh podporuje nejvýše 200 úvazků v plánu.")
    all_ids = {a["id"] for a in assignments}
    requested = set(payload.teaching_assignment_ids) or all_ids
    require(requested <= all_ids, "Výběr obsahuje úvazek z jiného plánu.")
    weeks = snapshot.rows(
        "teaching_cycle_weeks", teaching_plan_id=version["teaching_plan_id"]
    )
    require(len(weeks) <= 8, "Běh podporuje nejvýše osm typů týdnů.")
    loads = {
        (r["teaching_assignment_id"], r["cycle_week_id"]): r["periods"]
        for r in snapshot.rows("teaching_assignment_weeks")
    }
    require(
        all((a["id"], w["id"]) in loads for a in assignments for w in weeks),
        "Nejdřív doplň všechny dotace; nula označuje týden bez výuky.",
    )
    from .cycles import mondays

    plan = snapshot.one("teaching_plans", id=version["teaching_plan_id"])
    year = snapshot.one("school_years", id=plan["school_year_id"])
    start, end = (
        version["valid_from"] or year["starts_on"],
        version["valid_to"] or year["ends_on"],
    )
    require(bool(assignments) and bool(weeks), "Nejdřív doplň zadání a typy týdnů.")
    require(
        year["starts_on"] <= start < end <= year["ends_on"], "Neplatné období rozvrhu."
    )
    calendar = {
        r["week_starts_on"]
        for r in snapshot.rows(
            "teaching_plan_calendar_weeks", teaching_plan_id=plan["id"]
        )
    }
    require(
        not (set(mondays(start, end)) - calendar),
        "Nejdřív doplň kalendář celého posuzovaného období.",
    )
    validator = validation_service(current, snapshot)
    for assignment in assignments:
        validator.user_role(assignment["teacher_id"], "teacher")
    entries = snapshot.rows("timetable_entries", timetable_version_id=version_id)
    occurrences = {o["timetable_entry_id"] for o in snapshot.rows("lesson_occurrences")}
    members = snapshot.rows("teaching_block_members")
    tasks = []
    by_id = {a["id"]: a for a in assignments}
    scopes: set[tuple[UUID, UUID]] = set()
    for week in sorted(weeks, key=lambda w: str(w["id"])):
        seen: set[UUID] = set()
        for assignment in sorted(assignments, key=lambda a: str(a["id"])):
            if assignment["id"] in seen or assignment["id"] not in requested:
                continue
            identities = {assignment["id"]}
            block_ids = {
                m["block_id"]
                for m in members
                if m["teaching_assignment_id"] == assignment["id"]
                and m["cycle_week_id"] == week["id"]
            }
            identities.update(
                m["teaching_assignment_id"]
                for m in members
                if m["block_id"] in block_ids
            )
            seen.update(identities)
            own = [by_id[i] for i in sorted(identities, key=str)]
            target_scopes = {(i, week["id"]) for i in identities}
            scopes.update(target_scopes)
            required = {loads[s] for s in target_scopes}
            require(len(required) == 1, "Členové bloku musí mít stejné dotace.")
            length = lcm(*(a["consecutive_periods"] for a in own))
            count = next(iter(required))
            require(count % length == 0, "Dotace není násobkem požadované délky bloku.")
            tasks.append((own, week["id"], length, count))
    fixed = [
        e
        for e in entries
        if (e["teaching_assignment_id"], e["cycle_week_id"]) not in scopes
        or payload.mode == "fill"
        or e["is_locked"]
        or e["id"] in occurrences
    ]
    state = snapshot.with_entries(
        [
            e
            for e in snapshot.rows("timetable_entries")
            if e["timetable_version_id"] != version_id
        ]
        + fixed
    )
    slots = sorted(
        snapshot.rows("time_slots", time_grid_id=version["time_grid_id"]),
        key=lambda s: s["start_time"],
    )
    room_options = {
        a["id"]: [
            r
            for r in snapshot.rows("rooms")
            if r["is_active"] and room_type_matches(a, r)
        ]
        + ([{"id": None}] if a["required_room_type_code"] is None else [])
        for a in assignments
        if a["id"] in {scope[0] for scope in scopes}
    }
    require(bool(slots), "Nejdřív doplň zvonění.")
    tasks.sort(
        key=lambda t: (
            sum(len(room_options[a["id"]]) for a in t[0]),
            -len(t[0]),
            -t[2],
            str(t[1]),
            str(t[0][0]["id"]),
        )
    )
    require(
        len(scopes) + sum(loads[scope] for scope in scopes) <= 800,
        "Běh překračuje limit hloubky hledání; rozděl generování na menší části.",
    )
    best: GenerationResult | None = None
    best_count = -1

    def check() -> None:
        if (
            nodes >= payload.node_limit
            or monotonic() - started >= payload.time_limit_seconds
        ):
            raise SearchStopped("timed_out")
        if progress(nodes):
            raise SearchStopped("cancelled")

    def replacements_for(repo: PlanningSnapshot) -> list[AssignmentWeekPlacement]:
        return [
            AssignmentWeekPlacement(
                teaching_assignment_id=a,
                cycle_week_id=w,
                terms=[
                    PlacementTerm(
                        entry_id=e["id"],
                        day_of_week=e["day_of_week"],
                        time_slot_id=e["time_slot_id"],
                        room_id=e["room_id"],
                    )
                    for e in repo.rows(
                        "timetable_entries", timetable_version_id=version_id
                    )
                    if (e["teaching_assignment_id"], e["cycle_week_id"]) == (a, w)
                ],
            )
            for a, w in sorted(scopes, key=str)
        ]

    def result(repo: PlanningSnapshot, complete: bool) -> GenerationResult:
        issues = version_issues(validation_service(current, repo), version)
        before = {e["id"]: e for e in entries}
        after = {
            e["id"]: e
            for e in repo.rows("timetable_entries", timetable_version_id=version_id)
        }
        differences = [
            {"entry_id": str(i), "before": before.get(i), "after": after.get(i)}
            for i in sorted(before.keys() | after.keys(), key=str)
            if before.get(i) != after.get(i)
        ]
        return GenerationResult(
            replacements=replacements_for(repo),
            soft_penalty=sum(i.penalty for i in issues),
            score_breakdown=[
                ScoreComponent(
                    preference_id=i.preference_id,
                    code=i.code,
                    weight=i.preference_weight,
                    violation_units=i.violation_units,
                    penalty=i.penalty,
                    teaching_assignment_ids=i.teaching_assignment_ids,
                )
                for i in issues
                if i.penalty or i.preference_id
            ],
            issues=issues[:100],
            complete=complete,
            verification_complete=not any(
                i.code
                in {
                    "empty_group",
                    "group_composition_unknown",
                    "preference_invalid",
                    "room_missing",
                    "transfer_time_unknown",
                    "teacher_qualification_unknown",
                }
                or (i.code == "office_distance" and i.violation_units == 0)
                for i in issues
            ),
            checked_rules=[
                "workloads",
                "entry_locks",
                "synchronized_blocks",
                "consecutive_periods",
                "calendar",
                "temporal_memberships",
                "teacher_collisions",
                "room_collisions",
                "student_collisions",
                "unavailability",
                "room_type",
                "room_capacity",
                "recorded_transfer_times",
                "recorded_teacher_qualifications",
                "preferences",
                "existing_occurrences",
            ],
            unsupported_rules=[
                "unrecorded_transfer_routes",
                "unrecorded_teacher_qualifications",
                "score_optimality",
            ],
            differences=differences,
        )

    def visit(repo: PlanningSnapshot, index: int) -> bool:
        nonlocal nodes, best, best_count
        check()
        if index == len(tasks):
            issues = version_issues(validation_service(current, repo), version)
            if any(
                i.severity == "error"
                and not (
                    i.code == "workload_mismatch"
                    and not set(i.teaching_assignment_ids)
                    & {scope[0] for scope in scopes}
                )
                for i in issues
            ):
                return False
            candidate = result(repo, True)
            if (
                best is None
                or not best.complete
                or candidate.soft_penalty < best.soft_penalty
            ):
                best = candidate
            return payload.mode != "improve"
        own, week_id, length, required = tasks[index]
        current_entries = repo.rows(
            "timetable_entries", timetable_version_id=version_id
        )
        counts = [
            sum(
                e["teaching_assignment_id"] == a["id"] and e["cycle_week_id"] == week_id
                for e in current_entries
            )
            for a in own
        ]
        if any(c > required for c in counts):
            return False
        if all(c == required for c in counts):
            return visit(repo, index + 1)
        if any(not room_options[a["id"]] for a in own):
            return False
        retained = [
            e
            for e in current_entries
            if e["cycle_week_id"] == week_id
            and e["teaching_assignment_id"] in {a["id"] for a in own}
        ]
        retained_by_key = {
            (e["teaching_assignment_id"], e["day_of_week"], e["time_slot_id"]): e
            for e in retained
        }
        for day in range(1, 8):
            for offset in range(max(0, len(slots) - length + 1)):
                term_slots = slots[offset : offset + length]
                missing = {
                    a["id"]: [
                        s
                        for s in term_slots
                        if (a["id"], day, s["id"]) not in retained_by_key
                    ]
                    for a in own
                }
                if not any(missing.values()) or any(
                    count + len(missing[a["id"]]) > required
                    for a, count in zip(own, counts, strict=True)
                ):
                    continue
                segments = [
                    (a, term_slots[n : n + a["consecutive_periods"]])
                    for a in own
                    for n in range(0, length, a["consecutive_periods"])
                ]
                options = []
                for assignment, segment_slots in segments:
                    fixed_rooms = {
                        retained_by_key[(assignment["id"], day, s["id"])]["room_id"]
                        for s in segment_slots
                        if (assignment["id"], day, s["id"]) in retained_by_key
                    }
                    options.append(
                        [
                            r
                            for r in room_options[assignment["id"]]
                            if not fixed_rooms or fixed_rooms == {r["id"]}
                        ]
                    )
                for rooms in product(*options):
                    check()
                    nodes += 1
                    additions: dict[UUID, list[PlacementTerm]] = {
                        a["id"]: [] for a in own
                    }
                    for (assignment, segment_slots), room in zip(
                        segments, rooms, strict=True
                    ):
                        additions[assignment["id"]].extend(
                            PlacementTerm(
                                day_of_week=day,
                                time_slot_id=s["id"],
                                room_id=room["id"],
                            )
                            for s in segment_slots
                            if (assignment["id"], day, s["id"]) not in retained_by_key
                        )
                    replacements = [
                        AssignmentWeekPlacement(
                            teaching_assignment_id=a["id"],
                            cycle_week_id=week_id,
                            terms=[
                                PlacementTerm(
                                    entry_id=e["id"],
                                    day_of_week=e["day_of_week"],
                                    time_slot_id=e["time_slot_id"],
                                    room_id=e["room_id"],
                                )
                                for e in retained
                                if e["teaching_assignment_id"] == a["id"]
                            ]
                            + additions[a["id"]],
                        )
                        for a in own
                    ]
                    try:
                        proposed, affected = placement_state(
                            current, repo, version_id, replacements
                        )
                        issues = placement_issues(
                            current, proposed, version_id, replacements, affected
                        )
                    except AccessError:
                        continue
                    if any(
                        i.severity == "error"
                        and i.code
                        not in {
                            "consecutive_periods",
                            "consecutive_substitution",
                            "block_terms",
                            "block_substitution",
                        }
                        for i in issues
                    ):
                        continue
                    new_ids = {
                        e["id"]
                        for e in proposed.rows(
                            "timetable_entries", timetable_version_id=version_id
                        )
                        if e["id"] in affected
                        and e["day_of_week"] == day
                        and e["time_slot_id"] in {s["id"] for s in term_slots}
                    }
                    if not any(
                        r["timetable_entry_id"] in new_ids
                        for r in resolved_lessons(proposed, [version])
                    ):
                        continue
                    count = len(
                        proposed.rows(
                            "timetable_entries", timetable_version_id=version_id
                        )
                    )
                    if count > best_count and (best is None or not best.complete):
                        best = result(proposed, False)
                        best_count = count
                    if visit(proposed, index):
                        return True
        return False

    if payload.mode == "improve":
        baseline = version_issues(validation_service(current, snapshot), version)
        if not any(i.severity == "error" for i in baseline):
            best = result(snapshot, True)
    state.checkpoint = check
    snapshot.checkpoint = check
    try:
        visit(state, 0)
    except SearchStopped as error:
        return (
            (
                "succeeded"
                if best and best.complete and error.reason == "timed_out"
                else error.reason
            ),
            best,
            nodes,
        )
    finally:
        state.checkpoint = None
        snapshot.checkpoint = None
    if best and best.complete:
        return "succeeded", best, nodes
    # hledani navazujicich bloku je omezene; jeho neuspech neni dukaz neproveditelnosti
    exhaustive = all(a["consecutive_periods"] == 1 for a in assignments) and all(
        room_options.values()
    )
    return ("infeasible" if exhaustive else "failed"), best, nodes
