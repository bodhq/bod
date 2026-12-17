from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.workflows import service
from bod_core.operations.service import execute

from ..models import SchoolPersonRole
from ..people import (
    ConfirmRoleChanges,
    PersonRoleRead,
    PersonRoleWrite,
    RoleChanges,
    RolePlan,
    apply_write_roles,
    role_changes,
    role_view,
)

router = domain_router("/school/people", "school person roles")


@router.get("/{person_id}/roles", response_model=PersonRoleRead)
def read_roles(
    person_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "school_person_roles", SchoolPersonRole, "school.manage")
    return current.transaction(
        actor, "school.manage", lambda _fresh: role_view(current.repo, person_id)
    )


@router.put("/{person_id}/roles", response_model=PersonRoleRead)
def write_roles(
    person_id: UUID,
    payload: PersonRoleWrite,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "school_person_roles", SchoolPersonRole, "school.manage")

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            return apply_write_roles(current, fresh, person_id, payload)

        return execute(
            current.repo, fresh, payload, "school.person_roles", person_id, apply
        )

    return current.transaction(actor, "school.manage", action)


@router.post("/roles/preview", response_model=RolePlan)
def preview_roles(
    payload: RoleChanges, actor: CurrentContextDep, session: SessionDep
) -> object:
    return role_changes(payload, actor, session)


@router.post("/roles/confirm", response_model=RolePlan)
def confirm_roles(
    payload: ConfirmRoleChanges, actor: CurrentContextDep, session: SessionDep
) -> object:
    return role_changes(payload, actor, session)
