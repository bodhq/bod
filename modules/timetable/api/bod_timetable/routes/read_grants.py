from datetime import timedelta
from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import require
from bod_core.domain.workflows import audit, check_revision, service
from bod_core.operations.schemas import RevisionCommand
from bod_core.operations.service import execute
from bod_core.people.cards import account_card
from bod_core.users.models import utcnow
from fastapi import Query
from sqlalchemy import select

from ..models import TimetableReadGrant
from ..read_grants import ReadGrantCreate, ReadGrantRead, grant_view

router = domain_router("/timetable/read-grants", "timetable read grants")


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

        result = execute(
            current.repo, fresh, payload, "timetable.read_grant_create", None, apply
        )
        # opakovany prikaz nesmi vydavat odvolane povereni za platne
        grant = current.repo.one("timetable_read_grants", id=UUID(str(result["id"])))
        return grant_view(grant)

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
        grants = current.repo.table("timetable_read_grants")
        users = current.repo.table("users")
        groups = current.repo.table("teaching_groups")
        query = (
            select(
                grants,
                groups.c.name.label("group_name"),
                users.c.display_name,
                users.c.first_name,
                users.c.last_name,
                users.c.is_active,
            )
            .join(users, users.c.id == grants.c.user_id)
            .join(groups, groups.c.id == grants.c.group_id)
        )
        if "timetable.edit" not in fresh.permissions:
            query = query.where(grants.c.user_id == fresh.user.id)
        rows = current.repo.db.execute(
            query.order_by(grants.c.created_at.desc(), grants.c.id.desc())
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [
            grant_view({c.name: row[c.name] for c in grants.c})
            | {
                "group_name": row["group_name"],
                "recipient_name": account_card(row, fresh.user.id, show_avatar=False)[
                    "display_label"
                ],
            }
            for row in rows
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
