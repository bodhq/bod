from collections import Counter, defaultdict
from collections.abc import Callable
from math import ceil, isfinite, lcm
from time import monotonic
from typing import Any, Literal
from uuid import UUID

from bod_core.access.repository import AccessError
from bod_school.repository import RosterSnapshot
from ortools.sat.python import cp_model

from ..analysis.schemas import CALCULATION_VERSION
from ..checks import TimetableIssue, compact_student_issues
from ..diagnostics import version_issues
from ..planning import fail, placement_issues, validation_service
from ..planning_schemas import AssignmentWeekPlacement, PlacementTerm, ScoreComponent
from ..repository import PlanningSnapshot
from ..room_selection import (
    requires_room,
    room_equipment_matches,
    room_type_matches,
    roster_boundaries,
    suitable_rooms,
)
from ..service import TimetableService
from .bounds import weekly_lower_bound
from .construction import construct
from .effort import improvement_effort
from .model import TimetableModel
from .refinement import refine
from .schemas import (
    MAX_ASSIGNMENTS,
    MAX_CYCLE_WEEKS,
    GenerationPhase,
    GenerationRequest,
    GenerationResult,
    GenerationSearchStatistics,
)
from .search import controlled_search, improve_neighborhoods, solver_workers

SearchPhase = Literal["feasibility", "seed", "optimization"]


class SearchStopped(Exception):
    def __init__(self, reason: str) -> None:
        self.reason = reason


