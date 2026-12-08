from datetime import date, datetime
from typing import Literal
from uuid import UUID

from bod_core.access.repository import AccessError
from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.services import authorize, require
from fastapi import APIRouter, Query
from pydantic import Field

from .mobility import qualification_status
from .planning_router import router as base_router
from .planning_router import service
from .preferences import preference_issues
from .repository import PlanningSnapshot, resolved_lessons
from .schemas import LessonChangesCreate
from .substitution import (
    BatchLessonChanges,
    BatchLessonChangesResult,
    ChangeProposal,
    ChangeRequestRead,
    ProposalDecision,
    SubstitutionPreview,
    apply_changes,
    decide_proposal,
    propose,
    substitution_state,
)

router = APIRouter(
    prefix=base_router.prefix,
    tags=["timetable substitutions"],
    dependencies=base_router.dependencies,
    responses=base_router.responses,
)


class SubstitutionPreviewRequest(DomainInput):
    changes: list[LessonChangesCreate] = Field(min_length=1, max_length=100)


class OwnTeachingLesson(DomainRead):
    lesson_occurrence_id: UUID | None
    timetable_entry_id: UUID
    teacher_id: UUID
    original_teacher_id: UUID
    subject_id: UUID
    group_id: UUID
    room_id: UUID | None
    starts_at: datetime
    ends_at: datetime
    change_type: str | None


class OwnTeachingContext(DomainRead):
    revision: str
    lessons: list[OwnTeachingLesson]
    total: int
    offset: int
    limit: int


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
        lessons = sorted(
            [
                OwnTeachingLesson.model_validate(row)
                for row in resolved_lessons(
                    snapshot,
                    date_from=date_from,
                    date_to=date_to,
                    include_cancelled=True,
                )
                if fresh.user.id in {row["teacher_id"], row["original_teacher_id"]}
            ],
            key=lambda row: (row.starts_at, str(row.timetable_entry_id)),
        )
        return OwnTeachingContext(
            revision=snapshot.revision(),
            lessons=lessons[offset : offset + limit],
            total=len(lessons),
            offset=offset,
            limit=limit,
        )

    return current.transaction(actor, "timetable.read", read)


class ChangeRequestContext(DomainRead):
    request: ChangeRequestRead
    current_revision: str
    stale: bool
    allowed_decisions: list[Literal["apply", "reject", "withdraw"]]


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
        revision = PlanningSnapshot(current.repo).revision()
        decisions: list[Literal["apply", "reject", "withdraw"]] = []
        if row["status"] == "proposed":
            if own:
                decisions.append("withdraw")
            if reviewer:
                decisions.append("reject")
                if row["revision"] == revision:
                    decisions.append("apply")
        return ChangeRequestContext(
            request=ChangeRequestRead.model_validate(row),
            current_revision=revision,
            stale=row["revision"] != revision,
            allowed_decisions=decisions,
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
        lambda _fresh: substitution_state(
            current, PlanningSnapshot(current.repo), payload.changes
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

    def read(fresh: object) -> object:
        return sorted(
            [
                r
                for r in current.repo.rows("timetable_change_requests")
                if "timetable.substitute" in actor.permissions
                or r["created_by"] == actor.user.id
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


class SubstituteRecommendation(DomainRead):
    change: LessonChangesCreate
    score: float
    reasons: list[str]
    unverified_conditions: list[str]
    preview: SubstitutionPreview


class SubstituteRecommendations(DomainRead):
    revision: str
    candidates: list[SubstituteRecommendation]
    evaluated_candidates: int
    search_complete: bool


class SubstituteRequest(DomainInput):
    lesson_occurrence_id: UUID
    replace: Literal["teacher", "room"]
    limit: int = Field(default=10, ge=1, le=50, strict=True)
    max_evaluations: int = Field(default=100, ge=1, le=500, strict=True)


@router.post("/substitution-recommendations", response_model=SubstituteRecommendations)
def recommendations(
    payload: SubstituteRequest, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, readonly=True)

    def read(_fresh: object) -> SubstituteRecommendations:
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
        scopes = {
            r["role_code"]: r["school_role_code"]
            for r in snapshot.rows("role_school_scopes")
        }
        scopes.update({"teacher": "teacher"})
        teacher_ids = {
            r["user_id"]
            for r in snapshot.rows("user_roles")
            if scopes.get(r["role_code"]) == "teacher"
        }
        choices = (
            [
                u
                for u in snapshot.rows("users")
                if u["is_active"]
                and u["id"] in teacher_ids
                and u["id"] != original["teacher_id"]
            ]
            if payload.replace == "teacher"
            else [
                r
                for r in snapshot.rows("rooms")
                if r["is_active"] and r["id"] != original["room_id"]
            ]
        )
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
        candidates = []
        evaluated = 0
        from time import monotonic

        started = monotonic()
        for choice in sorted(choices, key=lambda r: str(r["id"])):
            if evaluated >= payload.max_evaluations or monotonic() - started >= 5:
                break
            evaluated += 1
            fields = (
                {"replacement_teacher_id": choice["id"]}
                if payload.replace == "teacher"
                else {"room_changed": True, "replacement_room_id": choice["id"]}
            )
            qualification = qualification_status(
                snapshot,
                choice["id"]
                if payload.replace == "teacher"
                else original["teacher_id"],
                original["subject_id"],
                original["starts_at"].date(),
            )
            if payload.replace == "teacher" and qualification == "not_qualified":
                continue
            change = LessonChangesCreate.model_validate(base_change | fields)
            try:
                _state, result = substitution_state(current, snapshot, [change])
            except AccessError:
                continue
            if not result.can_apply:
                continue
            candidates.append(
                SubstituteRecommendation(
                    change=change,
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
        return SubstituteRecommendations(
            revision=snapshot.revision(),
            candidates=candidates[: payload.limit],
            evaluated_candidates=evaluated,
            search_complete=evaluated == len(choices),
        )

    return current.transaction(actor, "timetable.substitute", read)
