from datetime import datetime, time, timedelta
from typing import Any, Literal
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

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
from bod_core.domain.services import authorize, instant, require
from bod_core.domain.workflows import audit, check_revision, record_revision, service
from bod_core.operations.service import IdempotentCommand, RevisionCommand, execute
from bod_core.users.models import utcnow
from bod_school.audiences import (
    SchoolAudience,
    record_recipient_allowed,
    teaches_group,
)
from bod_school.repository import group_students
from fastapi import APIRouter, Depends, Query
from pydantic import Field

from .models import SchoolEvent

router = APIRouter(
    prefix="/school-calendar",
    tags=["school calendar"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class CreateEvent(IdempotentCommand):
    title: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=20000)
    starts_at: datetime
    ends_at: datetime
    all_day: bool = False
    timezone: str = Field(default="Europe/Prague", min_length=1, max_length=100)
    location: str | None = Field(default=None, max_length=500)
    target_group_ids: list[UUID] = Field(min_length=1, max_length=100)


class EventRead(DomainRead):
    id: UUID
    title: str
    description: str | None
    organizer_id: UUID
    starts_at: datetime
    ends_at: datetime
    all_day: bool
    timezone: str
    location: str | None
    target_group_ids: list[UUID]
    status: Literal["active", "cancelled"]
    created_at: datetime
    updated_at: datetime
    revision: str


def editable(actor: AccessContext, row: dict[str, Any]) -> bool:
    return (
        "calendar.manage" in actor.permissions
        or "calendar.write" in actor.permissions
        and row["organizer_id"] == actor.user.id
    )


def view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {"revision": record_revision(row)}


def validate(payload: CreateEvent) -> None:
    require(
        payload.starts_at < payload.ends_at <= payload.starts_at + timedelta(days=366),
        "Neplatný interval události.",
    )
    try:
        zone = ZoneInfo(payload.timezone)
    except (ZoneInfoNotFoundError, ValueError):
        require(False, "Neznámé časové pásmo události.")
        return
    if payload.all_day:
        require(
            payload.starts_at.astimezone(zone).time() == time.min
            and payload.ends_at.astimezone(zone).time() == time.min,
            "Celodenní událost začíná a končí o místní půlnoci; konec je výlučný.",
        )


@router.post("/events", response_model=EventRead, status_code=201)
def create(
    payload: CreateEvent, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "school_events", SchoolEvent, "calendar.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            validate(payload)
            day = payload.starts_at.astimezone(ZoneInfo(payload.timezone)).date()
            recipients: set[UUID] = set()
            for group_id in payload.target_group_ids:
                current.repo.one("teaching_groups", id=group_id)
                authorize(
                    "calendar.manage" in fresh.permissions
                    or teaches_group(current.repo, fresh, group_id, day),
                    "Událost míří do cizí skupiny.",
                )
                recipients.update(group_students(current.repo, group_id, day))
            require(bool(recipients), "Událost musí mít známé příjemce.")
            entity = SchoolEvent(
                **payload.model_dump(exclude={"command_id", "target_group_ids"}),
                target_group_ids=list(map(str, payload.target_group_ids)),
                recipient_ids=sorted(map(str, recipients)),
                organizer_id=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "calendar.event_created", entity)
            return EventRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(current.repo, fresh, payload, "calendar.create", None, apply)

    return current.transaction(actor, "calendar.write", action)


@router.get("/events", response_model=list[EventRead])
def events(
    date_from: datetime,
    date_to: datetime,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    require(
        date_from.tzinfo is not None
        and date_to.tzinfo is not None
        and date_from < date_to <= date_from + timedelta(days=366),
        "Rozsah musí obsahovat časové pásmo a mít nejvýše rok.",
    )
    current = service(session, "school_events", SchoolEvent, "calendar.read")
    permission = next(
        (
            p
            for p in ("calendar.read", "calendar.write", "calendar.manage")
            if p in actor.permissions
        ),
        "calendar.read",
    )

    def read(fresh: AccessContext) -> object:
        audience = SchoolAudience(current.repo, fresh)
        return [
            view(r)
            for r in sorted(
                current.repo.rows("school_events"),
                key=lambda r: (r["starts_at"], str(r["id"])),
            )
            if instant(r["starts_at"]) < date_to
            and date_from < instant(r["ends_at"])
            and (
                editable(fresh, r)
                or audience.recipient_allowed(r)
                or any(
                    teaches_group(
                        current.repo,
                        fresh,
                        UUID(g),
                        instant(r["starts_at"])
                        .astimezone(ZoneInfo(r["timezone"]))
                        .date(),
                    )
                    for g in r["target_group_ids"]
                )
            )
        ][offset : offset + limit]

    return current.transaction(actor, permission, read)


class ChangeEvent(RevisionCommand):
    title: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=20000)
    starts_at: datetime
    ends_at: datetime
    all_day: bool = False
    timezone: str = Field(default="Europe/Prague", max_length=100)
    location: str | None = Field(default=None, max_length=500)
    status: Literal["active", "cancelled"] = "active"


@router.patch("/events/{event_id}", response_model=EventRead)
def change(
    event_id: UUID, payload: ChangeEvent, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "school_events", SchoolEvent, "calendar.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            entity = current.repo.entity(SchoolEvent, {"id": event_id})
            old = entity.model_dump()
            authorize(editable(fresh, old), "Událost spravuje její pořadatel.")
            check_revision(payload, old)
            validate(
                CreateEvent(
                    command_id=payload.command_id,
                    **payload.model_dump(
                        exclude={"command_id", "expected_revision", "status"}
                    ),
                    target_group_ids=[UUID(i) for i in entity.target_group_ids],
                )
            )
            if (
                payload.starts_at != instant(entity.starts_at)
                or payload.timezone != entity.timezone
            ):
                day = payload.starts_at.astimezone(ZoneInfo(payload.timezone)).date()
                recipients = set().union(
                    *(
                        group_students(current.repo, UUID(group_id), day)
                        for group_id in entity.target_group_ids
                    )
                )
                require(bool(recipients), "Událost musí mít známé příjemce.")
                entity.recipient_ids = sorted(map(str, recipients))
            for key, value in payload.model_dump(
                exclude={"command_id", "expected_revision"}
            ).items():
                setattr(entity, key, value)
            entity.updated_at = utcnow()
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "calendar.event_changed", entity, old)
            return EventRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(current.repo, fresh, payload, "calendar.change", event_id, apply)

    return current.transaction(actor, "calendar.write", action)


def media_authorize(
    repo: DomainRepository,
    actor: AccessContext,
    source_type: str,
    source_id: UUID,
    write: bool,
) -> bool | None:
    if source_type != "school_events":
        return None
    rows = repo.rows("school_events", id=source_id)
    if not rows:
        return False
    return (
        editable(actor, rows[0])
        or not write
        and "calendar.read" in actor.permissions
        and record_recipient_allowed(repo, actor, rows[0])
    )
