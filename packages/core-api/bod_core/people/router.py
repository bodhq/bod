from typing import Any
from uuid import UUID

from fastapi import Query
from sqlalchemy import or_, select

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import require
from bod_core.domain.workflows import audit, check_revision, service
from bod_core.modules import run_hooks
from bod_core.operations.service import execute
from bod_core.users.models import utcnow

from .models import Person
from .schemas import PersonCreate, PersonRead, PersonUpdate
from .service import view

router = domain_router("/people", "person records")


@router.post("", response_model=PersonRead, status_code=201)
def create_person(
    payload: PersonCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "persons", Person, "people.manage")

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            require(
                bool(payload.first_name.strip() and payload.last_name.strip()),
                "Jméno a příjmení nesmí být prázdné.",
                reason="person_name_required",
            )
            data = payload.model_dump(exclude={"command_id"}, exclude_none=True)
            entity = Person(**data)
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "people.created", entity)
            return PersonRead.model_validate(
                view(current.repo, entity.model_dump())
            ).model_dump(mode="json")

        return execute(current.repo, fresh, payload, "people.create", None, apply)

    return current.transaction(actor, "people.manage", action)


@router.get("", response_model=list[PersonRead])
def list_people(
    actor: CurrentContextDep,
    session: SessionDep,
    q: str = Query("", max_length=100),
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, "persons", Person, "people.manage")

    def read(_fresh: AccessContext) -> object:
        table = current.repo.table("persons")
        users = current.repo.table("users")
        query = (
            select(table, users.c.id.label("account_id"))
            .outerjoin(users, users.c.person_id == table.c.id)
            .where(table.c.redirected_to_id.is_(None))
        )
        if q.strip():
            query = query.where(
                or_(
                    *(
                        table.c[field].icontains(q.strip(), autoescape=True)
                        for field in ("first_name", "last_name", "record_code")
                    )
                )
            )
        rows = current.repo.db.execute(
            query.order_by(table.c.last_name, table.c.first_name, table.c.id)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [view(current.repo, dict(row)) for row in rows]

    return current.transaction(actor, "people.manage", read)


@router.get("/{person_id}", response_model=PersonRead)
def read_person(
    person_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "persons", Person, "people.manage")
    return current.transaction(
        actor,
        "people.manage",
        lambda _fresh: view(current.repo, current.repo.one("persons", id=person_id)),
    )


@router.put("/{person_id}", response_model=PersonRead)
def update_person(
    person_id: UUID,
    payload: PersonUpdate,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "persons", Person, "people.manage")

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            entity = current.repo.entity(Person, {"id": person_id})
            before = entity.model_dump()
            check_revision(payload, before)
            require(
                entity.redirected_to_id is None,
                "Osoba má novou evidenční identitu.",
                reason="person_redirected",
                context={"person_id": str(entity.redirected_to_id)},
            )
            require(
                bool(payload.first_name.strip() and payload.last_name.strip()),
                "Jméno a příjmení nesmí být prázdné.",
                reason="person_name_required",
            )
            for key, value in payload.model_dump(
                exclude={"command_id", "expected_revision", "reason"}
            ).items():
                setattr(entity, key, value)
            entity.updated_at = utcnow()
            current.repo.add(entity)
            current.repo.flush()
            run_hooks(
                "people.changed",
                current,
                fresh,
                before,
                entity.model_dump(),
                payload.reason,
            )
            audit(current, fresh, "people.updated", entity, before)
            return PersonRead.model_validate(
                view(current.repo, entity.model_dump())
            ).model_dump(mode="json")

        return execute(current.repo, fresh, payload, "people.update", person_id, apply)

    return current.transaction(actor, "people.manage", action)
