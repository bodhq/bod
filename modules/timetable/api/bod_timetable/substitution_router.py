from datetime import date, datetime
from typing import Any, Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from bod_core.access.repository import AccessError
from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.services import authorize, require
from fastapi import APIRouter, Query
from pydantic import Field
from sqlalchemy import or_, select

from .mobility import qualification_status
from .planning_router import router as base_router
from .planning_router import service
from .preferences import preference_issues
from .repository import PlanningSnapshot, resolved_lessons, retired_occurrence_lessons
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
    timetable_version_id: UUID
    scheduled_date: date
    subject_id: UUID
    subject_name: str
    group_id: UUID
    group_name: str
    teacher_name: str
    original_teacher_name: str
    historical_teacher_ids: list[UUID]
    historical_teacher_names: list[str]
    assignment_status: Literal["current", "replaced", "cancelled"]
    is_retired: bool = False
    room_id: UUID | None
    room_name: str | None
    original_room_id: UUID | None
    original_room_name: str | None
    starts_at: datetime
    ends_at: datetime
    original_starts_at: datetime
    original_ends_at: datetime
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
        subjects = {row["id"]: row for row in current.repo.rows("subjects")}
        groups = {row["id"]: row for row in current.repo.rows("teaching_groups")}
        users = {row["id"]: row for row in current.repo.rows("users")}
        rooms = {row["id"]: row for row in current.repo.rows("rooms")}
        audit = current.repo.table("audit_events")
        before_teacher = audit.c.before_data["replacement_teacher_id"].astext
        after_teacher = audit.c.after_data["replacement_teacher_id"].astext
        before_occurrence = audit.c.before_data["lesson_occurrence_id"].astext
        after_occurrence = audit.c.after_data["lesson_occurrence_id"].astext
        previously_taught: set[UUID] = set()
        for before_id, after_id in current.repo.db.execute(
            select(before_occurrence, after_occurrence).where(
                audit.c.entity_type == "lesson_changes",
                or_(
                    before_teacher == str(fresh.user.id),
                    after_teacher == str(fresh.user.id),
                ),
            )
        ):
            identity = after_id or before_id
            if identity:
                previously_taught.add(UUID(identity))

        def teacher_name(identity: UUID) -> str:
            user = users[identity]
            return (
                user["display_name"]
                or " ".join(p for p in (user["first_name"], user["last_name"]) if p)
                or user["username"]
            )

        def named_lesson(
            row: dict[str, Any], *, retired: bool = False
        ) -> OwnTeachingLesson:
            room = rooms.get(row["room_id"])
            original_room = rooms.get(row["original_room_id"])
            historical = set(row["historical_teacher_ids"])
            if row["lesson_occurrence_id"] in previously_taught:
                historical.add(fresh.user.id)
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
                        if row["teacher_id"] == fresh.user.id
                        else "replaced"
                    ),
                    "is_retired": retired,
                    "room_name": room["name"] if room else None,
                    "original_room_name": original_room["name"]
                    if original_room
                    else None,
                }
            )

        def belongs(row: dict[str, Any]) -> bool:
            return bool(
                fresh.user.id in {row["teacher_id"], row["original_teacher_id"]}
                or fresh.user.id in row["historical_teacher_ids"]
                or row["lesson_occurrence_id"] in previously_taught
            )

        lessons = [
            named_lesson(row)
            for row in resolved_lessons(
                snapshot, date_from=date_from, date_to=date_to, include_cancelled=True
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
                (
                    moved := changes_by_occurrence.get(
                        retirement["lesson_occurrence_id"], {}
                    ).get("replacement_date")
                )
                is not None
                and date_from <= moved < date_to
            )
        ]
        for row in retired_occurrence_lessons(snapshot, retirements).values():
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


class ChangeRequestContext(DomainRead):
    request: ChangeRequestRead
    current_revision: str
    stale: bool
    allowed_decisions: list[Literal["apply", "reject", "withdraw"]]
    before: list["RequestLessonView"]
    after: list["RequestLessonView"]


