from collections import Counter
from datetime import date, datetime
from time import monotonic
from typing import Any, Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from bod_core.access.repository import AccessError
from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.service import authorize, require
from bod_school.class_context import display_name
from fastapi import Query

from ..calendar_history import cancelled_terms, previous_teaching
from ..mobility import qualification_status
from ..planning import fail, service
from ..preferences import preference_issues
from ..repository import (
    PlanningSnapshot,
    referenced_people,
    resolved_lessons,
    retired_occurrence_lessons,
    room_label,
)
from ..schemas import LessonChangesCreate
from ..substitution import (
    BatchLessonChanges,
    BatchLessonChangesResult,
    ChangeProposal,
    ChangeRequestContext,
    ChangeRequestRead,
    OwnTeachingContext,
    OwnTeachingLesson,
    ProposalDecision,
    RequestLessonView,
    SubstituteRecommendation,
    SubstituteRecommendations,
    SubstituteRejection,
    SubstituteRequest,
    SubstitutionPreview,
    SubstitutionPreviewRequest,
    apply_changes,
    decide_proposal,
    propose,
    substitution_state,
)
from ._shared import planning_router

router = planning_router("timetable substitutions")


@router.get("/my-teaching-context", response_model=OwnTeachingContext)
def own_teaching_context(
    actor: CurrentContextDep,
    session: SessionDep,
    date_from: date,
    date_to: date,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, readonly=True)

    def read(fresh: AccessContext) -> OwnTeachingContext:
        authorize(fresh.context_type == "teacher", "Kontext je určen učiteli.")
        require(0 < (date_to - date_from).days <= 93, "Neplatné období výuky.")
        snapshot = PlanningSnapshot(current.repo)
        subjects = {row["id"]: row for row in current.repo.rows("subjects")}
        groups = {row["id"]: row for row in current.repo.rows("teaching_groups")}
        users = {row["id"]: row for row in snapshot.rows("people")}
        rooms = {row["id"]: row for row in current.repo.rows("rooms")}
        previously_taught = previous_teaching(current.repo, fresh.person_id)
        cancelled = cancelled_terms(current.repo)

        def teacher_name(identity: UUID) -> str:
            if identity not in users:
                users.update(referenced_people(current.repo, {identity}))
            return display_name(users[identity])

        def named_lesson(
            row: dict[str, Any], *, retired: bool = False
        ) -> OwnTeachingLesson:
            room = rooms.get(row["room_id"])
            original_room = rooms.get(row["original_room_id"])
            historical = set(row["historical_teacher_ids"])
            if row["lesson_occurrence_id"] in previously_taught:
                historical.add(fresh.person_id)
            historical_ids = sorted(historical, key=str)
            return OwnTeachingLesson.model_validate(
                row
                | {
                    "subject_name": subjects[row["subject_id"]]["name"],
                    "group_name": groups[row["group_id"]]["name"],
                    "teacher_name": teacher_name(row["teacher_id"]),
                    "original_teacher_name": teacher_name(row["original_teacher_id"]),
                    "historical_teacher_ids": historical_ids,
                    "historical_teacher_names": [
                        teacher_name(identity) for identity in historical_ids
                    ],
                    "assignment_status": (
                        "cancelled"
                        if row["change_type"] == "cancelled"
                        else "replaced"
                        if retired
                        else "current"
                        if row["teacher_id"] == fresh.person_id
                        else "replaced"
                    ),
                    "is_retired": retired,
                    "room_name": room_label(room),
                    "original_room_name": room_label(original_room),
                }
            )

        def belongs(row: dict[str, Any]) -> bool:
            return bool(
                fresh.person_id in {row["teacher_id"], row["original_teacher_id"]}
                or fresh.person_id in row["historical_teacher_ids"]
                or row["lesson_occurrence_id"] in previously_taught
            )

        lessons = [
            named_lesson(row)
            for row in resolved_lessons(
                snapshot,
                date_from=date_from,
                date_to=date_to,
                include_cancelled=True,
                cancelled_terms=cancelled,
            )
            if belongs(row)
        ]
        changes_by_occurrence = {
            row["lesson_occurrence_id"]: row for row in snapshot.rows("lesson_changes")
        }
        retirements = [
            retirement
            for retirement in snapshot.rows("timetable_occurrence_retirements")
            if date_from <= retirement["source_scheduled_date"] < date_to
            or (
                (term := cancelled.get(retirement["lesson_occurrence_id"])) is not None
                and term.day is not None
                and date_from <= term.day < date_to
            )
            or (
                (
                    moved := changes_by_occurrence.get(
                        retirement["lesson_occurrence_id"], {}
                    ).get("replacement_date")
                )
                is not None
                and date_from <= moved < date_to
            )
        ]
        for row in retired_occurrence_lessons(
            snapshot, retirements, cancelled_terms=cancelled
        ).values():
            if date_from <= row["starts_at"].date() < date_to and belongs(row):
                lessons.append(named_lesson(row, retired=True))
        lessons.sort(key=lambda row: (row.starts_at, str(row.timetable_entry_id)))
        return OwnTeachingContext(
            revision=snapshot.revision(),
            lessons=lessons[offset : offset + limit],
            total=len(lessons),
            offset=offset,
            limit=limit,
        )

    return current.transaction(actor, "timetable.read", read)


