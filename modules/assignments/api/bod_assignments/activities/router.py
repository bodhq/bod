from datetime import datetime
from typing import Any, ClassVar, Literal
from uuid import UUID, uuid4

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.repository import DomainRepository
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.services import authorize, instant, require
from bod_core.domain.workflows import audit, check_revision, record_revision, service
from bod_core.modules import run_hooks
from bod_core.notifications.service import emit
from bod_core.operations.service import IdempotentCommand, RevisionCommand, execute
from bod_core.users.models import utcnow
from bod_school.audiences import teaches_group
from bod_school.parent_access import school_today
from bod_school.repository import group_students
from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import select

from .models import ActivityAttempt, ActivityVersion

router = APIRouter(
    prefix="/activities",
    tags=["activities"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class Question(DomainInput):
    id: str = Field(pattern=r"^[a-z][a-z0-9_]{0,63}$")
    prompt: str = Field(min_length=1, max_length=2000)
    options: list[str] = Field(min_length=2, max_length=20)
    correct_option: str | None = Field(default=None, min_length=1, max_length=1000)


class PublicQuestion(DomainRead):
    id: str
    prompt: str
    options: list[str]


class CreateActivity(IdempotentCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset(
        {"kind", "delivery_mode"}
    )
    legacy_default_field_sets: ClassVar[tuple[frozenset[str], ...]] = (
        frozenset({"kind"}),
        frozenset({"delivery_mode"}),
    )
    group_id: UUID
    subject_id: UUID
    title: str = Field(min_length=1, max_length=200)
    kind: Literal["quiz", "poll"] = "quiz"
    questions: list[Question] = Field(min_length=1, max_length=100)
    due_at: datetime
    max_attempts: int = Field(default=1, ge=1, le=20, strict=True)
    delivery_mode: Literal["self", "live"] = "self"


class CreateActivityRevision(RevisionCommand):
    title: str = Field(min_length=1, max_length=200)
    questions: list[Question] = Field(min_length=1, max_length=100)
    due_at: datetime
    max_attempts: int = Field(default=1, ge=1, le=20, strict=True)


class ActivityRead(DomainRead):
    id: UUID
    activity_id: UUID
    number: int
    group_id: UUID
    subject_id: UUID
    title: str
    kind: Literal["quiz", "poll"]
    questions: list[Question]
    due_at: datetime
    max_attempts: int
    delivery_mode: Literal["self", "live"]
    status: Literal["draft", "published"]
    created_by: UUID
    created_at: datetime
    published_at: datetime | None
    revision: str


class StudentActivityRead(DomainRead):
    id: UUID
    activity_id: UUID
    number: int
    group_id: UUID
    subject_id: UUID
    title: str
    kind: Literal["quiz", "poll"]
    questions: list[PublicQuestion]
    due_at: datetime
    max_attempts: int
    delivery_mode: Literal["self"]
    status: Literal["published"]


class AttemptRead(DomainRead):
    id: UUID
    version_id: UUID
    student_id: UUID
    number: int
    answers: dict[str, str]
    status: Literal["in_progress", "submitted"]
    points: int | None
    created_at: datetime
    submitted_at: datetime | None
    revision: str


class SaveAttempt(RevisionCommand):
    answers: dict[str, str]


def view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {"revision": record_revision(row)}


def manager(actor: AccessContext, row: dict[str, Any]) -> bool:
    return "activities.manage" in actor.permissions or (
        "activities.write" in actor.permissions and row["created_by"] == actor.user.id
    )


def permission(actor: AccessContext) -> str:
    return (
        "activities.write"
        if "activities.write" in actor.permissions
        else "activities.manage"
    )


def validate_answers(questions: list[dict[str, Any]], answers: dict[str, str]) -> None:
    lookup = {question["id"]: question for question in questions}
    require(
        set(answers) <= set(lookup),
        "Odpověď obsahuje neznámou otázku.",
        reason="activity_unknown_question",
    )
    require(
        all(answer in lookup[key]["options"] for key, answer in answers.items()),
        "Odpověď nepatří mezi možnosti.",
        reason="activity_answer_invalid",
    )


def student_access(
    actor: AccessContext,
    version: dict[str, Any],
    *,
    mode: Literal["self", "live"] = "self",
) -> bool:
    return (
        actor.context_type == "student"
        and version["delivery_mode"] == mode
        and version["status"] == "published"
        and str(actor.user.id) in version["recipient_ids"]
    )


def media_authorize(
    repo: DomainRepository,
    actor: AccessContext,
    source_type: str,
    source_id: UUID,
    write: bool,
) -> bool | None:
    if source_type != "activity_versions":
        return None
    rows = repo.rows("activity_versions", id=source_id)
    if not rows:
        return False
    version = rows[0]
    return not write and (
        manager(actor, version)
        or (
            bool({"activities.read", "activities.respond"} & actor.permissions)
            and student_access(actor, version, mode=version["delivery_mode"])
        )
    )


@router.post("/versions", response_model=ActivityRead, status_code=201)
def create_activity(
    payload: CreateActivity, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "activity_versions", ActivityVersion, "activities.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        day = school_today(current.repo)
        authorize(
            "activities.manage" in fresh.permissions
            or teaches_group(
                current.repo, fresh, payload.group_id, day, payload.subject_id
            ),
            "Aktivita se týká cizí výuky.",
        )

        def apply() -> dict[str, Any]:
            require(
                payload.kind != "poll" or payload.delivery_mode == "live",
                "Běžnou anketu vytvoř ve formulářích.",
                reason="activity_poll_use_forms",
            )
            day = school_today(current.repo)
            group = current.repo.one("teaching_groups", id=payload.group_id)
            year = current.repo.one("school_years", id=group["school_year_id"])
            current.repo.one("subjects", id=payload.subject_id)
            authorize(
                "activities.manage" in fresh.permissions
                or teaches_group(
                    current.repo, fresh, payload.group_id, day, payload.subject_id
                ),
                "Aktivita se týká cizí výuky.",
            )
            require(
                year["starts_on"] <= day < year["ends_on"],
                "Skupina nepatří do aktuálního školního roku.",
            )
            require(
                payload.due_at.tzinfo is not None
                and instant(payload.due_at) > utcnow(),
                "Termín musí být v budoucnosti a obsahovat časové pásmo.",
            )
            require(
                len({question.id for question in payload.questions})
                == len(payload.questions),
                "Identifikátory otázek musí být jedinečné.",
            )
            for question in payload.questions:
                require(
                    len(set(question.options)) == len(question.options)
                    and all(
                        0 < len(option.strip()) <= 1000 for option in question.options
                    )
                    and (
                        question.correct_option in question.options
                        if payload.kind == "quiz"
                        else question.correct_option is None
                    ),
                    "Otázka musí obsahovat jedinečné možnosti a správnou odpověď.",
                )
            entity = ActivityVersion(
                **payload.model_dump(exclude={"command_id"}),
                activity_id=uuid4(),
                created_by=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "activities.version_created", entity)
            return ActivityRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo, fresh, payload, "activities.version_create", None, apply
        )

    return current.transaction(actor, permission(actor), action)


@router.post(
    "/versions/{version_id}/revisions", response_model=ActivityRead, status_code=201
)
def create_activity_revision(
    version_id: UUID,
    payload: CreateActivityRevision,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "activity_versions", ActivityVersion, "activities.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(
            manager(fresh, current.repo.one("activity_versions", id=version_id)),
            "Aktivita patří jinému učiteli.",
        )

        def apply() -> dict[str, Any]:
            source = current.repo.one("activity_versions", id=version_id)
            authorize(manager(fresh, source), "Aktivita patří jinému učiteli.")
            check_revision(payload, source)
            versions = current.repo.rows(
                "activity_versions", activity_id=source["activity_id"]
            )
            require(
                source["status"] == "published"
                and source["number"] == max(v["number"] for v in versions)
                and not any(v["status"] == "draft" for v in versions),
                "Novou verzi lze založit z poslední zveřejněné verze.",
                reason="activity_revision_source_invalid",
            )
            day = school_today(current.repo)
            authorize(
                "activities.manage" in fresh.permissions
                or teaches_group(
                    current.repo, fresh, source["group_id"], day, source["subject_id"]
                ),
                "Aktivita se týká cizí výuky.",
            )
            require(
                instant(payload.due_at) > utcnow(), "Termín musí být v budoucnosti."
            )
            require(
                len({question.id for question in payload.questions})
                == len(payload.questions),
                "Identifikátory otázek musí být jedinečné.",
            )
            for question in payload.questions:
                require(
                    len(set(question.options)) == len(question.options)
                    and all(
                        0 < len(option.strip()) <= 1000 for option in question.options
                    )
                    and (
                        question.correct_option in question.options
                        if source["kind"] == "quiz"
                        else question.correct_option is None
                    ),
                    "Otázka musí obsahovat jedinečné možnosti a správnou odpověď.",
                )
            entity = ActivityVersion(
                activity_id=source["activity_id"],
                number=source["number"] + 1,
                group_id=source["group_id"],
                subject_id=source["subject_id"],
                kind=source["kind"],
                delivery_mode=source["delivery_mode"],
                title=payload.title,
                questions=[
                    question.model_dump(mode="json") for question in payload.questions
                ],
                due_at=payload.due_at,
                max_attempts=payload.max_attempts,
                created_by=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "activities.version_created", entity)
            return ActivityRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo,
            fresh,
            payload,
            "activities.version_revision",
            version_id,
            apply,
        )

    return current.transaction(actor, permission(actor), action)


@router.post("/versions/{version_id}/publish", response_model=ActivityRead)
def publish_activity(
    version_id: UUID,
    payload: RevisionCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "activity_versions", ActivityVersion, "activities.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(
            manager(fresh, current.repo.one("activity_versions", id=version_id)),
            "Aktivita patří jinému učiteli.",
        )

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(ActivityVersion, {"id": version_id})
            before = entity.model_dump()
            authorize(manager(fresh, before), "Aktivita patří jinému učiteli.")
            check_revision(payload, before)
            day = school_today(current.repo)
            authorize(
                "activities.manage" in fresh.permissions
                or teaches_group(
                    current.repo, fresh, entity.group_id, day, entity.subject_id
                ),
                "Aktivita se týká cizí výuky.",
            )
            require(
                entity.status == "draft" and instant(entity.due_at) > utcnow(),
                "Zveřejnit lze pouze koncept před termínem.",
            )
            recipients = group_students(current.repo, entity.group_id, day)
            require(bool(recipients), "Skupina nemá k datu žádné žáky.")
            entity.recipient_ids = sorted(map(str, recipients))
            entity.status, entity.published_at = "published", utcnow()
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "activities.version_published", entity, before)
            emit(
                current.repo,
                key="activities:published:" + str(entity.id),
                event_type="activities.published",
                source_type="activity_versions",
                source_id=str(entity.id),
                parameters={"version_id": str(entity.id)},
                recipients=recipients,
            )
            run_hooks(
                "communication.context_published",
                current.repo,
                fresh,
                "activity_versions",
                entity.id,
            )
            return ActivityRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo,
            fresh,
            payload,
            "activities.version_publish",
            version_id,
            apply,
        )

    return current.transaction(actor, permission(actor), action)


