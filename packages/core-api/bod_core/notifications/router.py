from datetime import datetime
from typing import Any
from uuid import UUID

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.resource import Resource
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.services import DomainService, authorize, require
from bod_core.operations.service import IdempotentCommand, execute
from bod_core.users.models import utcnow
from fastapi import APIRouter, Depends, Query
from pydantic import Field

from .models import Notification, NotificationPreference
from .service import EVENT_TYPES, allowed, visible

router = APIRouter(
    prefix="/notifications",
    tags=["notifications"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class NotificationRead(DomainRead):
    id: UUID
    sequence: int
    created_at: datetime
    read_at: datetime | None
    event_type: str
    source_type: str
    source_id: str
    parameters: dict[str, Any]


class NotificationPage(DomainRead):
    items: list[NotificationRead]
    unread_count: int
    watermark: int
    next_before_sequence: int | None


def service(session: SessionDep) -> DomainService:
    return DomainService(
        session,
        Resource(
            "notifications",
            Notification,
            DomainInput,
            DomainInput,
            NotificationRead,
            "profile.self.read",
            lock_namespace="notifications",
        ),
    )


@router.get("", response_model=NotificationPage)
def inbox(
    actor: CurrentContextDep,
    session: SessionDep,
    before_sequence: int | None = Query(None, ge=1),
    limit: int = Query(50, ge=1, le=100),
    unread_only: bool = False,
) -> object:
    current = service(session)

    def read(fresh: AccessContext) -> NotificationPage:
        rows = visible(current.repo, fresh)
        unread = sum(r["read_at"] is None for r in rows)
        watermark = max((r["sequence"] for r in rows), default=0)
        filtered = sorted(
            [
                r
                for r in rows
                if (before_sequence is None or r["sequence"] < before_sequence)
                and (not unread_only or r["read_at"] is None)
            ],
            key=lambda r: r["sequence"],
            reverse=True,
        )
        page = filtered[:limit]
        return NotificationPage(
            items=[
                NotificationRead.model_validate(
                    r | r["event"] | {"id": r["id"], "created_at": r["created_at"]}
                )
                for r in page
            ],
            unread_count=unread,
            watermark=watermark,
            next_before_sequence=page[-1]["sequence"]
            if len(filtered) > limit
            else None,
        )

    return current.transaction(actor, "profile.self.read", read)


class MarkRead(IdempotentCommand):
    through_sequence: int = Field(ge=0, strict=True)


class ReadResult(DomainRead):
    changed_count: int
    unread_count: int


@router.post("/read", response_model=ReadResult)
def mark_many(
    payload: MarkRead, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session)

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            rows = visible(current.repo, fresh)
            require(
                payload.through_sequence
                <= max((r["sequence"] for r in rows), default=0),
                "Hranice přečtení je novější než dostupná schránka.",
            )
            changed = 0
            for row in rows:
                if (
                    row["sequence"] <= payload.through_sequence
                    and row["read_at"] is None
                ):
                    entity = current.repo.entity(Notification, {"id": row["id"]})
                    entity.read_at = utcnow()
                    current.repo.add(entity)
                    changed += 1
            current.repo.flush()
            return {
                "changed_count": changed,
                "unread_count": sum(
                    r["read_at"] is None and r["sequence"] > payload.through_sequence
                    for r in rows
                ),
            }

        return execute(current.repo, fresh, payload, "notifications.read", None, apply)

    return current.transaction(actor, "profile.self.read", action)


@router.post("/{notification_id}/read", response_model=ReadResult)
def mark_one(
    notification_id: UUID,
    payload: IdempotentCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session)

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            entity = current.repo.entity(Notification, {"id": notification_id})
            authorize(entity.user_id == fresh.user.id, "Zpráva patří jinému uživateli.")
            event = current.repo.one("notification_events", id=entity.event_id)
            authorize(
                allowed(current.repo, fresh, event),
                "Ke zdroji zprávy již nemáš přístup.",
            )
            changed = int(entity.read_at is None)
            if entity.read_at is None:
                entity.read_at = utcnow()
                current.repo.add(entity)
            current.repo.flush()
            return {
                "changed_count": changed,
                "unread_count": sum(
                    r["read_at"] is None for r in visible(current.repo, fresh)
                ),
            }

        return execute(
            current.repo,
            fresh,
            payload,
            "notifications.read_one",
            notification_id,
            apply,
        )

    return current.transaction(actor, "profile.self.read", action)


class PreferenceWrite(DomainInput):
    event_type: str = Field(max_length=100)
    enabled: bool


@router.get("/preferences", response_model=list[PreferenceWrite])
def preferences(actor: CurrentContextDep, session: SessionDep) -> object:
    current = service(session)

    def read(fresh: AccessContext) -> object:
        saved = {
            r["event_type"]: r["enabled"]
            for r in current.repo.rows(
                "notification_preferences", user_id=fresh.user.id
            )
        }
        return [
            {"event_type": code, "enabled": saved.get(code, True)}
            for code in sorted(EVENT_TYPES)
        ]

    return current.transaction(actor, "profile.self.read", read)


@router.put("/preferences", response_model=PreferenceWrite)
def write_preference(
    payload: PreferenceWrite, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session)

    def action(fresh: AccessContext) -> object:
        require(payload.event_type in EVENT_TYPES, "Neznámý typ oznámení.")
        rows = current.repo.rows(
            "notification_preferences",
            user_id=fresh.user.id,
            event_type=payload.event_type,
        )
        entity = (
            current.repo.entity(
                NotificationPreference,
                {"user_id": fresh.user.id, "event_type": payload.event_type},
            )
            if rows
            else NotificationPreference(
                user_id=fresh.user.id, event_type=payload.event_type
            )
        )
        entity.enabled = payload.enabled
        current.repo.add(entity)
        current.repo.flush()
        return payload

    return current.transaction(actor, "profile.self.update", action)
