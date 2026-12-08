from collections.abc import Callable
from itertools import product
from math import lcm
from time import monotonic
from uuid import UUID

from bod_core.access.repository import AccessError

from .diagnostics import version_issues
from .generation_schemas import (
    MAX_ASSIGNMENTS,
    MAX_CYCLE_WEEKS,
    MAX_SEARCH_DEPTH,
    GenerationRequest,
    GenerationResult,
)
from .planning import fail, placement_issues, placement_state, validation_service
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
) -> tuple[str, GenerationResult | None, int, str]:
    started = monotonic()
    nodes = 0
    version = snapshot.one("timetable_versions", id=version_id)
    if version["status"] != "draft":
        fail(
            "version_not_draft",
            "Generátor pracuje pouze s návrhem.",
            timetable_version_id=str(version_id),
        )
    assignments = snapshot.rows(
        "teaching_assignments", teaching_plan_id=version["teaching_plan_id"]
    )
    all_ids = {a["id"] for a in assignments}
    requested = set(payload.teaching_assignment_ids) or all_ids
    if not requested <= all_ids:
        fail(
            "assignment_outside_plan",
            "Výběr obsahuje úvazek z jiného plánu.",
            teaching_assignment_ids=sorted(map(str, requested - all_ids)),
        )
    weeks = snapshot.rows(
        "teaching_cycle_weeks", teaching_plan_id=version["teaching_plan_id"]
    )
    if len(weeks) > MAX_CYCLE_WEEKS:
        fail(
            "cycle_week_limit",
            "Běh podporuje nejvýše osm typů týdnů.",
            teaching_plan_id=str(version["teaching_plan_id"]),
            maximum=MAX_CYCLE_WEEKS,
            actual=len(weeks),
        )
    loads = {
        (r["teaching_assignment_id"], r["cycle_week_id"]): r["periods"]
        for r in snapshot.rows("teaching_assignment_weeks")
    }
    from .cycles import mondays

    plan = snapshot.one("teaching_plans", id=version["teaching_plan_id"])
    year = snapshot.one("school_years", id=plan["school_year_id"])
    start, end = (
        version["valid_from"] or year["starts_on"],
        version["valid_to"] or year["ends_on"],
    )
    if not assignments or not weeks:
        fail(
            "generation_setup_missing",
            "Nejdřív doplň zadání a typy týdnů.",
            teaching_plan_id=str(plan["id"]),
            assignments_missing=not assignments,
            cycle_weeks_missing=not weeks,
        )
    if not year["starts_on"] <= start < end <= year["ends_on"]:
        fail(
            "generation_period_invalid",
            "Neplatné období rozvrhu.",
            timetable_version_id=str(version_id),
            school_year_id=str(year["id"]),
        )
    calendar = {
        r["week_starts_on"]
        for r in snapshot.rows(
            "teaching_plan_calendar_weeks", teaching_plan_id=plan["id"]
        )
    }
    missing_calendar = set(mondays(start, end)) - calendar
    if missing_calendar:
        fail(
            "calendar_incomplete",
            "Nejdřív doplň kalendář celého posuzovaného období.",
            teaching_plan_id=str(plan["id"]),
            week_starts_on=sorted(d.isoformat() for d in missing_calendar),
        )
    validator = validation_service(current, snapshot)
    for assignment in assignments:
        try:
            validator.user_role(assignment["teacher_id"], "teacher")
        except AccessError as error:
            fail(
                "teacher_invalid",
                "Učitel úvazku nemá platnou učitelskou roli.",
                teacher_id=str(assignment["teacher_id"]),
                teaching_assignment_id=str(assignment["id"]),
                underlying_reason=error.reason,
            )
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
            if not identities <= all_ids:
                fail(
                    "block_assignment_invalid",
                    "Blok odkazuje na zadání jiného plánu.",
                    block_ids=sorted(map(str, block_ids)),
                    cycle_week_id=str(week["id"]),
                )
            seen.update(identities)
            own = [by_id[i] for i in sorted(identities, key=str)]
            target_scopes = {(i, week["id"]) for i in identities}
            scopes.update(target_scopes)
            missing_loads = target_scopes - loads.keys()
            if missing_loads:
                fail(
                    "workload_missing",
                    "Nejdřív doplň dotace vybrané výuky.",
                    missing=[
                        {"teaching_assignment_id": str(a), "cycle_week_id": str(w)}
                        for a, w in sorted(missing_loads, key=str)
                    ],
                )
            required = {loads[s] for s in target_scopes}
            if len(required) != 1:
                fail(
                    "block_workload",
                    "Členové bloku musí mít stejné dotace.",
                    block_ids=sorted(map(str, block_ids)),
                    cycle_week_id=str(week["id"]),
                    teaching_assignment_ids=sorted(map(str, identities)),
                )
            length = lcm(*(a["consecutive_periods"] for a in own))
            count = next(iter(required))
            if count % length:
                fail(
                    "block_length",
                    "Dotace není násobkem požadované délky bloku.",
                    block_ids=sorted(map(str, block_ids)),
                    cycle_week_id=str(week["id"]),
                    teaching_assignment_ids=sorted(map(str, identities)),
                    required_periods=count,
                    consecutive_periods=length,
                )
            tasks.append((own, week["id"], length, count))
    selected_count = len({a for a, _week in scopes})
    if selected_count > MAX_ASSIGNMENTS:
        fail(
            "assignment_limit",
            "Výběr včetně členů bloků překračuje limit úvazků.",
            maximum=MAX_ASSIGNMENTS,
            actual=selected_count,
        )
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
    if not slots:
        fail(
            "time_grid_empty",
            "Nejdřív doplň zvonění.",
            time_grid_id=str(version["time_grid_id"]),
        )
    tasks.sort(
        key=lambda t: (
            sum(len(room_options[a["id"]]) for a in t[0]),
            -len(t[0]),
            -t[2],
            str(t[1]),
            str(t[0][0]["id"]),
        )
    )
    depth = len(scopes) + sum(loads[scope] for scope in scopes)
    if depth > MAX_SEARCH_DEPTH:
        fail(
            "search_depth_limit",
            "Rozděl generování na menší části.",
            maximum=MAX_SEARCH_DEPTH,
            actual=depth,
        )
    best: GenerationResult | None = None
    best_count = -1

    def check() -> None:
        if progress(nodes):
            raise SearchStopped("cancelled")
        if monotonic() - started >= payload.time_limit_seconds:
            raise SearchStopped("time_limit")
        if nodes >= payload.node_limit:
            raise SearchStopped("node_limit")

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
                    i.code in {"workload_mismatch", "workload_missing"}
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
                if best
                and best.complete
                and error.reason in {"time_limit", "node_limit"}
                else "timed_out"
                if error.reason in {"time_limit", "node_limit"}
                else error.reason
            ),
            best,
            nodes,
            error.reason,
        )
    finally:
        state.checkpoint = None
        snapshot.checkpoint = None
    if best and best.complete:
        return "succeeded", best, nodes, "complete"
    # hledani navazujicich bloku je omezene; jeho neuspech neni dukaz neproveditelnosti
    exhaustive = all(a["consecutive_periods"] == 1 for a in assignments) and all(
        room_options.values()
    )
    return (
        ("infeasible" if exhaustive else "failed"),
        best,
        nodes,
        ("search_exhausted" if exhaustive else "search_incomplete"),
    )
