from typing import Any, Literal
from uuid import UUID, uuid4

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.repository import DomainRepository
from bod_core.domain.router import domain_router
from bod_core.domain.service import authorize, instant, require
from bod_core.domain.workflows import audit, check_revision, service
from bod_core.modules import run_hooks
from bod_core.notifications.service import emit
from bod_core.operations.schemas import IdempotentCommand, RevisionCommand
from bod_core.operations.service import execute
from bod_core.users.models import utcnow
from bod_school.audiences import teaches_group
from bod_school.parent_access import school_today
from bod_school.repository import group_students
from fastapi import Query
from sqlalchemy import and_, or_, select

from .models import ActivityAttempt, ActivityVersion
from .schemas import (
    ActivityCatalogPage,
    ActivityRead,
    AttemptRead,
    CreateActivity,
    CreateActivityRevision,
    SaveAttempt,
    StudentActivityRead,
    TeacherActivityRead,
    UpdateActivityDraft,
)
from .service import (
    catalog_item,
    manager,
    permission,
    student_access,
    validate_answers,
    validate_content,
    view,
)

router = domain_router("/activities", "activities")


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
            validate_content(payload, payload.kind)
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
                and source["archived_at"] is None
                and source["number"]
                == max(v["number"] for v in versions if v["status"] == "published")
                and not any(
                    v["status"] == "draft" and v["archived_at"] is None
                    for v in versions
                ),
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
            validate_content(payload, source["kind"])
            entity = ActivityVersion(
                activity_id=source["activity_id"],
                number=max(v["number"] for v in versions) + 1,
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
                entity.status == "draft"
                and entity.archived_at is None
                and instant(entity.due_at) > utcnow(),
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
                recipient_kind="person",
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


@router.get("/catalog", response_model=ActivityCatalogPage)
def teacher_catalog(
    actor: CurrentContextDep,
    session: SessionDep,
    cursor: UUID | None = None,
    limit: int = Query(50, ge=1, le=100),
    status: Literal["draft", "published"] | None = None,
    include_archived: bool = False,
    own_only: bool = True,
) -> object:
    current = service(session, "activity_versions", ActivityVersion, "activities.write")

    def read(fresh: AccessContext) -> ActivityCatalogPage:
        authorize(
            own_only or "activities.manage" in fresh.permissions,
            "Katalog školy vyžaduje správu aktivit.",
        )
        table = current.repo.table("activity_versions")
        statement = select(table)
        if own_only or "activities.manage" not in fresh.permissions:
            statement = statement.where(table.c.created_by == fresh.user.id)
        if not include_archived:
            statement = statement.where(table.c.archived_at.is_(None))
        if status is not None:
            statement = statement.where(table.c.status == status)
        if cursor is not None:
            previous = current.repo.one("activity_versions", id=cursor)
            authorize(manager(fresh, previous), "Kurzor patří jinému učiteli.")
            statement = statement.where(
                or_(
                    table.c.created_at < previous["created_at"],
                    and_(
                        table.c.created_at == previous["created_at"],
                        table.c.id < cursor,
                    ),
                )
            )
        rows = list(
            current.repo.db.execute(
                statement.order_by(table.c.created_at.desc(), table.c.id.desc()).limit(
                    limit + 1
                )
            ).mappings()
        )
        day = school_today(current.repo)
        items = [
            catalog_item(current.repo, fresh, dict(row), day) for row in rows[:limit]
        ]
        return ActivityCatalogPage(
            items=items,
            next_cursor=items[-1].id if len(rows) > limit else None,
            has_more=len(rows) > limit,
        )

    return current.transaction(actor, permission(actor), read)


@router.get("/versions/{version_id}", response_model=TeacherActivityRead)
def teacher_version(
    version_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "activity_versions", ActivityVersion, "activities.write")

    def read(fresh: AccessContext) -> TeacherActivityRead:
        row = current.repo.one("activity_versions", id=version_id)
        authorize(manager(fresh, row), "Aktivita patří jinému učiteli.")
        return TeacherActivityRead.model_validate(
            view(row)
            | {
                "context": catalog_item(
                    current.repo, fresh, row, school_today(current.repo)
                )
            }
        )

    return current.transaction(actor, permission(actor), read)


@router.put("/versions/{version_id}", response_model=ActivityRead)
def update_draft(
    version_id: UUID,
    payload: UpdateActivityDraft,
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
            check_revision(payload, before)
            require(
                entity.status == "draft" and entity.archived_at is None,
                "Upravit lze pouze nearchivovaný koncept.",
                reason="activity_draft_not_editable",
            )
            authorize(
                "activities.manage" in fresh.permissions
                or teaches_group(
                    current.repo,
                    fresh,
                    entity.group_id,
                    school_today(current.repo),
                    entity.subject_id,
                ),
                "Aktivita se týká cizí výuky.",
            )
            validate_content(payload, entity.kind)
            for key, value in payload.model_dump(
                exclude={"command_id", "expected_revision"}
            ).items():
                setattr(entity, key, value)
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "activities.draft_updated", entity, before)
            return ActivityRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo, fresh, payload, "activities.draft_update", version_id, apply
        )

    return current.transaction(actor, permission(actor), action)


@router.post("/versions/{version_id}/archive", response_model=ActivityRead)
def archive_version(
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
            check_revision(payload, before)
            require(
                entity.archived_at is None,
                "Aktivita je již archivována.",
                reason="activity_already_archived",
            )
            entity.archived_at = utcnow()
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "activities.version_archived", entity, before)
            return ActivityRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo,
            fresh,
            payload,
            "activities.version_archive",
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
                table.c.recipient_ids.contains([str(fresh.person_id)]),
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
                table.c.version_id == version_id, table.c.student_id == fresh.person_id
            )
            .order_by(table.c.number)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [AttemptRead.model_validate(view(dict(row))) for row in rows]

    return current.transaction(actor, "activities.respond", read)


def current_attempt(
    repo: DomainRepository, actor: AccessContext, version_id: UUID, attempt_id: UUID
) -> dict[str, Any]:
    row = repo.one(
        "activity_attempts",
        id=attempt_id,
        version_id=version_id,
        student_id=actor.person_id,
    )
    return AttemptRead.model_validate(view(row)).model_dump(mode="json")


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
                "activity_attempts", version_id=version_id, student_id=fresh.person_id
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
                student_id=fresh.person_id,
                number=len(attempts) + 1,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "activities.attempt_started", entity)
            return {"id": str(entity.id)}

        result = execute(
            current.repo, fresh, payload, "activities.attempt_start", version_id, apply
        )
        return current_attempt(current.repo, fresh, version_id, UUID(result["id"]))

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
            attempt["student_id"] == fresh.person_id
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
                entity.student_id == fresh.person_id and student_access(fresh, version),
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
            return {"id": str(entity.id)}

        result = execute(
            current.repo, fresh, payload, "activities.attempt_save", attempt_id, apply
        )
        return current_attempt(
            current.repo, fresh, attempt["version_id"], UUID(result["id"])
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
            attempt["student_id"] == fresh.person_id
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
                entity.student_id == fresh.person_id and student_access(fresh, version),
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
            return {"id": str(entity.id)}

        result = execute(
            current.repo, fresh, payload, "activities.attempt_submit", attempt_id, apply
        )
        return current_attempt(
            current.repo, fresh, attempt["version_id"], UUID(result["id"])
        )

    return current.transaction(actor, "activities.respond", action)