def solve(
    current: TimetableService,
    snapshot: PlanningSnapshot,
    version_id: UUID,
    payload: GenerationRequest,
    progress: Callable[[int], bool],
    on_solution: Callable[[GenerationResult, int], None] | None = None,
    initial: PlanningSnapshot | None = None,
    search_seed: int = 0,
    *,
    on_phase: Callable[[GenerationPhase, int], None] | None = None,
) -> tuple[str, GenerationResult | None, int, str]:
    started = monotonic()
    nodes = 0

    def report_phase(phase: GenerationPhase, cycle: int = 0) -> None:
        if on_phase is not None:
            on_phase(phase, cycle)

    report_phase("preparing")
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
    from ..cycles import mondays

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
            block_ids: set[UUID] = set()
            while True:
                previous_count = len(identities)
                block_ids.update(
                    m["block_id"]
                    for m in members
                    if m["teaching_assignment_id"] in identities
                    and m["cycle_week_id"] == week["id"]
                )
                identities.update(
                    m["teaching_assignment_id"]
                    for m in members
                    if m["block_id"] in block_ids and m["cycle_week_id"] == week["id"]
                )
                if len(identities) == previous_count:
                    break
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
    slots = sorted(
        snapshot.rows("time_slots", time_grid_id=version["time_grid_id"]),
        key=lambda s: s["start_time"],
    )
    room_options: dict[UUID, list[dict[str, Any]]] = {}
    rooms = snapshot.rows("rooms")
    selected_ids = {scope[0] for scope in scopes}
    roster = RosterSnapshot(snapshot)
    boundaries = roster_boundaries(snapshot, start, end)
    sizes: dict[UUID, int] = {}
    for assignment in assignments:
        if assignment["id"] not in selected_ids:
            continue
        group = assignment["group_id"]
        if group not in sizes:
            sizes[group] = max(len(roster.students(group, day)) for day in boundaries)
        preferred = suitable_rooms(assignment, rooms, sizes[group], repo=snapshot)
        preferred_ids = {room["id"] for room in preferred}
        # mensi mistnost muze vyhovet po zmene clenstvi, neodstranujeme ji z domeny
        room_options[assignment["id"]] = (
            preferred
            + [
                room
                for room in rooms
                if room["id"] not in preferred_ids
                and room["is_active"]
                and room_type_matches(assignment, room)
                and room_equipment_matches(snapshot, assignment, room)
            ]
            + ([{"id": None}] if not requires_room(assignment) else [])
        )
    if not slots:
        fail(
            "time_grid_empty",
            "Nejdřív doplň zvonění.",
            time_grid_id=str(version["time_grid_id"]),
        )
    tasks.sort(
        key=lambda t: (
            min(len(room_options[a["id"]]) for a in t[0]),
            -len(t[0]),
            -t[2],
            -ceil(t[3] / t[2]),
            str(t[1]),
            str(t[0][0]["id"]),
        )
    )
    best: GenerationResult | None = None
    best_native: float | None = None
    best_missing_rooms: int | None = None
    best_entries: list[dict[str, Any]] | None = None
    verified_model: TimetableModel | None = None
    verified_decisions: dict[int, int] | None = None
    verified_is_best = False

    def check() -> None:
        if progress(nodes):
            raise SearchStopped("cancelled")
        if (
            payload.time_limit_seconds is not None
            and monotonic() - started >= payload.time_limit_seconds
        ):
            raise SearchStopped("time_limit")
        if payload.node_limit is not None and nodes >= payload.node_limit:
            raise SearchStopped("node_limit")

    def record_nodes(additional: int) -> None:
        nonlocal nodes
        nodes += additional

    def replacements_for(repo: PlanningSnapshot) -> list[AssignmentWeekPlacement]:
        terms: dict[tuple[UUID, UUID], list[PlacementTerm]] = defaultdict(list)
        for entry in repo.rows("timetable_entries", timetable_version_id=version_id):
            scope = (entry["teaching_assignment_id"], entry["cycle_week_id"])
            if scope in scopes:
                terms[scope].append(
                    PlacementTerm(
                        entry_id=entry["id"],
                        day_of_week=entry["day_of_week"],
                        time_slot_id=entry["time_slot_id"],
                        room_id=entry["room_id"],
                    )
                )
        return [
            AssignmentWeekPlacement(
                teaching_assignment_id=a, cycle_week_id=w, terms=terms[(a, w)]
            )
            for a, w in sorted(scopes, key=str)
        ]

    def same_placement(
        previous: list[dict[str, Any]], candidate: list[dict[str, Any]]
    ) -> bool:
        # id novych hodin se pri prevodu z modelu meni, ulozena id musi souhlasit
        persisted = {entry["id"] for entry in entries}

        def key(entry: dict[str, Any]) -> tuple[Any, ...]:
            return (
                entry["id"] if entry["id"] in persisted else None,
                entry["timetable_version_id"],
                entry["teaching_assignment_id"],
                entry["cycle_week_id"],
                entry["day_of_week"],
                entry["time_slot_id"],
                entry["room_id"],
                entry["is_locked"],
            )

        return Counter(map(key, previous)) == Counter(map(key, candidate))

    def with_candidate(rows: list[dict[str, Any]]) -> PlanningSnapshot:
        others = [
            entry
            for entry in snapshot.rows("timetable_entries")
            if entry["timetable_version_id"] != version_id
        ]
        return snapshot.with_entries(others + rows)

    verification_seconds = 0.0

    def validated_findings(
        repo: PlanningSnapshot,
    ) -> tuple[list[TimetableIssue], list[TimetableIssue]]:
        nonlocal verification_seconds
        verifying = monotonic()
        findings = version_issues(validation_service(current, repo), version)
        replacements = replacements_for(repo)
        affected = {
            e["id"]
            for e in repo.rows("timetable_entries", timetable_version_id=version_id)
            if (e["teaching_assignment_id"], e["cycle_week_id"]) in scopes
        }
        issues = placement_issues(
            current,
            repo,
            version_id,
            replacements,
            affected,
            version_findings=findings,
        )
        hard = [
            i
            for i in [*findings, *issues]
            if i.severity == "error"
            and not (
                i.code in {"workload_mismatch", "workload_missing"}
                and not set(i.teaching_assignment_ids) & {scope[0] for scope in scopes}
            )
        ]
        verification_seconds = monotonic() - verifying
        return findings, hard

    def result(
        repo: PlanningSnapshot,
        complete: bool,
        issues: list[TimetableIssue] | None = None,
    ) -> GenerationResult:
        if issues is None:
            issues = version_issues(validation_service(current, repo), version)
        issues = compact_student_issues(issues)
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
            calculation_version=CALCULATION_VERSION,
            replacements=replacements_for(repo),
            placed_periods=sum(
                (entry["teaching_assignment_id"], entry["cycle_week_id"]) in scopes
                for entry in after.values()
            ),
            required_periods=sum(loads[scope] for scope in scopes),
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
            issues=issues,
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
                *(
                    ["lunch_break"]
                    if any(
                        rule["weight"] > 0
                        for rule in repo.rows(
                            "timetable_preferences",
                            timetable_version_id=version_id,
                            code="lunch_break",
                        )
                    )
                    else []
                ),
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

    stopped: str | None = None
    complete_search = False
    fixed_missing_rooms = sum(
        e["room_id"] is None
        for e in fixed
        if (e["teaching_assignment_id"], e["cycle_week_id"]) not in scopes
    )

    weekly_bound = 0

    def fix_room_coverage(model: TimetableModel) -> None:
        nonlocal weekly_bound
        if best_missing_rooms is not None:
            model.model.add(
                sum(model.coverage_costs) == best_missing_rooms - fixed_missing_rooms
            )
            objective = model.model.proto.objective
            if (
                best_missing_rooms == fixed_missing_rooms
                and objective.scaling_factor == 1
                and not objective.domain
            ):
                # domena plati pro soucet pred prictenim konstanty. samostatnou
                # nerovnost muze presolve odstranit bez posileni meze cile
                weekly_bound = weekly_lower_bound(model)
                if weekly_bound:
                    objective.domain.extend(
                        [weekly_bound - int(objective.offset), cp_model.INT_MAX]
                    )

    checkpoints = [(snapshot, snapshot.checkpoint)]
    if initial is not None and initial is not snapshot:
        checkpoints.append((initial, initial.checkpoint))
    for source_repo, _previous in checkpoints:
        source_repo.checkpoint = check
    try:
        source = initial or snapshot
        baseline, hard = validated_findings(source)
        if not hard:
            best = result(source, True, baseline)
            best_entries = source.rows(
                "timetable_entries", timetable_version_id=version_id
            )
            best_missing_rooms = sum(e["room_id"] is None for e in best_entries)
            if on_solution is not None:
                on_solution(best, nodes)
        phase: SearchPhase = (
            "feasibility"
            if best is None or best_missing_rooms != fixed_missing_rooms
            else "seed"
        )
        report_phase("modeling")
        compiled = TimetableModel(
            snapshot,
            version,
            tasks,
            scopes,
            fixed,
            slots,
            room_options,
            check,
            optimize=False,
        )
        hint_entries = (initial or snapshot).rows(
            "timetable_entries", timetable_version_id=version_id
        )
        if phase == "feasibility":
            report_phase("seeding")
            constructed = construct(compiled, record_nodes)
            if constructed:
                hint_entries = constructed
                counts = Counter(
                    (e["teaching_assignment_id"], e["cycle_week_id"])
                    for e in constructed
                )
                if all(counts[scope] == loads[scope] for scope in scopes):
                    proposed = with_candidate(constructed)
                    findings, hard = validated_findings(proposed)
                    if not hard:
                        candidate = result(proposed, True, findings)
                        missing = sum(e["room_id"] is None for e in constructed)
                        # konstrukce musi zachovat lepsi overeny navrh
                        if (
                            best is None
                            or best_missing_rooms is None
                            or (missing, candidate.soft_penalty)
                            < (best_missing_rooms, best.soft_penalty)
                        ):
                            best = candidate
                            best_entries = constructed
                            best_missing_rooms = missing
                            if on_solution is not None:
                                on_solution(best, nodes)
                            if best_missing_rooms == fixed_missing_rooms:
                                phase = "seed"
        if phase == "seed":
            check()
            deadline = (
                started + payload.time_limit_seconds - 1.5 * verification_seconds
                if payload.time_limit_seconds is not None
                else None
            )
            if (
                best is not None
                and best.soft_penalty > 0
                and best_entries
                and len(compiled.fixed) < len(best_entries)
                and all(
                    (row["teaching_assignment_id"], row["cycle_week_id"]) in scopes
                    for row in compiled.fixed
                )
                and compiled.regular_calendar
                and (deadline is None or monotonic() < deadline)
            ):
                report_phase("local_search")
                improved = refine(compiled, best_entries, deadline)
                if improved and not same_placement(best_entries, improved):
                    report_phase("validating")
                    proposal = with_candidate(improved)
                    findings, hard = validated_findings(proposal)
                    if (
                        not hard
                        and sum(e["room_id"] is None for e in improved)
                        == best_missing_rooms
                        and sum(i.penalty for i in findings) < best.soft_penalty
                    ):
                        best = result(proposal, True, findings)
                        best_entries = hint_entries = improved
                        if on_solution is not None:
                            on_solution(best, nodes)
            report_phase("modeling")
            compiled.enable_preferences()
            fix_room_coverage(compiled)
        compiled.hint(hint_entries)
        invalid = compiled.model.validate()
        if invalid:
            fail("solver_model_invalid", "solver_model_invalid", model_error=invalid)
        proven_bound: float | None = None
        last_bound_publication = float("-inf")

        def update_bound(
            bound: float, *, optimal: bool = False, publish: bool = True
        ) -> None:
            nonlocal proven_bound, last_bound_publication
            if phase != "optimization" or not isfinite(bound):
                return
            proven_bound = max(weekly_bound, proven_bound or 0, bound)
            if best is None or best_native is None or proven_bound > best_native + 1e-6:
                return
            statistics = GenerationSearchStatistics(
                objective=best_native,
                best_bound=proven_bound,
                relative_gap=max(0.0, best_native - proven_bound)
                / max(1.0, abs(best_native)),
                optimality_proven=optimal,
            )
            changed = best.search_statistics != statistics
            best.search_statistics = statistics
            if (
                changed
                and publish
                and on_solution is not None
                and monotonic() - last_bound_publication >= 1
            ):
                last_bound_publication = monotonic()
                on_solution(best, nodes)

        cycle = 0
        effort_left = 2 * improvement_effort(
            len(compiled.periods), max(1, search_seed), first_round=initial is None
        )

        last_gain: float
        incumbent: float | None
        stalled: bool

        def checkpoint() -> None:
            nonlocal last_gain, incumbent, stalled
            check()
            if phase != "optimization" or cycle >= 3 or not compiled.regular_calendar:
                return
            if best_native is None or best_native <= (proven_bound or 0):
                return
            now = monotonic()
            if incumbent != best_native:
                last_gain, incumbent = now, best_native
            patience = max(12.0, len(compiled.periods) / 25, verification_seconds * 4)
            if now - last_gain < patience * (cycle + 1):
                return
            if (
                payload.time_limit_seconds is not None
                and payload.time_limit_seconds - (now - started) < patience
            ):
                return
            stalled = True
            solver.stop_search()

        while True:
            check()
            completed_hint: list[int] | None = None
            solver = cp_model.CpSolver()
            if payload.time_limit_seconds is not None:
                remaining = payload.time_limit_seconds - (monotonic() - started)
                if phase == "optimization":
                    # nechame cas na domenovou kontrolu posledniho cekajiciho navrhu
                    remaining -= min(remaining / 4, verification_seconds * 1.25)
                solver.parameters.max_time_in_seconds = max(0.001, remaining)
            solver.parameters.num_workers = solver_workers()
            if phase == "seed":
                # pouze doplnime pomocne promenne, dalsi hledani ma opet volne hodiny
                solver.parameters.num_workers = 1
                solver.parameters.fix_variables_to_their_hinted_value = True
                solver.parameters.stop_after_first_solution = True
            elif (
                phase == "optimization"
                and solver.parameters.num_workers >= 4
                and len(compiled.model.proto.solution_hint.vars)
                == len(compiled.model.proto.variables)
                and compiled.costs
            ):
                # pri uplne napovede nechame jeden globalni vyhledavac pro meze
                # a zbytek kapacity pro opravy okoli soucasneho rozvrhu
                solver.parameters.num_full_subsolvers = 1
                solver.parameters.cp_model_probing_level = 0
                solver.parameters.max_presolve_iterations = 1
                solver.parameters.symmetry_level = 0
            solver.parameters.random_seed = (search_seed + cycle) % 2147483647
            if phase == "optimization" and payload.time_limit_seconds is None:
                solver.parameters.max_deterministic_time = max(0.001, effort_left)
            report_phase(
                "feasibility"
                if phase == "feasibility"
                else "seeding"
                if phase == "seed"
                else "global_search",
                cycle + 1 if phase == "optimization" else cycle,
            )
            attempt_nodes = nodes
            rejected: dict[int, int] | None = None
            callback_error: Exception | None = None
            solver.best_bound_callback = update_bound

            class Candidate(cp_model.CpSolverSolutionCallback):
                def __init__(
                    self,
                    base_nodes: int,
                    search_phase: SearchPhase,
                    candidate_model: TimetableModel,
                ) -> None:
                    super().__init__()
                    self.base_nodes = base_nodes
                    self.phase = search_phase
                    self.compiled = candidate_model
                    self.next_verification = 0.0
                    self.pending: (
                        tuple[list[dict[str, Any]], float, dict[int, int], int] | None
                    ) = None

                def consider(
                    self,
                    candidate_entries: list[dict[str, Any]],
                    native_objective: float,
                    decision_values: dict[int, int],
                    evaluated_nodes: int,
                ) -> bool:
                    nonlocal best, rejected, best_native
                    nonlocal best_missing_rooms, best_entries
                    nonlocal verified_model, verified_decisions, verified_is_best
                    if (
                        verified_model is self.compiled
                        and verified_decisions == decision_values
                    ):
                        # pomocne promenne mohou zlepsit nativni cil bez zmeny hodin
                        # stejny model a stejne volby uz domenovou kontrolou prosly
                        if verified_is_best and (
                            best_native is None or native_objective < best_native
                        ):
                            best_native = native_objective
                            if proven_bound is not None:
                                update_bound(proven_bound, publish=False)
                        return True
                    if (
                        self.phase == "seed"
                        and best is not None
                        and best_entries is not None
                        and same_placement(best_entries, candidate_entries)
                    ):
                        # stejny overeny navrh, pouze doplnene pomocne promenne
                        verified_model = self.compiled
                        verified_decisions = decision_values
                        verified_is_best = True
                        return True
                    proposed = with_candidate(candidate_entries)
                    findings, hard = validated_findings(proposed)
                    if hard:
                        if self.phase != "seed":
                            rejected = decision_values
                        return False
                    candidate = result(proposed, True, findings)
                    verified_model = self.compiled
                    verified_decisions = decision_values
                    verified_is_best = False
                    missing_rooms = sum(e["room_id"] is None for e in candidate_entries)
                    if (
                        best is None
                        or best_missing_rooms is None
                        or missing_rooms < best_missing_rooms
                        or (
                            missing_rooms == best_missing_rooms
                            and (
                                candidate.soft_penalty < best.soft_penalty
                                or (
                                    candidate.soft_penalty == best.soft_penalty
                                    and (
                                        best_native is None
                                        or native_objective < best_native
                                    )
                                )
                            )
                        )
                    ):
                        best = candidate
                        best_native = native_objective
                        best_missing_rooms = missing_rooms
                        best_entries = candidate_entries
                        verified_is_best = True
                        if proven_bound is not None:
                            update_bound(proven_bound, publish=False)
                        if on_solution is not None:
                            on_solution(candidate, evaluated_nodes)
                    return True

                def flush(self) -> None:
                    if self.pending is not None:
                        check()
                        candidate = self.pending
                        self.pending = None
                        self.consider(*candidate)

                def on_solution_callback(self) -> None:
                    nonlocal nodes, callback_error
                    try:
                        nodes = max(nodes, self.base_nodes + self.num_branches)
                        check()
                        candidate = (
                            self.compiled.entries(self),
                            self.objective_value,
                            {v.index: self.value(v) for v in self.compiled.decisions},
                            nodes,
                        )
                        if (
                            self.phase == "optimization"
                            and best is not None
                            and best.complete
                            and monotonic() < self.next_verification
                        ):
                            # hledani neblokujeme kontrolou kazdeho mezivysledku
                            self.pending = candidate
                            return
                        self.pending = None
                        verifying = monotonic()
                        if not self.consider(*candidate):
                            self.stop_search()
                            return
                        # zachovame vetsinu casu pro hledani, vysledky vzdy overujeme
                        self.next_verification = monotonic() + 4 * (
                            monotonic() - verifying
                        )
                        if (
                            self.phase == "seed"
                            or self.phase == "feasibility"
                            and best_missing_rooms == fixed_missing_rooms
                        ):
                            self.stop_search()
                    except Exception as error:
                        callback_error = error
                        self.stop_search()

            candidate_handler = Candidate(attempt_nodes, phase, compiled)
            # pri stagnaci ponechame dost casu na presolve a overeni navrhu
            stalled = False
            last_gain = monotonic()
            incumbent = best_native

            with controlled_search(solver, checkpoint):
                try:
                    status = solver.solve(compiled.model, candidate_handler)
                finally:
                    nodes = max(nodes, attempt_nodes + solver.num_branches)
            if phase == "optimization":
                effort_left -= solver.response_proto.deterministic_time
            if callback_error is None and stopped is None:
                if candidate_handler.pending is not None:
                    report_phase("validating", cycle + 1)
                candidate_handler.flush()
            if callback_error is not None:
                raise callback_error
            update_bound(
                solver.best_objective_bound,
                optimal=status == cp_model.OPTIMAL
                and best_native is not None
                and abs(solver.best_objective_bound - best_native) <= 1e-6,
            )
            if stopped is not None:
                break
            if (
                status in {cp_model.FEASIBLE, cp_model.OPTIMAL}
                and verified_model is compiled
                and verified_is_best
                and verified_decisions is not None
            ):
                values = list(solver.response_proto.solution)
                if len(values) == len(compiled.model.proto.variables) and all(
                    values[index] == value
                    for index, value in verified_decisions.items()
                ):
                    # cely stav smime prevzit jen pro overeny nejlepsi navrh
                    completed_hint = values
            if phase == "seed":
                phase = "optimization"
                best_native = None
                compiled.model.proto.clear_solution_hint()
                if completed_hint is not None:
                    # pomocne promenne doplnime z overeneho rozmisteni
                    # pro dalsi hledani zustavaji vsechny volby opet volne
                    compiled.hint_values(completed_hint)
                    # cena napovedy je platna, mez z hledani s pevnymi casy ne
                    best_native = solver.objective_value
                    if weekly_bound:
                        update_bound(weekly_bound)
                    remaining_time = (
                        payload.time_limit_seconds - (monotonic() - started)
                        if payload.time_limit_seconds is not None
                        else None
                    )
                    if (
                        compiled.regular_calendar
                        and best_native > weekly_bound
                        and (
                            remaining_time is None
                            or remaining_time > 4 * verification_seconds
                        )
                    ):
                        report_phase("local_search", cycle + 1)
                        local = improve_neighborhoods(
                            compiled,
                            completed_hint,
                            best_native,
                            record_nodes,
                            remaining_time * 0.4
                            if remaining_time is not None
                            else None,
                            cycle,
                        )
                        if local is not None:
                            check()
                            report_phase("validating", cycle + 1)
                            valid = candidate_handler.consider(
                                compiled.entries(local),
                                local.objective_value,
                                {v.index: local.value(v) for v in compiled.decisions},
                                nodes,
                            )
                            if valid and verified_is_best:
                                compiled.hint_values(
                                    list(local.response_proto.solution)
                                )
                continue
            if rejected is not None:
                compiled.model.proto.clear_solution_hint()
                values = [rejected[v.index] for v in compiled.decisions]
                compiled.model.add_forbidden_assignments(compiled.decisions, [values])
                continue
            if (
                stalled
                and status in {cp_model.FEASIBLE, cp_model.UNKNOWN}
                and best_entries is not None
                and (payload.time_limit_seconds is not None or effort_left > 0)
            ):
                # nove okoli vychazi pouze z overenych hodin. pevna napoveda
                # opet dopocita pomocne promenne bez prenosu lokalnich mezi
                cycle += 1
                phase = "seed"
                compiled.model.proto.clear_solution_hint()
                compiled.hint(best_entries)
                continue
            if phase == "feasibility" and best is not None:
                # uplny navrh je ulozeny; dalsi hledani pouzije puvodni preference
                phase = "seed"
                best_native = None
                report_phase("modeling")
                compiled.model.proto.clear_solution_hint()
                compiled.enable_preferences()
                fix_room_coverage(compiled)
                verified_model = None
                if best_entries is not None:
                    compiled.hint(best_entries)
                if compiled.costs:
                    continue
                break
            if (
                phase == "optimization"
                and status in {cp_model.FEASIBLE, cp_model.UNKNOWN}
                and best is not None
                and best.complete
            ):
                stopped = (
                    "time_limit"
                    if payload.time_limit_seconds is not None
                    else "improvement_budget"
                )
                break
            if status == cp_model.MODEL_INVALID:
                fail("solver_model_invalid", "solver_model_invalid")
            if status in {cp_model.OPTIMAL, cp_model.INFEASIBLE}:
                complete_search = True
            elif status in {cp_model.FEASIBLE, cp_model.UNKNOWN}:
                stopped = "time_limit"
            break
    except SearchStopped as error:
        stopped = error.reason
    finally:
        for source_repo, previous in checkpoints:
            source_repo.checkpoint = previous
    if stopped is not None:
        return (
            "succeeded"
            if best and best.complete and stopped != "cancelled"
            else "cancelled"
            if stopped == "cancelled"
            else "timed_out",
            best,
            nodes,
            stopped,
        )
    if best is not None:
        return "succeeded", best, nodes, "complete"
    return (
        ("infeasible" if complete_search else "failed"),
        None,
        nodes,
        ("search_exhausted" if complete_search else "search_incomplete"),
    )