@router.get(
    "/change-requests/{request_id}/context", response_model=ChangeRequestContext
)
def proposal_context(
    request_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, readonly=True)

    def read(fresh: AccessContext) -> ChangeRequestContext:
        row = current.repo.one("timetable_change_requests", id=request_id)
        own = row["created_by"] == fresh.user.id
        reviewer = "timetable.substitute" in fresh.permissions
        authorize(own or reviewer, "Návrh patří jinému uživateli.")
        snapshot = PlanningSnapshot(current.repo)
        revision = snapshot.revision()
        decisions: list[Literal["apply", "reject", "withdraw"]] = []
        if row["status"] == "proposed":
            if own:
                decisions.append("withdraw")
            if reviewer:
                decisions.append("reject")
                if row["revision"] == revision:
                    decisions.append("apply")
        request = ChangeRequestRead.model_validate(row)
        teacher_ids = {
            UUID(str(lesson["teacher_id"])) for lesson in request.original_lessons
        }
        users = referenced_people(current.repo, teacher_ids)
        substitutes = {
            change.replacement_teacher_id
            for change in request.changes
            if change.replacement_teacher_id is not None
        }
        users.update(
            (teacher["id"], teacher)
            for teacher in snapshot.rows("people")
            if teacher["id"] in substitutes
        )
        rooms = {r["id"]: r for r in snapshot.rows("rooms")}
        groups = {g["id"]: g for g in snapshot.rows("teaching_groups")}
        subjects = {s["id"]: s for s in snapshot.rows("subjects")}
        versions = {v["id"]: v for v in snapshot.rows("timetable_versions")}
        plans = {p["id"]: p for p in snapshot.rows("teaching_plans")}
        slots = {s["id"]: s for s in snapshot.rows("time_slots")}
        changes = {c.lesson_occurrence_id: c for c in request.changes}
        before: list[RequestLessonView] = []
        after: list[RequestLessonView] = []

        def unavailable() -> None:
            fail(
                "change_request_target_unavailable",
                "Podklady návrhu už nejsou dostupné. Založ aktuální návrh.",
            )

        if not (teacher_ids | substitutes) <= users.keys():
            unavailable()
        for original in request.original_lessons:
            occurrence_id = UUID(str(original["lesson_occurrence_id"]))
            version_id = UUID(str(original["timetable_version_id"]))
            group_id = UUID(str(original["group_id"]))
            subject_id = UUID(str(original["subject_id"]))
            teacher_id = UUID(str(original["teacher_id"]))
            room_id = UUID(str(original["room_id"])) if original["room_id"] else None
            if (
                group_id not in groups
                or subject_id not in subjects
                or version_id not in versions
                or versions[version_id]["teaching_plan_id"] not in plans
                or occurrence_id not in changes
                or (room_id is not None and room_id not in rooms)
            ):
                unavailable()
            data = {
                "lesson_occurrence_id": occurrence_id,
                "timetable_version_id": version_id,
                "scheduled_date": original["scheduled_date"],
                "group_id": group_id,
                "group_name": groups[group_id]["name"],
                "subject_id": subject_id,
                "subject_name": subjects[subject_id]["name"],
                "teacher_id": teacher_id,
                "teacher_name": display_name(users[teacher_id]),
                "room_id": room_id,
                "room_name": room_label(rooms.get(room_id)),
                "starts_at": original["starts_at"],
                "ends_at": original["ends_at"],
                "change_type": original["change_type"],
            }
            before.append(RequestLessonView.model_validate(data))
            change = changes[occurrence_id]
            if change.change_type == "cancelled":
                data["change_type"] = "cancelled"
                after.append(RequestLessonView.model_validate(data))
                continue
            next_teacher = change.replacement_teacher_id or teacher_id
            next_room = change.replacement_room_id if change.room_changed else room_id
            zone = ZoneInfo(plans[versions[version_id]["teaching_plan_id"]]["timezone"])
            base_start = datetime.fromisoformat(original["starts_at"]).astimezone(zone)
            base_end = datetime.fromisoformat(original["ends_at"]).astimezone(zone)
            day = change.replacement_date or base_start.date()
            slot = slots.get(change.replacement_time_slot_id)
            if (next_room is not None and next_room not in rooms) or (
                change.replacement_time_slot_id is not None and slot is None
            ):
                unavailable()
            data.update(
                teacher_id=next_teacher,
                teacher_name=display_name(users[next_teacher]),
                room_id=next_room,
                room_name=room_label(rooms.get(next_room)),
                starts_at=datetime.combine(
                    day, slot["start_time"] if slot else base_start.time(), zone
                ),
                ends_at=datetime.combine(
                    day, slot["end_time"] if slot else base_end.time(), zone
                ),
                change_type=change.change_type,
            )
            after.append(RequestLessonView.model_validate(data))
        return ChangeRequestContext(
            request=request,
            current_revision=revision,
            stale=row["revision"] != revision,
            allowed_decisions=decisions,
            before=before,
            after=after,
        )

    return current.transaction(
        actor,
        "timetable.substitute"
        if "timetable.substitute" in actor.permissions
        else "timetable.read",
        read,
    )


