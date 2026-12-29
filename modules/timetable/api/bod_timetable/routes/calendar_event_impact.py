from typing import Any
from uuid import UUID, uuid4

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import instant, require
from bod_core.domain.workflows import record_revision
from bod_core.modules import definitions
from bod_core.operations.service import execute, preview_validation, reject
from bod_core.users.models import utcnow
from fastapi import Query
from sqlalchemy import select, text

from ..actions import service
from ..calendar_event_impact import (
    ApplyTeachingImpact,
    CalendarEventTeachingImpact,
    EventMovePlan,
    EventMovePreview,
    RevertTeachingImpact,
    TeachingImpactDecision,
    TeachingImpactSelectionPreview,
    authorized_event,
    calculate_impact,
    decision_view,
    move_plan,
    persist_selected_impact,
    selected_revision,
)
from ..models import CalendarTeachingImpact
from ..repository import PlanningSnapshot

router = domain_router("/timetable", "timetable calendar impact")


@router.get(
    "/calendar-events/{event_id}/teaching-impact",
    response_model=CalendarEventTeachingImpact,
)
def calendar_event_teaching_impact(
    event_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    occurrence_id: UUID | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, "timetable_versions")

    def read(fresh: AccessContext) -> CalendarEventTeachingImpact:
        return calculate_impact(current, fresh, event_id, offset, limit, occurrence_id)

    permission = (
        "timetable.edit"
        if "timetable.edit" in actor.permissions
        else "timetable.substitute"
    )
    return current.transaction(actor, permission, read)


@router.post(
    "/calendar-events/{event_id}/teaching-impact/preview",
    response_model=CalendarEventTeachingImpact,
)
def preview_selected_impact(
    event_id: UUID,
    payload: TeachingImpactSelectionPreview,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "timetable_versions")

    def read(fresh: AccessContext) -> CalendarEventTeachingImpact:
        preview = calculate_impact(
            current, fresh, event_id, 0, 10000, payload.occurrence_id
        )
        if (
            payload.expected_impact_revision is not None
            and payload.expected_impact_revision != preview.impact_revision
        ):
            reject(
                "calendar_teaching_impact_stale",
                "Podklady akce nebo výuky se změnily.",
                current_revision=preview.impact_revision,
            )
        selection = selected_revision(payload, preview.impact_revision)
        write = ApplyTeachingImpact.model_validate(
            payload.model_dump(exclude={"expected_impact_revision"})
            | {
                "command_id": uuid4(),
                "expected_impact_revision": preview.impact_revision,
                "expected_selection_revision": selection,
            }
        )
        error = preview_validation(
            current.repo,
            lambda: persist_selected_impact(current, fresh, event_id, write),
        )
        preview.selection_checked = True
        preview.selected_lessons = payload.lessons
        preview.selected_extra_lesson_ids = payload.extra_lesson_ids
        preview.selection_revision = selection
        preview.confirmation_available = error is None
        if error is None:
            selected = {
                (item.timetable_entry_id, item.scheduled_date)
                for item in payload.lessons
            }
            extras = set(payload.extra_lesson_ids)
            for lesson in preview.lessons:
                if (lesson.timetable_entry_id, lesson.scheduled_date) in selected:
                    lesson.disposition = "cancel"
            for extra in preview.extra_lessons:
                if extra.extra_lesson_id in extras:
                    extra.disposition = "cancel"
            preview.cancellation_count = len(selected) + len(extras)
            preview.preserved_count -= preview.cancellation_count
        preview.confirmation_blockers = [error.reason or error.code] if error else []
        preview.selection_issues = (
            [
                {
                    "code": error.code,
                    "reason": error.reason or error.code,
                    "context": error.context or {},
                }
            ]
            if error
            else []
        )
        return preview

    return current.transaction(actor, "timetable.substitute", read)


