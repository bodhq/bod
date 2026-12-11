from itertools import product
from math import lcm
from time import monotonic
from uuid import UUID

from bod_core.access.repository import AccessError
from bod_core.access.services import AccessContext
from bod_core.domain.services import require

from .checks import TimetableIssue, summarize_issues
from .diagnostics import version_issues
from .planning import placement_issues, placement_state, validation_service
from .planning_schemas import (
    AssignmentWeekPlacement,
    PlacementRecommendation,
    PlacementTarget,
    PlacementTerm,
    RecommendationRequest,
    RecommendationResult,
    ScoreComponent,
    VerificationScope,
)
from .repository import PlanningSnapshot, resolved_lessons
from .room_selection import assignment_rooms
from .services import TimetableService


def recommend(
    current: TimetableService,
    actor: AccessContext,
    version_id: UUID,
    payload: RecommendationRequest,
) -> RecommendationResult:
    def action(_fresh: AccessContext) -> RecommendationResult:
        started = monotonic()
        snapshot = PlanningSnapshot(current.repo)
        revision = snapshot.revision()
        version = snapshot.one("timetable_versions", id=version_id)
        require(version["status"] == "draft", "Doporučení vyžaduje návrh rozvrhu.")
        assignment = snapshot.one(
            "teaching_assignments", id=payload.teaching_assignment_id
        )
        week = snapshot.one("teaching_cycle_weeks", id=payload.cycle_week_id)
        require(
            assignment["teaching_plan_id"]
            == week["teaching_plan_id"]
            == version["teaching_plan_id"],
            "Zadání a týden musí patřit do plánu varianty.",
        )
        plan = snapshot.one("teaching_plans", id=version["teaching_plan_id"])
        year = snapshot.one("school_years", id=plan["school_year_id"])
        start, end = (
            version["valid_from"] or year["starts_on"],
            version["valid_to"] or year["ends_on"],
        )
        require(
            year["starts_on"] <= start < end <= year["ends_on"],
            "Neplatná platnost varianty.",
        )
        assignment_ids = {assignment["id"]}
        members = snapshot.rows("teaching_block_members", cycle_week_id=week["id"])
        previous = 0
        while previous != len(assignment_ids):
            previous = len(assignment_ids)
            for member in members:
                if member["teaching_assignment_id"] in assignment_ids:
                    assignment_ids.update(
                        other["teaching_assignment_id"]
                        for other in members
                        if other["block_id"] == member["block_id"]
                    )
        assignments = [
            snapshot.one("teaching_assignments", id=i)
            for i in sorted(assignment_ids, key=str)
        ]
        targets = [
            PlacementTarget(teaching_assignment_id=a["id"], cycle_week_id=week["id"])
            for a in assignments
        ]
        scope = VerificationScope(
            date_from=start,
            date_to=end,
            targets=targets,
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
                "unknown_group_composition",
            ],
        )
        selected = [
            e
            for e in snapshot.rows("timetable_entries", timetable_version_id=version_id)
            if e["teaching_assignment_id"] in assignment_ids
            and e["cycle_week_id"] == week["id"]
        ]
        moving = set(payload.moving_entry_ids)
        require(
            len(moving) == len(payload.moving_entry_ids),
            "Položka k přesunu je zadána vícekrát.",
        )
        require(
            moving <= {e["id"] for e in selected},
            "Přesouvaná výuka nepatří do vybraného zadání nebo bloku.",
        )
        length = lcm(*(a["consecutive_periods"] for a in assignments))
        if moving:
            moving_counts = {
                sum(
                    e["id"] in moving and e["teaching_assignment_id"] == a["id"]
                    for e in selected
                )
                for a in assignments
            }
            require(
                len(moving_counts) == 1,
                "Přesun vyžaduje stejný počet hodin všech členů bloku.",
            )
            count = moving_counts.pop()
            require(
                count > 0 and count % length == 0,
                "Přesun musí zahrnovat celé navazující hodiny.",
            )
            length = count
        remaining = []
        for a in assignments:
            load = snapshot.one(
                "teaching_assignment_weeks",
                teaching_assignment_id=a["id"],
                cycle_week_id=week["id"],
            )
            remaining.append(
                load["periods"]
                - sum(
                    e["teaching_assignment_id"] == a["id"] and e["id"] not in moving
                    for e in selected
                )
            )
        result = RecommendationResult(
            timetable_version_id=version_id,
            revision=revision,
            scope=scope,
            candidates=[],
            evaluated_candidates=0,
            search_complete=True,
            termination_reason="complete",
            rejected_reasons=[],
        )
        if any(value < length for value in remaining):
            result.termination_reason = "no_remaining_load"
            return result
        room_options = [assignment_rooms(snapshot, version, a) for a in assignments]
        if any(not rooms for rooms in room_options):
            result.rejected_reasons = [
                TimetableIssue(
                    code="suitable_room_missing",
                    message=(
                        "Pro výuku není dostupná aktivní učebna "
                        "požadovaného typu a kapacity."
                    ),
                    teaching_assignment_ids=[
                        a["id"]
                        for a, rooms in zip(assignments, room_options, strict=True)
                        if not rooms
                    ],
                    cycle_week_id=week["id"],
                )
            ]
            return result
        baseline = sum(
            i.penalty
            for i in version_issues(validation_service(current, snapshot), version)
        )
        slots = sorted(
            snapshot.rows("time_slots", time_grid_id=version["time_grid_id"]),
            key=lambda s: s["start_time"],
        )
        if len(slots) < length:
            result.rejected_reasons = [
                TimetableIssue(
                    code="consecutive_periods",
                    message="Zvonění neobsahuje dostatek navazujících hodin.",
                    teaching_assignment_ids=sorted(assignment_ids, key=str),
                    cycle_week_id=week["id"],
                )
            ]
            return result
        retained = [e for e in selected if e["id"] not in moving]
        rejected: list[TimetableIssue] = []
        combinations = (
            (day, offset, rooms)
            for day, offset in product(
                range(1, 8), range(max(0, len(slots) - length + 1))
            )
            for rooms in product(*room_options)
        )
        for day, offset, rooms in combinations:
            if (
                result.evaluated_candidates >= payload.max_evaluations
                or monotonic() - started >= 5
            ):
                result.search_complete = False
                result.termination_reason = (
                    "evaluation_limit"
                    if result.evaluated_candidates >= payload.max_evaluations
                    else "time_limit"
                )
                break
            terms = slots[offset : offset + length]
            if any(
                e["day_of_week"] == day
                and e["time_slot_id"] in {s["id"] for s in terms}
                for e in retained
            ):
                continue
            replacements = [
                AssignmentWeekPlacement(
                    teaching_assignment_id=a["id"],
                    cycle_week_id=week["id"],
                    terms=[],
                )
                for a in assignments
            ]
            for replacement, room in zip(replacements, rooms, strict=True):
                moving_ids = sorted(
                    (
                        e["id"]
                        for e in selected
                        if e["id"] in moving
                        and e["teaching_assignment_id"]
                        == replacement.teaching_assignment_id
                    ),
                    key=str,
                )
                replacement.terms = [
                    PlacementTerm(
                        day_of_week=e["day_of_week"],
                        time_slot_id=e["time_slot_id"],
                        room_id=e["room_id"],
                    )
                    for e in retained
                    if e["teaching_assignment_id"] == replacement.teaching_assignment_id
                ]
                replacement.terms.extend(
                    PlacementTerm(
                        entry_id=moving_ids[index] if moving_ids else None,
                        day_of_week=day,
                        time_slot_id=s["id"],
                        room_id=room["id"],
                    )
                    for index, s in enumerate(terms)
                )
            result.evaluated_candidates += 1
            try:
                proposed, affected_ids = placement_state(
                    current, snapshot, version_id, replacements
                )
            except AccessError as error:
                rejected.append(
                    TimetableIssue(
                        code="entry_integrity",
                        message=error.message,
                        teaching_assignment_ids=sorted(assignment_ids, key=str),
                        cycle_week_id=week["id"],
                    )
                )
                continue
            issues = placement_issues(
                current, proposed, version_id, replacements, affected_ids
            )
            errors = [i for i in issues if i.severity == "error"]
            if errors:
                rejected = summarize_issues([*rejected, *errors])[:100]
                continue
            own_new = {
                e["id"]
                for e in proposed.rows(
                    "timetable_entries", timetable_version_id=version_id
                )
                if e["id"] in affected_ids
                and e["day_of_week"] == day
                and e["time_slot_id"] in {s["id"] for s in terms}
            }
            concrete = [
                r
                for r in resolved_lessons(proposed, [version])
                if r["timetable_entry_id"] in own_new
            ]
            # nevyukovy den nenabizime jako overene umisteni
            if not concrete:
                if not any(i.code == "calendar_no_teaching_dates" for i in rejected):
                    rejected.append(
                        TimetableIssue(
                            code="calendar_no_teaching_dates",
                            message=(
                                "Termín nemá v posuzované platnosti žádný výukový den."
                            ),
                            teaching_assignment_ids=sorted(assignment_ids, key=str),
                            cycle_week_id=week["id"],
                        )
                    )
                continue
            warnings = [i for i in issues if i.severity == "warning"]
            penalty = sum(i.penalty for i in warnings)
            result.candidates.append(
                PlacementRecommendation(
                    replacements=replacements,
                    soft_penalty=penalty,
                    penalty_delta=penalty - baseline,
                    reasons=warnings,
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
                        for i in warnings
                    ),
                    concrete_lesson_count=len(concrete),
                    score_breakdown=[
                        ScoreComponent(
                            preference_id=i.preference_id,
                            code=i.code,
                            weight=i.preference_weight,
                            violation_units=i.violation_units,
                            penalty=i.penalty,
                            teaching_assignment_ids=i.teaching_assignment_ids,
                        )
                        for i in warnings
                        if i.penalty or i.preference_id
                    ],
                )
            )
            result.candidates.sort(key=lambda c: (c.soft_penalty, str(c.replacements)))
            result.candidates = result.candidates[: payload.limit]
        result.candidates.sort(key=lambda c: (c.soft_penalty, str(c.replacements)))
        result.candidates = result.candidates[: payload.limit]
        result.rejected_reasons = summarize_issues(rejected)[:100]
        return result

    return current.transaction(actor, "timetable.edit", action)
