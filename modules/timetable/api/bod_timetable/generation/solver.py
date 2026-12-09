from collections.abc import Callable
from math import ceil, lcm
from threading import Event, Thread
from time import monotonic
from typing import Any, Literal
from uuid import UUID

from bod_core.access.repository import AccessError
from ortools.sat.python import cp_model

from ..checks import TimetableIssue
from ..diagnostics import version_issues
from ..planning import fail, placement_issues, validation_service
from ..planning_schemas import AssignmentWeekPlacement, PlacementTerm, ScoreComponent
from ..repository import PlanningSnapshot
from ..room_selection import assignment_rooms, room_type_matches
from ..services import TimetableService
from .model import TimetableModel
from .schemas import (
    MAX_ASSIGNMENTS,
    MAX_CYCLE_WEEKS,
    GenerationRequest,
    GenerationResult,
)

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
    rooms_by_id = {room["id"]: room for room in snapshot.rows("rooms")}
    for assignment in assignments:
        if assignment["id"] not in {scope[0] for scope in scopes}:
            continue
        preferred = assignment_rooms(snapshot, version, assignment)
        preferred_ids = {room["id"] for room in preferred}
        # mensi mistnost muze vyhovet po zmene clenstvi, neodstranujeme ji z domeny
        room_options[assignment["id"]] = (
            preferred
            + [
                room
                for room in rooms_by_id.values()
                if room["id"] not in preferred_ids
                and room["is_active"]
                and room_type_matches(assignment, room)
            ]
            + ([{"id": None}] if assignment["required_room_type_code"] is None else [])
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

    def result(
        repo: PlanningSnapshot,
        complete: bool,
        issues: list[TimetableIssue] | None = None,
    ) -> GenerationResult:
        if issues is None:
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

    if payload.mode == "improve" or initial is not None:
        source = initial or snapshot
        baseline = version_issues(validation_service(current, source), version)
        baseline = placement_issues(
            current,
            source,
            version_id,
            replacements_for(source),
            {
                e["id"]
                for e in source.rows(
                    "timetable_entries", timetable_version_id=version_id
                )
            },
            version_findings=baseline,
        )
        if not any(i.severity == "error" for i in baseline):
            best = result(source, True, baseline)
            best_entries = source.rows(
                "timetable_entries", timetable_version_id=version_id
            )
            best_missing_rooms = sum(e["room_id"] is None for e in best_entries)
            if on_solution is not None:
                on_solution(best, nodes)
    stopped: str | None = None
    complete_search = False
    try:
        phase: SearchPhase = (
            "feasibility" if best is None or best_missing_rooms else "seed"
        )
        excluded: list[list[int]] = []
        compiled = TimetableModel(
            snapshot,
            version,
            tasks,
            scopes,
            fixed,
            slots,
            room_options,
            check,
            optimize=phase != "feasibility",
        )
        compiled.hint(
            (initial or snapshot).rows(
                "timetable_entries", timetable_version_id=version_id
            )
        )
        invalid = compiled.model.validate()
        if invalid:
            fail("solver_model_invalid", "solver_model_invalid", model_error=invalid)
        while True:
            check()
            search_model = compiled.model
            completed_hint: list[int] | None = None
            if phase == "seed":
                search_model = compiled.model.clone()
                for index, value in zip(
                    search_model.proto.solution_hint.vars,
                    search_model.proto.solution_hint.values,
                    strict=True,
                ):
                    search_model.add(
                        search_model.get_int_var_from_proto_index(index) == value
                    )
                search_model.proto.clear_objective()
            solver = cp_model.CpSolver()
            if payload.time_limit_seconds is not None:
                solver.parameters.max_time_in_seconds = max(
                    0.001, payload.time_limit_seconds - (monotonic() - started)
                )
            solver.parameters.num_search_workers = 4
            solver.parameters.random_seed = 0
            attempt_nodes = nodes
            rejected: dict[int, int] | None = None
            callback_error: Exception | None = None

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

                def on_solution_callback(self) -> None:
                    nonlocal best, nodes, rejected, callback_error, best_native
                    nonlocal best_missing_rooms, best_entries, completed_hint
                    try:
                        nodes = max(nodes, self.base_nodes + self.num_branches)
                        candidate_entries = self.compiled.entries(self)
                        proposed = snapshot.with_entries(
                            [
                                e
                                for e in snapshot.rows("timetable_entries")
                                if e["timetable_version_id"] != version_id
                            ]
                            + candidate_entries
                        )
                        findings = version_issues(
                            validation_service(current, proposed), version
                        )
                        replacements = replacements_for(proposed)
                        affected = {
                            e["id"]
                            for e in proposed.rows(
                                "timetable_entries", timetable_version_id=version_id
                            )
                            if (e["teaching_assignment_id"], e["cycle_week_id"])
                            in scopes
                        }
                        issues = placement_issues(
                            current,
                            proposed,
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
                                and not set(i.teaching_assignment_ids)
                                & {scope[0] for scope in scopes}
                            )
                        ]
                        if hard:
                            if self.phase == "seed":
                                self.stop_search()
                                return
                            rejected = {
                                v.index: self.value(v) for v in self.compiled.decisions
                            }
                            self.stop_search()
                            return
                        candidate = result(proposed, True, findings)
                        missing_rooms = sum(
                            e["room_id"] is None for e in candidate_entries
                        )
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
                                            or self.objective_value < best_native
                                        )
                                    )
                                )
                            )
                        ):
                            best = candidate
                            best_native = self.objective_value
                            best_missing_rooms = missing_rooms
                            best_entries = candidate_entries
                            if on_solution is not None:
                                on_solution(candidate, nodes)
                        if self.phase == "seed":
                            completed_hint = [
                                self.value(
                                    self.compiled.model.get_int_var_from_proto_index(i)
                                )
                                for i in range(len(self.compiled.model.proto.variables))
                            ]
                            self.stop_search()
                        elif self.phase == "feasibility" and missing_rooms == 0:
                            self.stop_search()
                    except Exception as error:
                        callback_error = error
                        self.stop_search()

            finished = Event()

            def monitor(
                control_solver: cp_model.CpSolver = solver, completion: Event = finished
            ) -> None:
                nonlocal stopped
                while not completion.wait(0.2):
                    try:
                        check()
                    except SearchStopped as error:
                        stopped = error.reason
                        control_solver.stop_search()
                        return

            watcher = Thread(target=monitor, name="timetable-control", daemon=True)
            watcher.start()
            try:
                status = solver.solve(
                    search_model,
                    Candidate(attempt_nodes, phase, compiled),
                )
                nodes = max(nodes, attempt_nodes + solver.num_branches)
            finally:
                finished.set()
                watcher.join()
            if callback_error is not None:
                raise callback_error
            if stopped is not None:
                break
            if phase == "seed":
                phase = "optimization"
                best_native = None
                compiled.model.proto.clear_solution_hint()
                if completed_hint is not None:
                    # pomocne promenne doplnime z overeneho rozmisteni
                    # pro dalsi hledani zustavaji vsechny volby opet volne
                    for index, value in enumerate(completed_hint):
                        compiled.model.add_hint(
                            compiled.model.get_int_var_from_proto_index(index), value
                        )
                continue
            if rejected is not None:
                compiled.model.proto.clear_solution_hint()
                values = [rejected[v.index] for v in compiled.decisions]
                excluded.append(values)
                compiled.model.add_forbidden_assignments(compiled.decisions, [values])
                continue
            if phase == "feasibility" and best is not None:
                # uplny navrh je ulozeny; dalsi hledani pouzije puvodni preference
                phase = "seed"
                best_native = None
                compiled = TimetableModel(
                    snapshot, version, tasks, scopes, fixed, slots, room_options, check
                )
                for values in excluded:
                    compiled.model.add_forbidden_assignments(
                        compiled.decisions, [values]
                    )
                if best_entries is not None:
                    compiled.hint(best_entries)
                if compiled.costs:
                    continue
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
