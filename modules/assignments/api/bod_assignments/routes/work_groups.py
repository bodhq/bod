from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import authorize, require
from bod_core.domain.workflows import audit, service
from bod_core.operations.service import execute
from fastapi import Query
from sqlalchemy import select

from ..models import AssignmentWorkGroup, SchoolAssignment
from ..service import editable
from ..work_groups import WorkGroupCreate, WorkGroupRead

router = domain_router("/assignments", "assignment work groups")


@router.post(
    "/{assignment_id}/work-groups", response_model=WorkGroupRead, status_code=201
)
def create_work_group(
    assignment_id: UUID,
    payload: WorkGroupCreate,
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
            assignment = current.repo.one("school_assignments", id=assignment_id)
            authorize(editable(fresh, assignment), "Úkol patří jinému autorovi.")
            require(
                assignment["status"] == "published",
                "Skupinu lze připravit pouze pro zveřejněný úkol.",
            )
            members = set(payload.student_ids)
            require(len(members) == len(payload.student_ids), "Žák je uveden vícekrát.")
            require(
                {str(identity) for identity in members}
                <= set(assignment["recipient_ids"]),
                "Všichni členové musí být příjemci úkolu.",
            )
            users = current.repo.table("users")
            active = current.repo.db.execute(
                select(users.c.person_id).where(
                    users.c.person_id.in_(members), users.c.is_active.is_(True)
                )
            ).scalars()
            require(
                members == set(active),
                "Členové musí mít aktivní účty.",
            )
            existing = current.repo.rows(
                "assignment_work_groups", assignment_id=assignment_id
            )
            require(
                not any(
                    {str(identity) for identity in members} & set(row["student_ids"])
                    for row in existing
                ),
                "Žák již patří do jiné pracovní skupiny tohoto úkolu.",
                reason="assignment_group_student_conflict",
            )
            entity = AssignmentWorkGroup(
                assignment_id=assignment_id,
                name=payload.name,
                student_ids=sorted(map(str, members)),
                created_by=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "assignments.work_group_created", entity)
            return WorkGroupRead.model_validate(entity).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "assignments.work_group_create",
            assignment_id,
            apply,
        )

    return current.transaction(actor, permission, action)


@router.get("/{assignment_id}/work-groups", response_model=list[WorkGroupRead])
def list_work_groups(
    assignment_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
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

    def read(fresh: AccessContext) -> list[WorkGroupRead]:
        assignment = current.repo.one("school_assignments", id=assignment_id)
        is_manager = editable(fresh, assignment)
        authorize(
            is_manager
            or (
                fresh.context_type == "student"
                and assignment["status"] == "published"
                and str(fresh.person_id) in assignment["recipient_ids"]
            ),
            "Úkol není dostupný.",
        )
        table = current.repo.table("assignment_work_groups")
        query = select(table).where(table.c.assignment_id == assignment_id)
        if not is_manager:
            query = query.where(table.c.student_ids.contains([str(fresh.person_id)]))
        rows = current.repo.db.execute(
            query.order_by(table.c.name, table.c.id).offset(offset).limit(limit)
        ).mappings()
        return [WorkGroupRead.model_validate(dict(row)) for row in rows]

    return current.transaction(actor, permission, read)
