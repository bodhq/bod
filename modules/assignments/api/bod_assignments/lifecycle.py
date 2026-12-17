from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.service import authorize, instant, require
from bod_core.domain.workflows import audit, check_revision, service
from bod_core.modules import run_hooks
from bod_core.notifications.service import emit
from bod_core.operations.schemas import RevisionCommand
from bod_core.operations.service import execute
from bod_core.users.models import utcnow
from bod_school.audiences import (
    record_recipient_allowed,
    teaches_group,
)
from bod_school.parent_access import school_today
from bod_school.repository import group_students
from sqlmodel import Session

from .models import SchoolAssignment
from .notifications import recipients as notification_recipients
from .schemas import (
    AssignmentCreate,
    AssignmentLifecycle,
    AssignmentRead,
    AssignmentUpdate,
)
from .service import assignment_version, editable, view


def create(
    *, payload: AssignmentCreate, actor: AccessContext, session: Session
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.write"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(
            teaches_group(
                current.repo,
                fresh,
                payload.group_id,
                school_today(current.repo),
                payload.subject_id,
            )
            or "assignments.manage" in fresh.permissions,
            "Zadání patří jiné výuce.",
        )

        def apply() -> dict[str, Any]:
            authorize(
                teaches_group(
                    current.repo,
                    fresh,
                    payload.group_id,
                    school_today(current.repo),
                    payload.subject_id,
                )
                or "assignments.manage" in fresh.permissions,
                "Zadání patří jiné výuce.",
            )
            current.repo.one("subjects", id=payload.subject_id)
            require(
                payload.due_at.tzinfo is not None
                and instant(payload.due_at) > utcnow(),
                "Termín odevzdání musí obsahovat časové pásmo a být v budoucnosti.",
                reason="assignment_deadline_invalid",
            )
            entity = SchoolAssignment(
                **payload.model_dump(exclude={"command_id"}), created_by=fresh.user.id
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "assignments.created", entity)
            return view(entity.model_dump())

        return execute(
            current.repo,
            fresh,
            payload,
            "assignments.create",
            None,
            lambda: AssignmentRead.model_validate(apply()).model_dump(mode="json"),
        )

    return current.transaction(actor, "assignments.write", action)


def publish(
    *,
    assignment_id: UUID,
    payload: RevisionCommand,
    actor: AccessContext,
    session: Session,
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.write"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(
            editable(fresh, current.repo.one("school_assignments", id=assignment_id)),
            "Úkol patří jinému učiteli.",
        )

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(SchoolAssignment, {"id": assignment_id})
            old = entity.model_dump()
            authorize(editable(fresh, old), "Úkol patří jinému učiteli.")
            check_revision(payload, old)
            require(entity.status == "draft", "Úkol je již zveřejněný.")
            recipients = group_students(
                current.repo, entity.group_id, school_today(current.repo)
            )
            require(bool(recipients), "Skupina nemá známé příjemce.")
            entity.recipient_ids = sorted(map(str, recipients))
            entity.status = "published"
            entity.current_version_number = 1
            entity.published_at = utcnow()
            entity.updated_at = utcnow()
            current.repo.add(entity)
            current.repo.add(assignment_version(entity, fresh.user.id))
            current.repo.flush()
            audit(current, fresh, "assignments.published", entity, old)
            emit(
                current.repo,
                recipient_kind="person",
                key="assignments:published:" + str(entity.id),
                event_type="assignments.published",
                source_type="school_assignments",
                source_id=str(entity.id),
                parameters={"assignment_id": str(entity.id)},
                recipients=notification_recipients(
                    current.repo, entity.model_dump(), recipients
                ),
            )
            run_hooks(
                "communication.context_published",
                current.repo,
                fresh,
                "school_assignments",
                entity.id,
            )
            return AssignmentRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo, fresh, payload, "assignments.publish", assignment_id, apply
        )

    return current.transaction(actor, "assignments.write", action)


