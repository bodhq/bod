from datetime import date, datetime
from typing import Any
from uuid import UUID

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainRead
from bod_core.domain.services import authorize, require
from bod_core.domain.workflows import audit, check_revision, service
from bod_core.modules import hook_results
from bod_core.operations.service import RevisionCommand, execute
from fastapi import APIRouter, Depends

from .models import ActivityContextLink, ActivityVersion
from .router import manager, permission, student_access

router = APIRouter(
    prefix="/activities/versions",
    tags=["activity context"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class ContextCreate(RevisionCommand):
    lesson_occurrence_id: UUID | None = None
    timetable_entry_id: UUID | None = None
    scheduled_date: date | None = None
    channel_id: UUID | None = None


class ContextRead(DomainRead):
    id: UUID
    version_id: UUID
    lesson_occurrence_id: UUID | None
    channel_id: UUID | None
    created_by: UUID
    created_at: datetime


@router.post("/{version_id}/context", response_model=ContextRead, status_code=201)
def create_context(
    version_id: UUID,
    payload: ContextCreate,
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
            version = current.repo.one("activity_versions", id=version_id)
            authorize(manager(fresh, version), "Aktivita patří jinému učiteli.")
            check_revision(payload, version)
            require(
                version["status"] == "draft", "Kontext lze upravit pouze u konceptu."
            )
            require(
                not current.repo.rows("activity_context_links", version_id=version_id),
                "Aktivita již má kontext.",
            )
            has_lesson = any(
                item is not None
                for item in (
                    payload.lesson_occurrence_id,
                    payload.timetable_entry_id,
                    payload.scheduled_date,
                )
            )
            require(
                has_lesson or payload.channel_id is not None,
                "Zvolte hodinu nebo kanál.",
            )
            occurrence_id = None
            if has_lesson:
                resolved = hook_results(
                    "school.resolve_lesson_reference",
                    current.repo,
                    fresh,
                    version,
                    payload.lesson_occurrence_id,
                    payload.timetable_entry_id,
                    payload.scheduled_date,
                )
                require(
                    len(resolved) == 1 and isinstance(resolved[0], UUID),
                    "Hodina není dostupná.",
                    reason="activity_lesson_link_invalid",
                )
                occurrence_id = resolved[0]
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
                    "Kanál není dostupný.",
                    reason="activity_channel_link_invalid",
                )
            entity = ActivityContextLink(
                version_id=version_id,
                lesson_occurrence_id=occurrence_id,
                channel_id=payload.channel_id,
                created_by=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "activities.context_linked", entity)
            return ContextRead.model_validate(entity).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "activities.context_create", version_id, apply
        )

    return current.transaction(actor, permission(actor), action)


@router.get("/{version_id}/context", response_model=ContextRead)
def read_context(
    version_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "activity_versions", ActivityVersion, "activities.read")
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

    def read(fresh: AccessContext) -> ContextRead:
        version = current.repo.one("activity_versions", id=version_id)
        authorize(
            manager(fresh, version)
            or student_access(fresh, version, mode=version["delivery_mode"]),
            "Aktivita není dostupná.",
        )
        rows = current.repo.rows("activity_context_links", version_id=version_id)
        require(bool(rows), "Aktivita nemá navázaný kontext.")
        row = dict(rows[0])
        if row["channel_id"] is not None and hook_results(
            "activities.can_view_channel", current.repo, fresh, row["channel_id"]
        ) != [True]:
            row["channel_id"] = None
        return ContextRead.model_validate(row)

    return current.transaction(actor, access_permission, read)