@router.post("/lesson-changes/preview", response_model=SubstitutionPreview)
def preview(
    payload: SubstitutionPreviewRequest, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, readonly=True)
    return current.transaction(
        actor,
        "timetable.substitute",
        lambda fresh: substitution_state(
            current, PlanningSnapshot(current.repo), payload.changes, fresh
        )[1],
    )


@router.post("/lesson-changes/batch-command", response_model=BatchLessonChangesResult)
def batch(
    payload: BatchLessonChanges, actor: CurrentContextDep, session: SessionDep
) -> object:
    return apply_changes(service(session), actor, payload)


@router.post("/change-requests", response_model=ChangeRequestRead, status_code=201)
def proposal(
    payload: ChangeProposal, actor: CurrentContextDep, session: SessionDep
) -> object:
    return propose(service(session), actor, payload)


@router.post("/change-requests/{request_id}/decide", response_model=ChangeRequestRead)
def decide(
    request_id: UUID,
    payload: ProposalDecision,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return decide_proposal(service(session), actor, request_id, payload)


@router.get("/change-requests", response_model=list[ChangeRequestRead])
def proposals(
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, readonly=True)

    def read(fresh: AccessContext) -> object:
        return sorted(
            [
                r
                for r in current.repo.rows("timetable_change_requests")
                if "timetable.substitute" in fresh.permissions
                or r["created_by"] == fresh.user.id
            ],
            key=lambda r: (r["created_at"], str(r["id"])),
            reverse=True,
        )[offset : offset + limit]

    return current.transaction(
        actor,
        "timetable.substitute"
        if "timetable.substitute" in actor.permissions
        else "timetable.read",
        read,
    )


@router.post("/substitution-recommendations", response_model=SubstituteRecommendations)
def recommendations(
    payload: SubstituteRequest, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, readonly=True)

    def read(fresh: AccessContext) -> SubstituteRecommendations:
        snapshot = PlanningSnapshot(current.repo)
        original = next(
            (
                r
                for r in resolved_lessons(snapshot)
                if r["lesson_occurrence_id"] == payload.lesson_occurrence_id
            ),
            None,
        )
        require(original is not None, "Konkrétní výuka nebyla nalezena.")
        assert original is not None
        can_substitute = "timetable.substitute" in fresh.permissions
        if not can_substitute:
            authorize(
                fresh.context_type == "teacher"
                and payload.replace == "room"
                and fresh.person_id
                in {original["teacher_id"], original["original_teacher_id"]},
                "Výběr místnosti je dostupný pouze pro vlastní výuku.",
            )
        if payload.replace == "teacher":
            # projekce people v planovacim snimku obsahuje pouze skolni ucitele
            choices = [
                person
                for person in snapshot.rows("people")
                if person["is_active"] and person["id"] != original["teacher_id"]
            ]
        else:
            choices = [
                room
                for room in snapshot.rows("rooms")
                if room["is_active"] and room["id"] != original["room_id"]
            ]
        existing_changes = snapshot.rows(
            "lesson_changes", lesson_occurrence_id=payload.lesson_occurrence_id
        )
        base_change = (
            {k: existing_changes[0][k] for k in LessonChangesCreate.model_fields}
            if existing_changes
            else {
                "lesson_occurrence_id": payload.lesson_occurrence_id,
                "change_type": "modified",
            }
        )
        if not can_substitute:
            base_change["note"] = None
        candidates = []
        evaluated = 0
        rejected: list[SubstituteRejection] = []

        def exclude(identity: UUID, reasons: list[str]) -> None:
            rejected.append(
                SubstituteRejection(
                    candidate_id=identity,
                    kind=payload.replace,
                    reasons=sorted(set(reasons)),
                )
            )

        stopped: Literal["evaluation_limit", "time_limit"] | None = None
        started = monotonic()
        for choice in sorted(choices, key=lambda r: str(r["id"])):
            if evaluated >= payload.max_evaluations:
                stopped = "evaluation_limit"
                break
            if monotonic() - started >= 5:
                stopped = "time_limit"
                break
            evaluated += 1
            fields = (
                {"replacement_teacher_id": choice["id"]}
                if payload.replace == "teacher"
                else {"room_changed": True, "replacement_room_id": choice["id"]}
            )
            if (
                payload.replace == "teacher"
                and qualification_status(
                    snapshot,
                    choice["id"],
                    original["subject_id"],
                    original["starts_at"].date(),
                )
                == "not_qualified"
            ):
                exclude(choice["id"], ["teacher_not_qualified"])
                continue
            change = LessonChangesCreate.model_validate(base_change | fields)
            try:
                _state, result = substitution_state(
                    current,
                    snapshot,
                    [change],
                    fresh if can_substitute else None,
                )
            except AccessError:
                exclude(choice["id"], ["candidate_validation_failed"])
                continue
            if not result.can_apply:
                exclude(choice["id"], result.blocking_reasons)
                continue
            candidates.append(
                SubstituteRecommendation(
                    change=change,
                    teacher_name=display_name(choice)
                    if payload.replace == "teacher"
                    else None,
                    room_code=choice["code"] if payload.replace == "room" else None,
                    room_name=choice["name"] if payload.replace == "room" else None,
                    score=sum(
                        i.penalty
                        for v in snapshot.rows("timetable_versions")
                        if v["status"] in {"published", "archived"}
                        for i in preference_issues(
                            _state, v, [r for r in resolved_lessons(_state, [v])]
                        )
                    ),
                    reasons=[
                        "no_known_collision",
                        "recorded_unavailability_checked",
                        "room_type_and_capacity_checked",
                    ],
                    unverified_conditions=sorted(
                        {
                            i.code
                            for i in result.issues
                            if i.code
                            in {
                                "teacher_qualification_unknown",
                                "transfer_time_unknown",
                                "group_composition_unknown",
                                "empty_group",
                                "room_missing",
                            }
                        }
                    ),
                    preview=result,
                )
            )
        candidates.sort(
            key=lambda c: (
                "teacher_qualification_unknown" in c.unverified_conditions,
                c.score,
                str(c.change),
            )
        )
        counts = Counter(reason for item in rejected for reason in item.reasons)
        return SubstituteRecommendations(
            revision=snapshot.revision(),
            candidates=candidates[: payload.limit],
            evaluated_candidates=evaluated,
            search_complete=stopped is None,
            stop_reason=stopped,
            rejected_candidates=rejected,
            rejection_counts=dict(sorted(counts.items())),
        )

    return current.transaction(
        actor,
        "timetable.substitute"
        if "timetable.substitute" in actor.permissions
        else "timetable.read",
        read,
    )
