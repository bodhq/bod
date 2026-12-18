from datetime import date
from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import require
from bod_core.domain.workflows import audit, service
from bod_core.operations.service import execute
from bod_core.people.models import Person
from bod_core.people.schemas import PersonCreate
from fastapi import Query, Response
from pydantic import Field

from ..models import SchoolPersonRole
from ..people import (
    ConfirmRoleChanges,
    PersonRoleRead,
    PersonRoleWrite,
    RoleChanges,
    RolePlan,
    SchoolRole,
    apply_write_roles,
    role_changes,
    role_view,
)
from ..person_directory import (
    PersonChoice,
    PersonContext,
    Purpose,
    choices,
    context,
    permission_for,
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


@router.get("", response_model=list[PersonChoice], response_model_exclude_none=True)
def search_people(
    actor: CurrentContextDep,
    session: SessionDep,
    response: Response,
    purpose: Purpose = "school",
    school_role: SchoolRole | None = None,
    q: str = Query("", max_length=301),
    class_id: UUID | None = None,
    school_year_id: UUID | None = None,
    on_date: date | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    permission = permission_for(purpose, actor)
    current = service(session, "school_person_roles", SchoolPersonRole, permission)

    def read(fresh: AccessContext) -> list[PersonChoice]:
        rows, total = choices(
            current,
            fresh,
            q=q,
            school_role=school_role,
            class_id=class_id,
            school_year_id=school_year_id,
            on_date=on_date,
            offset=offset,
            limit=limit,
        )
        response.headers["X-Total-Count"] = str(total)
        return rows

    return current.transaction(actor, permission, read)


@router.get(
    "/{person_id}/context",
    response_model=PersonContext,
    response_model_exclude_none=True,
)
def person_context(
    person_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    purpose: Purpose = "school",
) -> object:
    permission = permission_for(purpose, actor)
    current = service(session, "school_person_roles", SchoolPersonRole, permission)
    return current.transaction(
        actor, permission, lambda fresh: context(current, fresh, person_id)
    )


@router.get(
    "/matches", response_model=list[PersonChoice], response_model_exclude_none=True
)
def possible_matches(
    actor: CurrentContextDep,
    session: SessionDep,
    first_name: str = Query(min_length=1, max_length=150),
    last_name: str = Query(min_length=1, max_length=150),
    purpose: Purpose = "school",
) -> object:
    permission = permission_for(purpose, actor)
    current = service(session, "school_person_roles", SchoolPersonRole, permission)

    def read(fresh: AccessContext) -> list[PersonChoice]:
        require(
            bool(first_name.strip() and last_name.strip()),
            "Zadejte celé jméno.",
            reason="person_name_required",
        )
        return choices(
            current, fresh, q=f"{first_name.strip()} {last_name.strip()}", limit=10
        )[0]

    return current.transaction(actor, permission, read)


class SchoolPersonCreate(PersonCreate):
    school_roles: list[SchoolRole] = Field(default_factory=list, max_length=5)


@router.post(
    "", response_model=PersonChoice, status_code=201, response_model_exclude_none=True
)
def create_school_person(
    payload: SchoolPersonCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "persons", Person, "people.manage")

    def action(fresh: AccessContext) -> dict[str, Any]:
        current.access.require(fresh, "school.manage")

        def apply() -> dict[str, Any]:
            require(
                len(payload.school_roles) == len(set(payload.school_roles)),
                "Duplicitní role.",
                reason="person_role_duplicate",
            )
            entity = Person(
                **payload.model_dump(
                    exclude={"command_id", "school_roles"}, exclude_none=True
                )
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "people.created", entity)
            for role in payload.school_roles:
                assignment = SchoolPersonRole(
                    person_id=entity.id, role=role, created_by=fresh.user.id
                )
                current.repo.add(assignment)
                audit(current, fresh, "school.person_role_added", assignment)
            current.repo.flush()
            return choices(current, fresh, person_id=entity.id)[0][0].model_dump(
                mode="json"
            )

        return execute(
            current.repo, fresh, payload, "school.person_create", None, apply
        )

    return current.transaction(actor, "people.manage", action)