@router.get("/versions", response_model=list[StudentActivityRead])
def student_activities(
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, "activity_versions", ActivityVersion, "activities.read")

    def read(fresh: AccessContext) -> list[StudentActivityRead]:
        authorize(fresh.context_type == "student", "Přehled je určen žákovi.")
        table = current.repo.table("activity_versions")
        rows = current.repo.db.execute(
            select(table)
            .where(
                table.c.status == "published",
                table.c.delivery_mode == "self",
                table.c.recipient_ids.contains([str(fresh.user.id)]),
            )
            .order_by(table.c.due_at, table.c.id)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [StudentActivityRead.model_validate(dict(row)) for row in rows]

    return current.transaction(actor, "activities.read", read)


@router.get("/versions/{version_id}/attempts", response_model=list[AttemptRead])
def own_attempts(
    version_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=20),
) -> object:
    current = service(
        session, "activity_versions", ActivityVersion, "activities.respond"
    )

    def read(fresh: AccessContext) -> list[AttemptRead]:
        version = current.repo.one("activity_versions", id=version_id)
        authorize(student_access(fresh, version), "Aktivita ti není určena.")
        table = current.repo.table("activity_attempts")
        rows = current.repo.db.execute(
            select(table)
            .where(
                table.c.version_id == version_id, table.c.student_id == fresh.user.id
            )
            .order_by(table.c.number)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [AttemptRead.model_validate(view(dict(row))) for row in rows]

    return current.transaction(actor, "activities.respond", read)


@router.post(
    "/versions/{version_id}/attempts", response_model=AttemptRead, status_code=201
)
def start_attempt(
    version_id: UUID,
    payload: IdempotentCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "activity_versions", ActivityVersion, "activities.respond"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(
            student_access(fresh, current.repo.one("activity_versions", id=version_id)),
            "Aktivita ti není určena.",
        )

        def apply() -> dict[str, Any]:
            version = current.repo.one("activity_versions", id=version_id)
            authorize(student_access(fresh, version), "Aktivita ti není určena.")
            require(utcnow() <= instant(version["due_at"]), "Termín aktivity uplynul.")
            attempts = current.repo.rows(
                "activity_attempts", version_id=version_id, student_id=fresh.user.id
            )
            require(
                not any(row["status"] == "in_progress" for row in attempts),
                "Již máš rozepsaný pokus.",
            )
            require(
                len(attempts) < version["max_attempts"], "Byl vyčerpán počet pokusů."
            )
            entity = ActivityAttempt(
                version_id=version_id,
                student_id=fresh.user.id,
                number=len(attempts) + 1,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "activities.attempt_started", entity)
            return AttemptRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo, fresh, payload, "activities.attempt_start", version_id, apply
        )

    return current.transaction(actor, "activities.respond", action)


@router.post("/attempts/{attempt_id}/save", response_model=AttemptRead)
def save_attempt(
    attempt_id: UUID,
    payload: SaveAttempt,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "activity_versions", ActivityVersion, "activities.respond"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        attempt = current.repo.one("activity_attempts", id=attempt_id)
        authorize(
            attempt["student_id"] == fresh.user.id
            and student_access(
                fresh, current.repo.one("activity_versions", id=attempt["version_id"])
            ),
            "Pokus není dostupný.",
        )

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(ActivityAttempt, {"id": attempt_id})
            before = entity.model_dump()
            version = current.repo.one("activity_versions", id=entity.version_id)
            authorize(
                entity.student_id == fresh.user.id and student_access(fresh, version),
                "Pokus není dostupný.",
            )
            check_revision(payload, before)
            require(
                entity.status == "in_progress"
                and utcnow() <= instant(version["due_at"]),
                "Pokus již nelze upravit.",
            )
            validate_answers(version["questions"], payload.answers)
            entity.answers = payload.answers
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "activities.attempt_saved", entity, before)
            return AttemptRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo, fresh, payload, "activities.attempt_save", attempt_id, apply
        )

    return current.transaction(actor, "activities.respond", action)


