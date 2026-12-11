from datetime import datetime
from typing import Any, Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainRead
from bod_core.domain.services import authorize, instant, require
from bod_core.domain.workflows import audit, check_revision, record_revision, service
from bod_core.notifications.service import emit
from bod_core.operations.service import IdempotentCommand, RevisionCommand, execute
from bod_core.users.models import utcnow
from bod_school.audiences import SchoolAudience, teaches_group
from bod_school.repository import group_students
from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import select

from .models import EventOccurrence, SchoolEvent
from .notifications import recipients as notification_recipients
from .router import editable

router = APIRouter(
    prefix="/school-calendar/events",
    tags=["event occurrences"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class OccurrenceCreate(IdempotentCommand):
    starts_at: datetime
    ends_at: datetime


class OccurrenceChange(RevisionCommand):
    starts_at: datetime
    ends_at: datetime
    status: Literal["scheduled", "cancelled"]
    reason: str = Field(min_length=1, max_length=1000)


class OccurrenceRead(DomainRead):
    id: UUID
    event_id: UUID
    series_id: UUID | None = None
    series_position: int | None = None
    is_exception: bool = False
    starts_at: datetime
    ends_at: datetime
    status: Literal["scheduled", "cancelled"]
    created_by: UUID
    created_at: datetime
    updated_at: datetime
    revision: str
    notifications_available: bool = True


def occurrence_recipient_allowed(
    repo: Any, actor: AccessContext, event: dict[str, Any]
) -> bool:
    day = instant(event["starts_at"]).astimezone(ZoneInfo(event["timezone"])).date()
    members = (
        set().union(
            *(
                group_students(repo, UUID(group), day)
                for group in event["target_group_ids"]
            )
        )
        if event["target_group_ids"]
        else set()
    )
    return bool(
        SchoolAudience(repo, actor).students(event, day=day)
        & members
        & {UUID(identity) for identity in event["recipient_ids"]}
    )


def notify_occurrence(
    current: Any, event: dict[str, Any], occurrence: dict[str, Any], command_id: UUID
) -> None:
    if event["status"] != "active":
        return
    effective = event | {
        "starts_at": occurrence["starts_at"],
        "ends_at": occurrence["ends_at"],
    }
    day = (
        instant(effective["starts_at"])
        .astimezone(ZoneInfo(effective["timezone"]))
        .date()
    )
    members = (
        set().union(
            *(
                group_students(current.repo, UUID(group), day)
                for group in effective["target_group_ids"]
            )
        )
        if effective["target_group_ids"]
        else set()
    )
    effective["recipient_ids"] = [
        identity for identity in effective["recipient_ids"] if UUID(identity) in members
    ]
    emit(
        current.repo,
        key=f"calendar:occurrence:{command_id}:{occurrence['id']}:{record_revision(occurrence)}",
        event_type="calendar.occurrence_changed",
        source_type="school_event_occurrences",
        source_id=str(occurrence["id"]),
        parameters={
            "event_id": str(event["id"]),
            "occurrence_id": str(occurrence["id"]),
        },
        recipients=notification_recipients(current.repo, effective),
    )


def view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {"revision": record_revision(row)}


def validate_interval(starts_at: datetime, ends_at: datetime) -> None:
    require(
        starts_at.tzinfo is not None
        and ends_at.tzinfo is not None
        and starts_at < ends_at,
        "Výskyt vyžaduje platný interval s časovým pásmem.",
        reason="calendar_occurrence_interval_invalid",
    )


@router.post("/{event_id}/occurrences", response_model=OccurrenceRead, status_code=201)
def create_occurrence(
    event_id: UUID,
    payload: OccurrenceCreate,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "school_events", SchoolEvent, "calendar.write")
    permission = (
        "calendar.write" if "calendar.write" in actor.permissions else "calendar.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(
            editable(fresh, current.repo.one("school_events", id=event_id)),
            "Událost patří jinému pořadateli.",
        )

        def apply() -> dict[str, Any]:
            event = current.repo.one("school_events", id=event_id)
            authorize(editable(fresh, event), "Událost patří jinému pořadateli.")
            require(
                event["status"] in {"draft", "active"},
                "K této události nelze přidat výskyt.",
            )
            validate_interval(payload.starts_at, payload.ends_at)
            require(
                instant(payload.starts_at) > utcnow(),
                "Výskyt musí začínat v budoucnosti.",
            )
            rows = current.repo.rows("school_event_occurrences", event_id=event_id)
            require(
                not (
                    instant(event["starts_at"]) < instant(payload.ends_at)
                    and instant(payload.starts_at) < instant(event["ends_at"])
                )
                and not any(
                    row["status"] == "scheduled"
                    and instant(row["starts_at"]) < instant(payload.ends_at)
                    and instant(payload.starts_at) < instant(row["ends_at"])
                    for row in rows
                ),
                "Výskyt se překrývá s jiným výskytem události.",
                reason="calendar_occurrence_overlap",
            )
            entity = EventOccurrence(
                event_id=event_id,
                starts_at=payload.starts_at,
                ends_at=payload.ends_at,
                created_by=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "calendar.occurrence_created", entity)
            notify_occurrence(current, event, entity.model_dump(), payload.command_id)
            return OccurrenceRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo, fresh, payload, "calendar.occurrence_create", event_id, apply
        )

    return current.transaction(actor, permission, action)


@router.get("/{event_id}/occurrences", response_model=list[OccurrenceRead])
def list_occurrences(
    event_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, "school_events", SchoolEvent, "calendar.read")
    permission = next(
        (
            p
            for p in ("calendar.read", "calendar.write", "calendar.manage")
            if p in actor.permissions
        ),
        "calendar.read",
    )

    def read(fresh: AccessContext) -> list[OccurrenceRead]:
        event = current.repo.one("school_events", id=event_id)
        may_edit = editable(fresh, event)
        authorize(
            may_edit
            or (
                event["status"] in {"active", "cancelled"}
                and "calendar.read" in fresh.permissions
            ),
            "Událost není dostupná.",
        )
        table = current.repo.table("school_event_occurrences")
        rows = current.repo.db.execute(
            select(table)
            .where(table.c.event_id == event_id)
            .order_by(table.c.starts_at, table.c.id)
        ).mappings()
        result: list[OccurrenceRead] = []
        matched = 0
        for row in rows:
            if not may_edit:
                day = (
                    instant(row["starts_at"])
                    .astimezone(ZoneInfo(event["timezone"]))
                    .date()
                )
                if not occurrence_recipient_allowed(
                    current.repo, fresh, event | {"starts_at": row["starts_at"]}
                ) and not any(
                    teaches_group(current.repo, fresh, UUID(group), day)
                    for group in event["target_group_ids"]
                ):
                    continue
            if matched >= offset:
                result.append(OccurrenceRead.model_validate(view(dict(row))))
                if len(result) >= limit:
                    break
            matched += 1
        return result

    return current.transaction(actor, permission, read)


@router.patch("/{event_id}/occurrences/{occurrence_id}", response_model=OccurrenceRead)
def change_occurrence(
    event_id: UUID,
    occurrence_id: UUID,
    payload: OccurrenceChange,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "school_events", SchoolEvent, "calendar.write")
    permission = (
        "calendar.write" if "calendar.write" in actor.permissions else "calendar.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(
            editable(fresh, current.repo.one("school_events", id=event_id)),
            "Událost patří jinému pořadateli.",
        )

        def apply() -> dict[str, Any]:
            event = current.repo.one("school_events", id=event_id)
            authorize(editable(fresh, event), "Událost patří jinému pořadateli.")
            entity = current.repo.entity(EventOccurrence, {"id": occurrence_id})
            before = entity.model_dump()
            require(entity.event_id == event_id, "Výskyt nepatří k události.")
            check_revision(payload, before)
            require(
                event["status"] in {"draft", "active"}
                and entity.status == "scheduled"
                and utcnow() < instant(entity.starts_at),
                "Historický nebo zrušený výskyt nelze měnit.",
            )
            validate_interval(payload.starts_at, payload.ends_at)
            require(
                instant(payload.starts_at) > utcnow(),
                "Výskyt musí začínat v budoucnosti.",
            )
            rows = current.repo.rows("school_event_occurrences", event_id=event_id)
            require(
                payload.status == "cancelled"
                or (
                    not (
                        instant(event["starts_at"]) < instant(payload.ends_at)
                        and instant(payload.starts_at) < instant(event["ends_at"])
                    )
                    and not any(
                        row["id"] != occurrence_id
                        and row["status"] == "scheduled"
                        and instant(row["starts_at"]) < instant(payload.ends_at)
                        and instant(payload.starts_at) < instant(row["ends_at"])
                        for row in rows
                    )
                ),
                "Výskyty se nesmějí překrývat.",
                reason="calendar_occurrence_overlap",
            )
            entity.starts_at, entity.ends_at, entity.status, entity.updated_at = (
                payload.starts_at,
                payload.ends_at,
                payload.status,
                utcnow(),
            )
            if entity.series_id is not None:
                entity.is_exception = True
            current.repo.add(entity)
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "calendar.occurrence_changed",
                "school_event_occurrences",
                str(entity.id),
                before=before,
                after=entity.model_dump(mode="json") | {"reason": payload.reason},
                operation="updated",
            )
            notify_occurrence(current, event, entity.model_dump(), payload.command_id)
            return OccurrenceRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo,
            fresh,
            payload,
            "calendar.occurrence_change",
            occurrence_id,
            apply,
        )

    return current.transaction(actor, permission, action)