class RequestLessonView(DomainRead):
    lesson_occurrence_id: UUID
    timetable_version_id: UUID
    scheduled_date: date
    group_id: UUID
    group_name: str
    subject_id: UUID
    subject_name: str
    teacher_id: UUID
    teacher_name: str
    room_id: UUID | None
    room_name: str | None
    starts_at: datetime
    ends_at: datetime
    change_type: Literal["modified", "cancelled"] | None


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
        request = ChangeRequestRead.model_validate(row)
        users = {u["id"]: u for u in current.repo.rows("users")}
        rooms = {r["id"]: r for r in current.repo.rows("rooms")}
        groups = {g["id"]: g for g in current.repo.rows("teaching_groups")}
        subjects = {s["id"]: s for s in current.repo.rows("subjects")}
        versions = {v["id"]: v for v in current.repo.rows("timetable_versions")}
        plans = {p["id"]: p for p in current.repo.rows("teaching_plans")}
        slots = {s["id"]: s for s in current.repo.rows("time_slots")}
        changes = {c.lesson_occurrence_id: c for c in request.changes}
        before: list[RequestLessonView] = []
        after: list[RequestLessonView] = []

        def display_name(identity: UUID) -> str:
            user = users[identity]
            return (
                user["display_name"]
                or " ".join(p for p in (user["first_name"], user["last_name"]) if p)
                or user["username"]
            )

        for original in request.original_lessons:
            occurrence_id = UUID(str(original["lesson_occurrence_id"]))
            version_id = UUID(str(original["timetable_version_id"]))
            group_id = UUID(str(original["group_id"]))
            subject_id = UUID(str(original["subject_id"]))
            teacher_id = UUID(str(original["teacher_id"]))
            room_id = UUID(str(original["room_id"])) if original["room_id"] else None
            data = {
                "lesson_occurrence_id": occurrence_id,
                "timetable_version_id": version_id,
                "scheduled_date": original["scheduled_date"],
                "group_id": group_id,
                "group_name": groups[group_id]["name"],
                "subject_id": subject_id,
                "subject_name": subjects[subject_id]["name"],
                "teacher_id": teacher_id,
                "teacher_name": display_name(teacher_id),
                "room_id": room_id,
                "room_name": rooms[room_id]["name"] if room_id else None,
                "starts_at": original["starts_at"],
                "ends_at": original["ends_at"],
                "change_type": original["change_type"],
            }
            before.append(RequestLessonView.model_validate(data))
            change = changes[occurrence_id]
            base_teacher = UUID(str(original["original_teacher_id"]))
            base_room = (
                UUID(str(original["original_room_id"]))
                if original["original_room_id"]
                else None
            )
            next_teacher = change.replacement_teacher_id or base_teacher
            next_room = change.replacement_room_id if change.room_changed else base_room
            base_start = datetime.fromisoformat(original["original_starts_at"])
            base_end = datetime.fromisoformat(original["original_ends_at"])
            day = change.replacement_date or date.fromisoformat(
                original["scheduled_date"]
            )
            zone = ZoneInfo(plans[versions[version_id]["teaching_plan_id"]]["timezone"])
            slot = slots.get(change.replacement_time_slot_id)
            data.update(
                teacher_id=next_teacher,
                teacher_name=display_name(next_teacher),
                room_id=next_room,
                room_name=rooms[next_room]["name"] if next_room else None,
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
    teacher_name: str | None = None
    room_code: str | None = None
    room_name: str | None = None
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
        if "timetable.substitute" not in fresh.permissions:
            authorize(
                fresh.context_type == "teacher"
                and payload.replace == "room"
                and fresh.user.id
                in {original["teacher_id"], original["original_teacher_id"]},
                "Výběr místnosti je dostupný pouze pro vlastní výuku.",
            )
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
        candidate_teachers = {}
        if payload.replace == "teacher":
            users = current.repo.table("users")
            candidate_ids = {
                choice["id"]
                for choice in sorted(choices, key=lambda row: str(row["id"]))[
                    : payload.max_evaluations
                ]
            }
            candidate_teachers = {
                row["id"]: dict(row)
                for row in current.repo.db.execute(
                    select(
                        users.c.id,
                        users.c.display_name,
                        users.c.first_name,
                        users.c.last_name,
                        users.c.username,
                    ).where(users.c.id.in_(candidate_ids))
                ).mappings()
            }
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
            teacher = candidate_teachers.get(choice["id"], {})
            candidates.append(
                SubstituteRecommendation(
                    change=change,
                    teacher_name=(
                        teacher.get("display_name")
                        or " ".join(
                            part
                            for part in (
                                teacher.get("first_name"),
                                teacher.get("last_name"),
                            )
                            if part
                        )
                        or teacher.get("username")
                        if teacher
                        else None
                    ),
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
        return SubstituteRecommendations(
            revision=snapshot.revision(),
            candidates=candidates[: payload.limit],
            evaluated_candidates=evaluated,
            search_complete=evaluated == len(choices),
        )

    return current.transaction(
        actor,
        "timetable.substitute"
        if "timetable.substitute" in actor.permissions
        else "timetable.read",
        read,
    )
