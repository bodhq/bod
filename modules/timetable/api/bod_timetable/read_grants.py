from datetime import date, datetime, timedelta
from typing import Any
from uuid import UUID

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.repository import DomainRepository
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainRead
from bod_core.domain.services import require
from bod_core.domain.workflows import audit, check_revision, record_revision, service
from bod_core.operations.service import IdempotentCommand, RevisionCommand, execute
from bod_core.users.models import utcnow
from fastapi import APIRouter, Depends, Query

from .models import TimetableReadGrant

router = APIRouter(
    prefix="/timetable/read-grants",
    tags=["timetable read grants"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class ReadGrantCreate(IdempotentCommand):
    user_id: UUID
    group_id: UUID
    valid_from: date
    valid_to: date
    starts_at: datetime
    ends_at: datetime


class ReadGrantRead(DomainRead):
    id: UUID
    user_id: UUID
    group_id: UUID
    valid_from: date
    valid_to: date
    starts_at: datetime
    ends_at: datetime
    created_by: UUID
    created_at: datetime
    revoked_by: UUID | None
    revoked_at: datetime | None
    revision: str


def grant_view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {"revision": record_revision(row)}


def active_grants(repo: DomainRepository, actor: AccessContext) -> list[dict[str, Any]]:
    now = utcnow()
    return [
        row
        for row in repo.rows("timetable_read_grants", user_id=actor.user.id)
        if row["revoked_at"] is None and row["starts_at"] <= now < row["ends_at"]
    ]


def grant_allows(grants: list[dict[str, Any]], group_id: UUID, day: date) -> bool:
    return any(
        row["group_id"] == group_id and row["valid_from"] <= day < row["valid_to"]
        for row in grants
    )


@router.post("", response_model=ReadGrantRead, status_code=201)
def create_grant(
    payload: ReadGrantCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "timetable_read_grants", TimetableReadGrant, "timetable.edit"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            group = current.repo.one("teaching_groups", id=payload.group_id)
            year = current.repo.one("school_years", id=group["school_year_id"])
            user = current.repo.one("users", id=payload.user_id)
            require(
                user["is_active"],
                "Účet není aktivní.",
                reason="timetable_read_grant_inactive_user",
            )
            require(
                year["starts_on"]
                <= payload.valid_from
                < payload.valid_to
                <= year["ends_on"],
                "Rozsah musí patřit do školního roku skupiny.",
                reason="timetable_read_grant_dates_invalid",
            )
            require(
                payload.starts_at
                < payload.ends_at
                <= payload.starts_at + timedelta(days=366)
                and payload.ends_at > utcnow(),
                "Pověření musí mít platné období nejvýše jednoho roku.",
                reason="timetable_read_grant_interval_invalid",
            )
            entity = TimetableReadGrant(
                **payload.model_dump(exclude={"command_id"}), created_by=fresh.user.id
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "timetable.read_grant_created", entity)
            return ReadGrantRead.model_validate(
                grant_view(entity.model_dump())
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "timetable.read_grant_create", None, apply
        )

    return current.transaction(actor, "timetable.edit", action)


@router.get("", response_model=list[ReadGrantRead])
def list_grants(
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session, "timetable_read_grants", TimetableReadGrant, "timetable.read"
    )
    permission = (
        "timetable.edit" if "timetable.edit" in actor.permissions else "timetable.read"
    )

    def read(fresh: AccessContext) -> list[dict[str, Any]]:
        rows = (
            current.repo.rows("timetable_read_grants")
            if "timetable.edit" in fresh.permissions
            else current.repo.rows("timetable_read_grants", user_id=fresh.user.id)
        )
        return [
            grant_view(row)
            for row in sorted(
                rows, key=lambda row: (row["created_at"], str(row["id"])), reverse=True
            )[offset : offset + limit]
        ]

    return current.transaction(actor, permission, read)


@router.post("/{grant_id}/revoke", response_model=ReadGrantRead)
def revoke_grant(
    grant_id: UUID,
    payload: RevisionCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "timetable_read_grants", TimetableReadGrant, "timetable.edit"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            entity = current.repo.entity(TimetableReadGrant, {"id": grant_id})
            before = entity.model_dump()
            check_revision(payload, before)
            require(
                entity.revoked_at is None,
                "Pověření již bylo odvoláno.",
                reason="timetable_read_grant_revoked",
            )
            entity.revoked_at = utcnow()
            entity.revoked_by = fresh.user.id
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "timetable.read_grant_revoked", entity, before)
            return ReadGrantRead.model_validate(
                grant_view(entity.model_dump())
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "timetable.read_grant_revoke", grant_id, apply
        )

    return current.transaction(actor, "timetable.edit", action)
