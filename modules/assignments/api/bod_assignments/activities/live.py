import secrets
from datetime import datetime, timedelta
from typing import Any, ClassVar, Literal
from uuid import UUID

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.repository import DomainRepository
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainRead
from bod_core.domain.services import authorize, instant, require
from bod_core.domain.workflows import audit, check_revision, record_revision, service
from bod_core.modules import hook_results
from bod_core.operations.service import IdempotentCommand, RevisionCommand, execute
from bod_core.users.models import utcnow
from fastapi import APIRouter, Depends, Query
from pydantic import Field

from .models import LiveAnswer, LiveParticipant, LiveSession
from .router import PublicQuestion, manager, permission, student_access

router = APIRouter(
    prefix="/activities/live",
    tags=["live activities"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class CreateLive(IdempotentCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset(
        {"lesson_occurrence_id", "channel_id", "show_leaderboard", "score_speed"}
    )
    version_id: UUID
    lesson_occurrence_id: UUID | None = None
    channel_id: UUID | None = None
    show_leaderboard: bool = False
    score_speed: bool = False


class ControlLive(RevisionCommand):
    action: Literal["start", "open", "close", "reveal", "finish"]
    duration_seconds: int | None = Field(default=None, ge=5, le=3600, strict=True)


class LiveRead(DomainRead):
    id: UUID
    version_id: UUID
    created_by: UUID
    join_code: str | None = None
    lesson_occurrence_id: UUID | None = None
    channel_id: UUID | None = None
    show_leaderboard: bool = False
    score_speed: bool = False
    status: Literal["lobby", "started", "open", "closed", "revealed", "completed"]
    question_index: int
    question_closes_at: datetime | None
    created_at: datetime
    updated_at: datetime
    revision: str


class StudentLiveRead(DomainRead):
    id: UUID
    version_id: UUID
    lesson_occurrence_id: UUID | None
    channel_id: UUID | None
    status: Literal["lobby", "started", "open", "closed", "revealed", "completed"]
    question_index: int
    question_closes_at: datetime | None
    question: PublicQuestion | None
    revealed_correct_option: str | None
    own_answer: str | None
    own_correct: bool | None
    response_distribution: dict[str, int] | None = None
    own_game_points: int | None = None


class LeaderboardEntry(DomainRead):
    student_id: UUID
    name: str
    points: int


class LiveAnswerInput(IdempotentCommand):
    question_index: int = Field(ge=0)
    answer: str = Field(min_length=1, max_length=1000)


class AnswerReceipt(DomainRead):
    accepted: Literal[True] = True
    question_index: int
    received_at: datetime


class JoinByCode(IdempotentCommand):
    code: str = Field(min_length=8, max_length=16, pattern=r"^[A-Za-z0-9_-]+$")


class JoinReceipt(DomainRead):
    session_id: UUID
    joined: Literal[True] = True


class LiveContextRead(DomainRead):
    id: UUID
    version_id: UUID
    status: Literal["lobby", "started", "open", "closed", "revealed", "completed"]
    lesson_occurrence_id: UUID | None
    channel_id: UUID | None


class LiveParticipantRead(DomainRead):
    student_id: UUID
    name: str
    joined_at: datetime


class LiveProjection(DomainRead):
    id: UUID
    status: Literal["lobby", "started", "open", "closed", "revealed", "completed"]
    question_index: int
    question_closes_at: datetime | None
    question: PublicQuestion | None
    revealed_correct_option: str | None
    participant_count: int
    response_count: int
    response_distribution: dict[str, int] | None
    leaderboard: list[LeaderboardEntry] | None


def view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {"revision": record_revision(row)}


def distribution(
    repo: DomainRepository, live: dict[str, Any], question: dict[str, Any] | None
) -> dict[str, int] | None:
    if question is None or live["status"] not in {"open", "closed", "revealed"}:
        return None
    answers = repo.rows(
        "activity_live_answers",
        session_id=live["id"],
        question_index=live["question_index"],
    )
    return {
        option: sum(row["answer"] == option for row in answers)
        for option in question["options"]
    }


def leaderboard(
    repo: DomainRepository, live: dict[str, Any]
) -> list[LeaderboardEntry] | None:
    if not live["show_leaderboard"] or not is_revealed(live):
        return None
    scores: dict[UUID, int] = {}
    for row in repo.rows("activity_live_answers", session_id=live["id"]):
        if row["question_index"] <= live["question_index"]:
            scores[row["student_id"]] = (
                scores.get(row["student_id"], 0) + row["game_points"]
            )
    result = []
    for student_id, points in scores.items():
        user = repo.one("users", id=student_id)
        name = (
            user["display_name"]
            or " ".join(p for p in (user["first_name"], user["last_name"]) if p)
            or user["username"]
        )
        result.append(LeaderboardEntry(student_id=student_id, name=name, points=points))
    return sorted(result, key=lambda row: (-row.points, row.name, str(row.student_id)))


def is_revealed(live: dict[str, Any]) -> bool:
    return bool(
        live["status"] == "revealed"
        or (
            live["status"] == "completed"
            and live["question_index"] >= 0
            and live["last_revealed_index"] == live["question_index"]
        )
    )


def owner_access(
    repo: DomainRepository, actor: AccessContext, session: dict[str, Any]
) -> dict[str, Any]:
    version = repo.one("activity_versions", id=session["version_id"])
    authorize(
        manager(actor, version)
        and (
            "activities.manage" in actor.permissions
            or session["created_by"] == actor.user.id
        ),
        "Relaci spravuje její autor.",
    )
    return version


def participant_access(
    repo: DomainRepository,
    actor: AccessContext,
    session: dict[str, Any],
    *,
    joined: bool = True,
) -> dict[str, Any]:
    version = repo.one("activity_versions", id=session["version_id"])
    authorize(student_access(actor, version, mode="live"), "Relace ti není určena.")
    if joined:
        authorize(
            bool(
                repo.rows(
                    "activity_live_participants",
                    session_id=session["id"],
                    student_id=actor.user.id,
                )
            ),
            "Nejsi připojen k relaci.",
        )
    return version


@router.post("", response_model=LiveRead, status_code=201)
def create_live(
    payload: CreateLive, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "activity_live_sessions", LiveSession, "activities.write"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        version = current.repo.one("activity_versions", id=payload.version_id)
        authorize(manager(fresh, version), "Aktivita patří jinému učiteli.")

        def apply() -> dict[str, Any]:
            require(
                version["status"] == "published" and version["delivery_mode"] == "live",
                "Živá relace vyžaduje zveřejněnou aktivitu.",
            )
            require(
                version["kind"] == "quiz"
                or not (payload.show_leaderboard or payload.score_speed),
                "Anketa nepodporuje herní bodování.",
            )
            if payload.lesson_occurrence_id is not None:
                checks = hook_results(
                    "activities.validate_lesson_link",
                    current.repo,
                    fresh,
                    version,
                    payload.lesson_occurrence_id,
                )
                require(
                    len(checks) == 1 and checks[0] is True,
                    "Hodina neodpovídá aktivitě nebo není dostupná.",
                    reason="activity_lesson_link_invalid",
                )
            if payload.channel_id is not None:
                checks = hook_results(
                    "activities.validate_channel_link",
                    current.repo,
                    fresh,
                    version,
                    payload.channel_id,
                )
                require(
                    len(checks) == 1 and checks[0] is True,
                    "Kanál neodpovídá aktivitě nebo není dostupný.",
                    reason="activity_channel_link_invalid",
                )
            entity = LiveSession(
                version_id=payload.version_id,
                created_by=fresh.user.id,
                join_code=secrets.token_urlsafe(6),
                lesson_occurrence_id=payload.lesson_occurrence_id,
                channel_id=payload.channel_id,
                show_leaderboard=payload.show_leaderboard,
                score_speed=payload.score_speed,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "activities.live_created", entity)
            return LiveRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo, fresh, payload, "activities.live_create", None, apply
        )

    return current.transaction(actor, permission(actor), action)


@router.post("/join-by-code", response_model=JoinReceipt)
def join_by_code(
    payload: JoinByCode, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "activity_live_sessions", LiveSession, "activities.respond"
    )

    def lookup(fresh: AccessContext) -> UUID:
        rows = current.repo.rows("activity_live_sessions", join_code=payload.code)
        authorize(bool(rows), "Relace není dostupná.")
        participant_access(current.repo, fresh, rows[0], joined=False)
        return UUID(str(rows[0]["id"]))

    session_id = current.transaction(actor, "activities.respond", lookup)
    join_live(
        session_id, IdempotentCommand(command_id=payload.command_id), actor, session
    )
    return JoinReceipt(session_id=session_id)


@router.get("/contexts", response_model=list[LiveContextRead])
def context_sessions(
    actor: CurrentContextDep,
    session: SessionDep,
    lesson_occurrence_id: UUID | None = None,
    channel_id: UUID | None = None,
) -> object:
    current = service(session, "activity_live_sessions", LiveSession, "activities.read")
    require(
        (lesson_occurrence_id is None) != (channel_id is None),
        "Zvolte jednu hodinu nebo kanál.",
    )
    access_permission = next(
        (
            p
            for p in (
                "activities.manage",
                "activities.write",
                "activities.read",
                "activities.respond",
            )
            if p in actor.permissions
        ),
        "activities.read",
    )

    def read(fresh: AccessContext) -> list[LiveContextRead]:
        if channel_id is not None:
            authorize(
                hook_results(
                    "activities.can_view_channel", current.repo, fresh, channel_id
                )
                == [True],
                "Kanál není dostupný.",
            )
        rows = current.repo.rows(
            "activity_live_sessions",
            **(
                {"channel_id": channel_id}
                if channel_id
                else {"lesson_occurrence_id": lesson_occurrence_id}
            ),
        )
        result = []
        for live in rows:
            version = current.repo.one("activity_versions", id=live["version_id"])
            if not (
                student_access(fresh, version, mode="live")
                or (
                    manager(fresh, version)
                    and (
                        "activities.manage" in fresh.permissions
                        or live["created_by"] == fresh.user.id
                    )
                )
            ):
                continue
            data = dict(live)
            if data["channel_id"] is not None and hook_results(
                "activities.can_view_channel", current.repo, fresh, data["channel_id"]
            ) != [True]:
                data["channel_id"] = None
            result.append(LiveContextRead.model_validate(data))
        return result

    return current.transaction(actor, access_permission, read)


class LiveProgress(DomainRead):
    session: LiveRead
    participant_count: int
    response_count: int


@router.get("/{session_id}/host", response_model=LiveProgress)
def host_state(
    session_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "activity_live_sessions", LiveSession, "activities.write"
    )

    def read(fresh: AccessContext) -> LiveProgress:
        live = current.repo.one("activity_live_sessions", id=session_id)
        owner_access(current.repo, fresh, live)
        participants = current.repo.rows(
            "activity_live_participants", session_id=session_id
        )
        answers = current.repo.rows(
            "activity_live_answers",
            session_id=session_id,
            question_index=live["question_index"],
        )
        return LiveProgress(
            session=LiveRead.model_validate(view(live)),
            participant_count=len(participants),
            response_count=len(answers),
        )

    return current.transaction(actor, permission(actor), read)


@router.post("/{session_id}/join-code", response_model=LiveRead)
def ensure_join_code(
    session_id: UUID,
    payload: RevisionCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "activity_live_sessions", LiveSession, "activities.write"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        owner_access(
            current.repo,
            fresh,
            current.repo.one("activity_live_sessions", id=session_id),
        )

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(LiveSession, {"id": session_id})
            before = entity.model_dump()
            owner_access(current.repo, fresh, before)
            check_revision(payload, before)
            require(entity.status != "completed", "Relace je ukončena.")
            if entity.join_code is None:
                entity.join_code = secrets.token_urlsafe(6)
                entity.updated_at = utcnow()
                current.repo.add(entity)
                current.repo.flush()
                audit(
                    current, fresh, "activities.live_join_code_created", entity, before
                )
            return LiveRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo, fresh, payload, "activities.live_join_code", session_id, apply
        )

    return current.transaction(actor, permission(actor), action)


@router.get("/{session_id}/participants", response_model=list[LiveParticipantRead])
def participants(
    session_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session, "activity_live_sessions", LiveSession, "activities.write"
    )

    def read(fresh: AccessContext) -> list[dict[str, Any]]:
        live = current.repo.one("activity_live_sessions", id=session_id)
        owner_access(current.repo, fresh, live)
        rows = sorted(
            current.repo.rows("activity_live_participants", session_id=session_id),
            key=lambda row: (row["joined_at"], str(row["student_id"])),
        )[offset : offset + limit]
        users = {
            u["id"]: u
            for u in current.repo.rows("users")
            if u["id"] in {row["student_id"] for row in rows}
        }
        return [
            row
            | {
                "name": users[row["student_id"]]["display_name"]
                or " ".join(
                    p
                    for p in (
                        users[row["student_id"]]["first_name"],
                        users[row["student_id"]]["last_name"],
                    )
                    if p
                )
                or users[row["student_id"]]["username"]
            }
            for row in rows
        ]

    return current.transaction(actor, permission(actor), read)


@router.get("/{session_id}/projection", response_model=LiveProjection)
def projection(
    session_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "activity_live_sessions", LiveSession, "activities.read")
    access_permission = next(
        (
            p
            for p in (
                "activities.manage",
                "activities.write",
                "activities.read",
                "activities.respond",
            )
            if p in actor.permissions
        ),
        "activities.read",
    )

    def read(fresh: AccessContext) -> LiveProjection:
        live = current.repo.one("activity_live_sessions", id=session_id)
        version = current.repo.one("activity_versions", id=live["version_id"])
        if manager(fresh, version):
            owner_access(current.repo, fresh, live)
        else:
            participant_access(current.repo, fresh, live, joined=False)
        question = (
            version["questions"][live["question_index"]]
            if live["question_index"] >= 0
            else None
        )
        return LiveProjection(
            id=session_id,
            status=live["status"],
            question_index=live["question_index"],
            question_closes_at=live["question_closes_at"],
            question=PublicQuestion.model_validate(question)
            if question and live["status"] in {"open", "closed", "revealed"}
            else None,
            revealed_correct_option=question["correct_option"]
            if question and is_revealed(live)
            else None,
            participant_count=len(
                current.repo.rows("activity_live_participants", session_id=session_id)
            ),
            response_count=len(
                current.repo.rows(
                    "activity_live_answers",
                    session_id=session_id,
                    question_index=live["question_index"],
                )
            ),
            response_distribution=distribution(current.repo, live, question),
            leaderboard=leaderboard(current.repo, live),
        )

    return current.transaction(actor, access_permission, read)


@router.post("/{session_id}/control", response_model=LiveRead)
def control_live(
    session_id: UUID,
    payload: ControlLive,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "activity_live_sessions", LiveSession, "activities.write"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        owner_access(
            current.repo,
            fresh,
            current.repo.one("activity_live_sessions", id=session_id),
        )

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(LiveSession, {"id": session_id})
            before = entity.model_dump()
            version = owner_access(current.repo, fresh, before)
            check_revision(payload, before)
            if payload.action == "start":
                require(
                    payload.duration_seconds is None and entity.status == "lobby",
                    "Zahájit lze pouze relaci v čekárně.",
                    reason="activity_live_start_invalid",
                )
                entity.status = "started"
            elif payload.action == "open":
                require(
                    entity.status in {"lobby", "started", "revealed"}
                    and payload.duration_seconds is not None,
                    "Další otázku lze otevřít z čekárny nebo po odhalení.",
                )
                require(
                    entity.question_index + 1 < len(version["questions"]),
                    "Další otázka neexistuje.",
                )
                assert payload.duration_seconds is not None
                entity.question_index += 1
                entity.question_opened_at = utcnow()
                entity.question_closes_at = entity.question_opened_at + timedelta(
                    seconds=payload.duration_seconds
                )
                entity.status = "open"
            elif payload.action == "close":
                require(
                    payload.duration_seconds is None and entity.status == "open",
                    "Uzavřít lze pouze otevřenou otázku.",
                )
                entity.status = "closed"
            elif payload.action == "reveal":
                require(
                    payload.duration_seconds is None and entity.status == "closed",
                    "Odpověď lze odhalit až po uzavření otázky.",
                )
                entity.status = "revealed"
                entity.last_revealed_index = entity.question_index
            else:
                require(
                    payload.duration_seconds is None
                    and entity.status in {"lobby", "started", "closed", "revealed"},
                    "Relaci nejprve uzavři.",
                )
                entity.status = "completed"
            entity.updated_at = utcnow()
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "activities.live_controlled", entity, before)
            return LiveRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo, fresh, payload, "activities.live_control", session_id, apply
        )

    return current.transaction(actor, permission(actor), action)


@router.post("/{session_id}/join", response_model=dict[str, bool])
def join_live(
    session_id: UUID,
    payload: IdempotentCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "activity_live_sessions", LiveSession, "activities.respond"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        participant_access(
            current.repo,
            fresh,
            current.repo.one("activity_live_sessions", id=session_id),
            joined=False,
        )

        def apply() -> dict[str, Any]:
            live = current.repo.one("activity_live_sessions", id=session_id)
            participant_access(current.repo, fresh, live, joined=False)
            require(live["status"] != "completed", "Relace je ukončena.")
            if not current.repo.rows(
                "activity_live_participants",
                session_id=session_id,
                student_id=fresh.user.id,
            ):
                entity = LiveParticipant(
                    session_id=session_id, student_id=fresh.user.id
                )
                current.repo.add(entity)
                current.repo.flush()
                audit(current, fresh, "activities.live_joined", entity)
            return {"joined": True}

        return execute(
            current.repo, fresh, payload, "activities.live_join", session_id, apply
        )

    return current.transaction(actor, "activities.respond", action)


@router.get("/{session_id}", response_model=StudentLiveRead)
def live_state(
    session_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "activity_live_sessions", LiveSession, "activities.respond"
    )

    def read(fresh: AccessContext) -> StudentLiveRead:
        live = current.repo.one("activity_live_sessions", id=session_id)
        version = participant_access(current.repo, fresh, live)
        question = (
            version["questions"][live["question_index"]]
            if live["question_index"] >= 0
            else None
        )
        answers = current.repo.rows(
            "activity_live_answers",
            session_id=session_id,
            student_id=fresh.user.id,
            question_index=live["question_index"],
        )
        revealed = is_revealed(live)
        return StudentLiveRead(
            id=session_id,
            version_id=live["version_id"],
            lesson_occurrence_id=live["lesson_occurrence_id"],
            channel_id=(
                live["channel_id"]
                if live["channel_id"] is not None
                and hook_results(
                    "activities.can_view_channel",
                    current.repo,
                    fresh,
                    live["channel_id"],
                )
                == [True]
                else None
            ),
            status=live["status"],
            question_index=live["question_index"],
            question_closes_at=live["question_closes_at"],
            question=PublicQuestion.model_validate(question)
            if question and live["status"] in {"open", "closed", "revealed"}
            else None,
            revealed_correct_option=question["correct_option"]
            if question and revealed
            else None,
            own_answer=answers[0]["answer"] if answers else None,
            own_correct=answers[0]["correct"] if answers and revealed else None,
            response_distribution=distribution(current.repo, live, question),
            own_game_points=answers[0]["game_points"]
            if answers and revealed and version["kind"] == "quiz"
            else None,
        )

    return current.transaction(actor, "activities.respond", read)


@router.post("/{session_id}/answers", response_model=AnswerReceipt, status_code=201)
def answer_live(
    session_id: UUID,
    payload: LiveAnswerInput,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "activity_live_sessions", LiveSession, "activities.respond"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        participant_access(
            current.repo,
            fresh,
            current.repo.one("activity_live_sessions", id=session_id),
        )

        def apply() -> dict[str, Any]:
            live = current.repo.one("activity_live_sessions", id=session_id)
            version = participant_access(current.repo, fresh, live)
            now = utcnow()
            require(
                live["status"] == "open"
                and live["question_index"] == payload.question_index
                and live["question_closes_at"] is not None
                and now <= instant(live["question_closes_at"]),
                "Otázka není otevřená nebo vypršel její čas.",
                reason="activity_live_question_closed",
            )
            question = version["questions"][payload.question_index]
            require(
                payload.answer in question["options"], "Odpověď nepatří mezi možnosti."
            )
            require(
                not current.repo.rows(
                    "activity_live_answers",
                    session_id=session_id,
                    student_id=fresh.user.id,
                    question_index=payload.question_index,
                ),
                "Odpověď již byla přijata.",
            )
            entity = LiveAnswer(
                session_id=session_id,
                student_id=fresh.user.id,
                question_index=payload.question_index,
                answer=payload.answer,
                correct=(
                    payload.answer == question["correct_option"]
                    if version["kind"] == "quiz"
                    else None
                ),
                received_at=now,
            )
            if entity.correct:
                entity.game_points = 100
                if live["score_speed"] and live["question_opened_at"] is not None:
                    opened = instant(live["question_opened_at"])
                    closes = instant(live["question_closes_at"])
                    duration = (closes - opened).total_seconds()
                    if duration > 0:
                        entity.game_points += round(
                            100
                            * max(
                                0.0, min(1.0, (closes - now).total_seconds() / duration)
                            )
                        )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "activities.live_answered", entity)
            return AnswerReceipt(
                question_index=payload.question_index, received_at=now
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "activities.live_answer", session_id, apply
        )

    return current.transaction(actor, "activities.respond", action)
