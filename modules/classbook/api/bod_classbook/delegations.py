from datetime import datetime
from typing import Any
from uuid import UUID

from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainRead
from bod_core.domain.service import instant
from bod_core.domain.workflows import record_revision
from bod_core.operations.schemas import IdempotentCommand
from bod_core.users.models import utcnow
from pydantic import Field, StrictBool
from sqlalchemy import select


class DelegationCreate(IdempotentCommand):
    class_id: UUID
    delegate_id: UUID
    starts_at: datetime
    ends_at: datetime
    can_view_reason: StrictBool
    can_decide: StrictBool


class DelegationRead(DomainRead):
    id: UUID
    class_id: UUID
    delegate_id: UUID
    starts_at: datetime
    ends_at: datetime
    can_view_reason: bool
    can_decide: bool
    created_by: UUID
    created_at: datetime
    revoked_by: UUID | None
    revoked_at: datetime | None
    active: bool = Field(
        description=(
            "Časová platnost a neodvolání; skutečný přístup vyžaduje "
            "aktuální roli a oprávnění."
        )
    )
    revision: str
    class_name: str | None = None
    delegate_name: str | None = None
    created_by_name: str | None = None
    revoked_by_name: str | None = None


def view(row: dict[str, Any]) -> dict[str, Any]:
    now = utcnow()
    return row | {
        "active": row["revoked_at"] is None
        and instant(row["starts_at"]) <= now < instant(row["ends_at"]),
        "revision": record_revision(row),
    }


def project(repo: DomainRepository, rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if not rows:
        return []
    classes = repo.table("classes")
    users = repo.table("people")
    class_names = {
        row.id: row.name
        for row in repo.db.execute(
            select(classes.c.id, classes.c.name).where(
                classes.c.id.in_({item["class_id"] for item in rows})
            )
        )
    }

    def names(table: Any, identities: set[UUID]) -> dict[UUID, str]:
        rows = repo.db.execute(
            select(table).where(table.c.id.in_(identities))
        ).mappings()
        return {
            person["id"]: person["display_name"]
            or " ".join(
                part for part in (person["first_name"], person["last_name"]) if part
            )
            or person["username"]
            for person in rows
        }

    person_names = names(users, {item["delegate_id"] for item in rows})
    account_names = names(
        repo.table("users"),
        {
            item[field]
            for item in rows
            for field in ("created_by", "revoked_by")
            if item[field] is not None
        },
    )
    return [
        view(item)
        | {
            "class_name": class_names.get(item["class_id"]),
            "delegate_name": person_names.get(item["delegate_id"]),
            "created_by_name": account_names.get(item["created_by"]),
            "revoked_by_name": account_names.get(item["revoked_by"]),
        }
        for item in rows
    ]


class DelegationChoice(DomainRead):
    id: UUID
    name: str
    record_code: str | None = None
    school_year_id: UUID | None = None


class DelegationChoices(DomainRead):
    classes: list[DelegationChoice]
    teachers: list[DelegationChoice]
