from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.sql.selectable import Subquery
from sqlmodel import SQLModel


def people_table() -> Subquery:
    persons = SQLModel.metadata.tables["persons"]
    users = SQLModel.metadata.tables["users"]
    return (
        select(
            *(
                column
                for column in persons.c
                if column.name
                not in {"gender", "display_name", "first_name", "last_name"}
            ),
            func.coalesce(persons.c.first_name, users.c.first_name).label("first_name"),
            func.coalesce(persons.c.last_name, users.c.last_name).label("last_name"),
            func.coalesce(persons.c.gender, users.c.gender).label("gender"),
            func.coalesce(persons.c.display_name, users.c.display_name).label(
                "display_name"
            ),
            users.c.id.label("account_id"),
            func.coalesce(users.c.username, persons.c.record_code).label("username"),
            users.c.avatar_url,
            func.coalesce(users.c.locale, "cs").label("locale"),
            users.c.is_active.label("account_active"),
        )
        .select_from(persons.outerjoin(users, users.c.person_id == persons.c.id))
        .where(persons.c.redirected_to_id.is_(None))
        .subquery("people")
    )


def account_ids(repo: Any, identities: set[UUID] | list[UUID]) -> set[UUID]:
    table = repo.table("users")
    return set(
        repo.db.execute(
            select(table.c.id).where(table.c.person_id.in_(identities))
        ).scalars()
    )


def person_id(repo: Any, account_id: UUID) -> UUID:
    row = repo.one("users", id=account_id)
    return row["person_id"] or row["id"]  # type: ignore[no-any-return]