@router.post(
    "/calendar-events/{event_id}/teaching-impact/apply",
    response_model=TeachingImpactDecision,
    status_code=201,
)
def apply_event_teaching_impact(
    event_id: UUID,
    payload: ApplyTeachingImpact,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "timetable_versions")

    def action(fresh: AccessContext) -> dict[str, Any]:
        calculate_impact(current, fresh, event_id, 0, 1, payload.occurrence_id)

        def apply() -> dict[str, Any]:
            return persist_selected_impact(current, fresh, event_id, payload)

        return execute(
            current.repo,
            fresh,
            payload,
            "timetable.calendar_impact_apply",
            event_id,
            apply,
        )

    return current.transaction(actor, "timetable.substitute", action)


@router.get(
    "/calendar-events/{event_id}/teaching-impact/decisions",
    response_model=list[TeachingImpactDecision],
)
def list_event_teaching_impacts(
    event_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, "timetable_versions")

    def read(fresh: AccessContext) -> list[TeachingImpactDecision]:
        authorized_event(current, fresh, event_id)
        table = current.repo.table("timetable_calendar_impacts")
        rows = current.repo.db.execute(
            select(table)
            .where(table.c.event_id == event_id)
            .order_by(table.c.created_at.desc(), table.c.id)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [
            TeachingImpactDecision.model_validate(decision_view(dict(row)))
            for row in rows
        ]

    return current.transaction(actor, "timetable.substitute", read)


@router.post(
    "/calendar-events/{event_id}/teaching-impact/{impact_id}/revert",
    response_model=TeachingImpactDecision,
)
def revert_event_teaching_impact(
    event_id: UUID,
    impact_id: UUID,
    payload: RevertTeachingImpact,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "timetable_versions")

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorized_event(current, fresh, event_id)
        decision = current.repo.entity(CalendarTeachingImpact, {"id": impact_id})
        require(
            decision.event_id == event_id,
            "Dopad nepatří k vybrané akci.",
            reason="calendar_teaching_impact_event_mismatch",
        )
        extras = [item for item in decision.changes if item["kind"] == "extra_lesson"]
        if extras:
            current.access.require(fresh, "timetable.extra.review")

        def apply() -> dict[str, Any]:
            from ..extra_lessons import extra_findings
            from ..models import (
                ExtraLessonDecisions,
                ExtraLessonRequests,
                LessonChanges,
            )
            from ..resources import RESOURCES
            from ..schemas import LessonChangesCreate
            from ..service import TimetableService

            require(
                decision.status == "applied",
                "Dopad již není aktivní.",
                reason="calendar_teaching_impact_not_active",
            )
            changes_service = TimetableService(
                current.repo.db,
                next(item for item in RESOURCES if item.name == "lesson_changes"),
            )
            prepared: list[tuple[Any, dict[str, Any], dict[str, Any] | None]] = []
            for item in decision.changes:
                identity = UUID(str(item["record_id"]))
                if item["kind"] == "lesson":
                    entity = current.repo.entity(
                        LessonChanges, {"id": UUID(str(item["change_id"]))}
                    )
                    current_row = entity.model_dump()
                    if record_revision(current_row) != item["after_revision"]:
                        reject(
                            "calendar_teaching_impact_conflict",
                            "Změna hodiny byla mezitím upravena.",
                        )
                    original = item["before"]
                    if original is None:
                        changes_service.validate_delete(current_row, fresh)
                        prepared.append((entity, current_row, None))
                    else:
                        values = {
                            key: original[key]
                            for key in LessonChangesCreate.model_fields
                        }
                        restored = LessonChangesCreate.model_validate(
                            values
                        ).model_dump()
                        changes_service.validate_change(restored, current_row)
                        prepared.append((entity, current_row, restored))
                else:
                    extra_entity = current.repo.entity(
                        ExtraLessonRequests, {"id": identity}
                    )
                    if (
                        record_revision(extra_entity.model_dump())
                        != item["after_revision"]
                    ):
                        reject(
                            "calendar_teaching_impact_conflict",
                            "Mimořádná výuka byla mezitím upravena.",
                        )
                    require(
                        extra_entity.status == "cancelled"
                        and instant(extra_entity.starts_at) > utcnow(),
                        "Mimořádnou výuku již nelze obnovit.",
                        reason="calendar_teaching_impact_conflict",
                    )
                    if "classbook" in definitions:
                        require(
                            not current.repo.rows(
                                "classbook_entries", extra_lesson_id=identity
                            ),
                            "Mimořádná výuka má zápis v třídnici.",
                        )
            written = []
            for change_entity, current_row, restored_change in prepared:
                if restored_change is None:
                    changes_service.audit(fresh, change_entity, "deleted", current_row)
                    current.repo.remove(change_entity)
                    current.repo.flush()
                    written.append((None, current_row))
                else:
                    for field, value in restored_change.items():
                        setattr(change_entity, field, value)
                    change_entity.updated_by, change_entity.updated_at = (
                        fresh.user.id,
                        utcnow(),
                    )
                    current.repo.add(change_entity)
                    current.repo.flush()
                    changes_service.audit(fresh, change_entity, "updated", current_row)
                    written.append((change_entity.model_dump(), current_row))
            if extras and session.get_bind().dialect.name == "postgresql":
                session.execute(
                    text(
                        "SELECT set_config('bod.reverting_calendar_impact', :id, true)"
                    ),
                    {"id": str(decision.id)},
                )
            for item in extras:
                identity = UUID(str(item["record_id"]))
                extra_entity = current.repo.entity(
                    ExtraLessonRequests, {"id": identity}
                )
                old = extra_entity.model_dump()
                current.user_role(extra_entity.teacher_id, "teacher")
                findings = extra_findings(
                    PlanningSnapshot(current.repo), old | {"status": "published"}
                )
                require(
                    not findings,
                    "Mimořádnou výuku nelze obnovit kvůli kolizi.",
                    reason="calendar_teaching_impact_conflict",
                )
                (
                    extra_entity.status,
                    extra_entity.decided_by,
                    extra_entity.decided_at,
                    extra_entity.decision_note,
                ) = "published", fresh.user.id, utcnow(), payload.reason
                current.repo.add(extra_entity)
                current.repo.add(
                    ExtraLessonDecisions(
                        extra_lesson_id=identity,
                        actor_id=fresh.user.id,
                        decision="publish",
                        note=payload.reason,
                        created_at=extra_entity.decided_at,
                    )
                )
                current.repo.flush()
                current.access.repo.audit(
                    fresh,
                    "timetable.extra_lesson_decided",
                    "timetable_extra_lessons",
                    str(identity),
                    before={"status": old["status"]},
                    after={"status": "published"},
                    operation="updated",
                )
            for new, old in written:
                changes_service.after_write(new, old, fresh)
            decision.status, decision.reverted_by, decision.reverted_at = (
                "reverted",
                fresh.user.id,
                utcnow(),
            )
            current.repo.add(decision)
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "timetable.calendar_impact_reverted",
                "timetable_calendar_impacts",
                str(decision.id),
                before={"status": "applied"},
                after={
                    "status": "reverted",
                    "event_id": event_id,
                    "revert_reason": payload.reason,
                },
                operation="updated",
            )
            return TeachingImpactDecision.model_validate(
                decision_view(decision.model_dump())
            ).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "timetable.calendar_impact_revert",
            impact_id,
            apply,
        )

    return current.transaction(actor, "timetable.substitute", action)


@router.post("/calendar-events/{event_id}/move-preview", response_model=EventMovePlan)
def preview_event_move(
    event_id: UUID,
    payload: EventMovePreview,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "timetable_versions")
    permission = (
        "calendar.manage"
        if "calendar.manage" in actor.permissions
        else "calendar.write"
    )
    return current.transaction(
        actor, permission, lambda fresh: move_plan(current, fresh, event_id, payload)
    )
