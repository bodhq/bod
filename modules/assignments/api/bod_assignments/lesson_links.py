from datetime import date, datetime
from typing import Any, ClassVar, Literal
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
from bod_core.domain.workflows import audit, check_revision, record_revision, service
from bod_core.modules import definitions, hook_results
from bod_core.operations.service import RevisionCommand, execute
from bod_core.users.models import utcnow
from bod_school.audiences import record_recipient_allowed
from fastapi import APIRouter, Depends

from .models import AssignmentChannelLink, AssignmentLessonLink, SchoolAssignment
from .router import editable

router = APIRouter(
    prefix="/assignments",
    tags=["assignment lesson links"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


def timetable_change_impacts(
    repo: Any,
    before: list[dict[str, Any]],
    after: list[dict[str, Any]],
    actor: AccessContext | None,
) -> list[dict[str, Any]]:
    result: list[dict[str, Any]] = []
    for lesson in before:
        occurrence_id = lesson["lesson_occurrence_id"]
        for row in repo.rows(
            "assignment_lesson_links", lesson_occurrence_id=occurrence_id
        ):
            result.append(
                {
                    "occurrence_id": occurrence_id,
                    "source_type": "school_assignments",
                    "source_id": row["assignment_id"],
                    "disposition": "link_preserved",
                    "blocking": False,
                }
            )
        versions = {
            row["version_id"]
            for row in repo.rows(
                "activity_context_links", lesson_occurrence_id=occurrence_id
            )
        }
        versions.update(
            row["version_id"]
            for row in repo.rows(
                "activity_live_sessions", lesson_occurrence_id=occurrence_id
            )
        )
        for version_id in sorted(versions, key=str):
            result.append(
                {
                    "occurrence_id": occurrence_id,
                    "source_type": "activity_versions",
                    "source_id": version_id,
                    "disposition": "link_preserved",
                    "blocking": False,
                }
            )
    return result


class LinkLesson(RevisionCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset(
        {"timetable_entry_id", "scheduled_date"}
    )
    lesson_occurrence_id: UUID | None = None
    timetable_entry_id: UUID | None = None
    scheduled_date: date | None = None


class LessonLinkRead(DomainRead):
    id: UUID
    assignment_id: UUID
    lesson_occurrence_id: UUID
    created_by: UUID
    created_at: datetime
    assignment_revision: str
    timetable_installed: bool
    relation_kind: Literal["lesson_occurrence"] = "lesson_occurrence"


class LinkChannel(RevisionCommand):
    channel_id: UUID


class ChannelLinkRead(DomainRead):
    id: UUID
    assignment_id: UUID
    channel_id: UUID
    created_by: UUID
    created_at: datetime
    assignment_revision: str


@router.post(
    "/{assignment_id}/channel-link", response_model=ChannelLinkRead, status_code=201
)
def link_channel(
    assignment_id: UUID,
    payload: LinkChannel,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.write"
    )
    permission = (
        "assignments.write"
        if "assignments.write" in actor.permissions
        else "assignments.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(
            editable(fresh, current.repo.one("school_assignments", id=assignment_id)),
            "Úkol patří jinému autorovi.",
        )

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(SchoolAssignment, {"id": assignment_id})
            before = entity.model_dump()
            authorize(editable(fresh, before), "Úkol patří jinému autorovi.")
            check_revision(payload, before)
            require(
                entity.status == "draft", "Kanál lze navázat pouze na koncept úkolu."
            )
            require(
                not current.repo.rows(
                    "assignment_channel_links", assignment_id=assignment_id
                ),
                "Úkol již má navázaný kanál.",
            )
            checks = hook_results(
                "activities.validate_channel_link",
                current.repo,
                fresh,
                before,
                payload.channel_id,
            )
            require(
                len(checks) == 1 and checks[0] is True,
                "Kanál neodpovídá úkolu nebo není dostupný.",
                reason="assignment_channel_link_invalid",
            )
            link = AssignmentChannelLink(
                assignment_id=assignment_id,
                channel_id=payload.channel_id,
                created_by=fresh.user.id,
            )
            current.repo.add(link)
            entity.updated_at = utcnow()
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "assignments.channel_linked", link)
            return ChannelLinkRead.model_validate(
                link.model_dump()
                | {"assignment_revision": record_revision(entity.model_dump())}
            ).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "assignments.channel_link",
            assignment_id,
            apply,
        )

    return current.transaction(actor, permission, action)


@router.get("/{assignment_id}/channel-link", response_model=ChannelLinkRead)
def read_channel_link(
    assignment_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.read"
    )
    permission = next(
        (
            p
            for p in ("assignments.read", "assignments.write", "assignments.manage")
            if p in actor.permissions
        ),
        "assignments.read",
    )

    def read(fresh: AccessContext) -> ChannelLinkRead:
        assignment = current.repo.one("school_assignments", id=assignment_id)
        authorize(
            editable(fresh, assignment)
            or (
                assignment["status"] in {"published", "withdrawn", "archived"}
                and record_recipient_allowed(current.repo, fresh, assignment)
            ),
            "Úkol není dostupný.",
        )
        rows = current.repo.rows(
            "assignment_channel_links", assignment_id=assignment_id
        )
        require(bool(rows), "Úkol nemá navázaný kanál.")
        authorize(
            hook_results(
                "activities.can_view_channel",
                current.repo,
                fresh,
                rows[0]["channel_id"],
            )
            == [True],
            "Kanál není dostupný.",
        )
        return ChannelLinkRead.model_validate(
            rows[0] | {"assignment_revision": record_revision(assignment)}
        )

    return current.transaction(actor, permission, read)


@router.post(
    "/{assignment_id}/lesson-link", response_model=LessonLinkRead, status_code=201
)
def link_lesson(
    assignment_id: UUID,
    payload: LinkLesson,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.write"
    )
    permission = (
        "assignments.write"
        if "assignments.write" in actor.permissions
        else "assignments.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(
            editable(fresh, current.repo.one("school_assignments", id=assignment_id)),
            "Úkol patří jinému autorovi.",
        )

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(SchoolAssignment, {"id": assignment_id})
            before = entity.model_dump()
            authorize(editable(fresh, before), "Úkol patří jinému autorovi.")
            check_revision(payload, before)
            require(
                entity.status == "draft", "Hodinu lze navázat pouze na koncept úkolu."
            )
            require(
                not current.repo.rows(
                    "assignment_lesson_links", assignment_id=assignment_id
                ),
                "Úkol již má navázanou hodinu.",
            )
            if (
                payload.lesson_occurrence_id is not None
                and payload.timetable_entry_id is None
                and payload.scheduled_date is None
            ):
                results = hook_results(
                    "assignments.validate_lesson_link",
                    current.repo,
                    fresh,
                    before,
                    payload.lesson_occurrence_id,
                )
                occurrence_id = payload.lesson_occurrence_id
            else:
                resolved = hook_results(
                    "school.resolve_lesson_reference",
                    current.repo,
                    fresh,
                    before,
                    payload.lesson_occurrence_id,
                    payload.timetable_entry_id,
                    payload.scheduled_date,
                )
                require(
                    len(resolved) == 1 and isinstance(resolved[0], UUID),
                    "Hodina není dostupná.",
                    reason="assignment_lesson_link_invalid",
                )
                occurrence_id = resolved[0]
                results = [True]
            require(
                len(results) == 1 and results[0] is True,
                "Hodina není dostupná nebo neodpovídá výuce úkolu.",
                reason="assignment_lesson_link_invalid",
            )
            link = AssignmentLessonLink(
                assignment_id=assignment_id,
                lesson_occurrence_id=occurrence_id,
                created_by=fresh.user.id,
            )
            current.repo.add(link)
            entity.updated_at = utcnow()
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "assignments.lesson_linked", link)
            return LessonLinkRead.model_validate(
                link.model_dump()
                | {
                    "assignment_revision": record_revision(entity.model_dump()),
                    "timetable_installed": True,
                }
            ).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "assignments.lesson_link",
            assignment_id,
            apply,
        )

    return current.transaction(actor, permission, action)


@router.get("/{assignment_id}/lesson-link", response_model=LessonLinkRead)
def read_lesson_link(
    assignment_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.read"
    )
    permission = next(
        (
            p
            for p in ("assignments.read", "assignments.write", "assignments.manage")
            if p in actor.permissions
        ),
        "assignments.read",
    )

    def read(fresh: AccessContext) -> LessonLinkRead:
        assignment = current.repo.one("school_assignments", id=assignment_id)
        authorize(
            editable(fresh, assignment)
            or (
                assignment["status"] in {"published", "withdrawn", "archived"}
                and record_recipient_allowed(current.repo, fresh, assignment)
            ),
            "Úkol není dostupný.",
        )
        link = current.repo.one("assignment_lesson_links", assignment_id=assignment_id)
        return LessonLinkRead.model_validate(
            link
            | {
                "assignment_revision": record_revision(assignment),
                "timetable_installed": "timetable" in definitions,
            }
        )

    return current.transaction(actor, permission, read)
