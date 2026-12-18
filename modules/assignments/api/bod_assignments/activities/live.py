from datetime import datetime
from typing import Any, ClassVar, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainRead
from bod_core.domain.service import authorize
from bod_core.domain.workflows import record_revision
from bod_core.operations.schemas import IdempotentCommand, RevisionCommand
from pydantic import Field

from .schemas import PublicQuestion
from .service import manager, student_access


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
    title: str
    created_at: datetime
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
        user = repo.one("people", id=student_id)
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
                    student_id=actor.person_id,
                )
            ),
            "Nejsi připojen k relaci.",
        )
    return version


class LiveCatalogPage(DomainRead):
    items: list[LiveContextRead]
    next_cursor: UUID | None
    has_more: bool


LiveAction = Literal["start", "open", "close", "reveal", "finish"]


def allowed_actions(live: dict[str, Any], question_count: int) -> list[LiveAction]:
    actions: list[LiveAction] = []
    if live["status"] == "lobby":
        actions.append("start")
    if live["status"] in {"lobby", "started", "revealed"} and (
        live["question_index"] + 1 < question_count
    ):
        actions.append("open")
    if live["status"] == "open":
        actions.append("close")
    if live["status"] == "closed":
        actions.append("reveal")
    if live["status"] in {"lobby", "started", "closed", "revealed"}:
        actions.append("finish")
    return actions


class LiveProgress(DomainRead):
    title: str
    question_count: int
    allowed_actions: list[LiveAction]
    can_open_next: bool
    session: LiveRead
    participant_count: int
    response_count: int