@router.post("/attempts/{attempt_id}/submit", response_model=AttemptRead)
def submit_attempt(
    attempt_id: UUID,
    payload: RevisionCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "activity_versions", ActivityVersion, "activities.respond"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        attempt = current.repo.one("activity_attempts", id=attempt_id)
        authorize(
            attempt["student_id"] == fresh.user.id
            and student_access(
                fresh, current.repo.one("activity_versions", id=attempt["version_id"])
            ),
            "Pokus není dostupný.",
        )

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(ActivityAttempt, {"id": attempt_id})
            before = entity.model_dump()
            version = current.repo.one("activity_versions", id=entity.version_id)
            authorize(
                entity.student_id == fresh.user.id and student_access(fresh, version),
                "Pokus není dostupný.",
            )
            check_revision(payload, before)
            require(
                entity.status == "in_progress"
                and utcnow() <= instant(version["due_at"]),
                "Pokus již nelze odevzdat.",
            )
            validate_answers(version["questions"], entity.answers)
            require(
                set(entity.answers)
                == {question["id"] for question in version["questions"]},
                "Vyplň všechny otázky.",
            )
            entity.points = (
                sum(
                    entity.answers[question["id"]] == question["correct_option"]
                    for question in version["questions"]
                )
                if version["kind"] == "quiz"
                else None
            )
            entity.status, entity.submitted_at = "submitted", utcnow()
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "activities.attempt_submitted", entity, before)
            return AttemptRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo, fresh, payload, "activities.attempt_submit", attempt_id, apply
        )

    return current.transaction(actor, "activities.respond", action)