def get_assignment_version(
    *, assignment_id: UUID, number: int, actor: AccessContext, session: Session
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.read"
    )
    permission = next(
        (
            code
            for code in ("assignments.read", "assignments.write", "assignments.manage")
            if code in actor.permissions
        ),
        "assignments.read",
    )

    def read(fresh: AccessContext) -> dict[str, Any]:
        assignment = current.repo.one("school_assignments", id=assignment_id)
        authorize(
            editable(fresh, assignment)
            or assignment["status"] in {"published", "withdrawn", "archived"}
            and record_recipient_allowed(current.repo, fresh, assignment),
            "K úkolu nemáš přístup.",
        )
        version = current.repo.one(
            "assignment_versions", assignment_id=assignment_id, number=number
        )
        author = current.repo.one("users", id=version["created_by"])
        name = (
            author["display_name"]
            or " ".join(
                part for part in (author["first_name"], author["last_name"]) if part
            )
            or author["username"]
        )
        return version | {"created_by_name": name}

    return current.transaction(actor, permission, read)


def update_assignment(
    *,
    assignment_id: UUID,
    payload: AssignmentUpdate,
    actor: AccessContext,
    session: Session,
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
            "Úkol patří jinému učiteli.",
        )

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(SchoolAssignment, {"id": assignment_id})
            old = entity.model_dump()
            authorize(editable(fresh, old), "Úkol patří jinému učiteli.")
            check_revision(payload, old)
            require(
                entity.status in {"draft", "published"},
                "Tento úkol již nelze upravit.",
                reason="assignment_update_unavailable",
            )
            if entity.status == "published":
                require(
                    payload.reason is not None,
                    "Oprava zveřejněného úkolu vyžaduje důvod.",
                    reason="assignment_update_reason_required",
                )
            require(
                instant(payload.due_at) == instant(entity.due_at)
                or instant(payload.due_at) > utcnow(),
                "Nový termín musí být v budoucnosti.",
                reason="assignment_deadline_invalid",
            )
            entity.title = payload.title
            entity.instructions = payload.instructions
            entity.due_at = payload.due_at
            entity.allow_late = payload.allow_late
            entity.allow_resubmission = payload.allow_resubmission
            entity.updated_at = utcnow()
            if entity.status == "published":
                entity.current_version_number += 1
                current.repo.add(assignment_version(entity, fresh.user.id))
            current.repo.add(entity)
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "assignments.updated",
                "school_assignments",
                str(entity.id),
                before=old,
                after=entity.model_dump(mode="json") | {"reason": payload.reason},
                operation="updated",
            )
            if entity.status == "published":
                emit(
                    current.repo,
                    recipient_kind="person",
                    key="assignments:updated:"
                    + str(fresh.user.id)
                    + ":"
                    + str(payload.command_id),
                    event_type="assignments.updated",
                    source_type="school_assignments",
                    source_id=str(entity.id),
                    parameters={"assignment_id": str(entity.id)},
                    recipients=notification_recipients(
                        current.repo,
                        entity.model_dump(),
                        {UUID(identity) for identity in entity.recipient_ids},
                    ),
                )
            return AssignmentRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo, fresh, payload, "assignments.update", assignment_id, apply
        )

    return current.transaction(actor, permission, action)


def assignment_lifecycle(
    *,
    assignment_id: UUID,
    payload: AssignmentLifecycle,
    actor: AccessContext,
    session: Session,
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
            "Úkol patří jinému učiteli.",
        )

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(SchoolAssignment, {"id": assignment_id})
            old = entity.model_dump()
            authorize(editable(fresh, old), "Úkol patří jinému učiteli.")
            check_revision(payload, old)
            require(
                entity.status == "published"
                if payload.decision == "withdraw"
                else entity.status in {"published", "withdrawn"},
                "Tento přechod stavu není povolen.",
                reason="assignment_lifecycle_invalid",
            )
            entity.status = (
                "withdrawn" if payload.decision == "withdraw" else "archived"
            )
            entity.updated_at = utcnow()
            current.repo.add(entity)
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "assignments.lifecycle_changed",
                "school_assignments",
                str(entity.id),
                before={"status": old["status"]},
                after={"status": entity.status, "reason": payload.reason},
                operation="updated",
            )
            emit(
                current.repo,
                recipient_kind="person",
                key="assignments:lifecycle:"
                + str(fresh.user.id)
                + ":"
                + str(payload.command_id),
                event_type="assignments.withdrawn"
                if payload.decision == "withdraw"
                else "assignments.archived",
                source_type="school_assignments",
                source_id=str(entity.id),
                parameters={"assignment_id": str(entity.id)},
                recipients=notification_recipients(
                    current.repo,
                    entity.model_dump(),
                    {UUID(identity) for identity in entity.recipient_ids},
                ),
            )
            return AssignmentRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo, fresh, payload, "assignments.lifecycle", assignment_id, apply
        )

    return current.transaction(actor, permission, action)
