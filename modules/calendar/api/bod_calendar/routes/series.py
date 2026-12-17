from datetime import datetime
from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import authorize, instant, require
from bod_core.domain.workflows import audit, service
from bod_core.modules import run_hooks
from bod_core.operations.service import execute, reject
from bod_core.users.models import utcnow
from fastapi import Query
from sqlalchemy import select

from ..models import EventOccurrence, EventSeries, SchoolEvent
from ..occurrences import notify_occurrence
from ..series import (
    SeriesCancel,
    SeriesChange,
    SeriesCreate,
    SeriesRead,
    check_overlaps,
    permission,
    plan,
    series_view,
)
from ..service import editable

router = domain_router("/school-calendar/events", "event series")


@router.post("/{event_id}/series", response_model=SeriesRead, status_code=201)
def create_series(
    event_id: UUID, payload: SeriesCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "school_events", SchoolEvent, "calendar.write")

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
                "K této události nelze přidat sérii.",
            )
            targets = plan(payload, event["timezone"])
            require(
                bool(targets)
                and all(instant(start) > utcnow() for start, _ in targets.values()),
                "Série musí obsahovat budoucí výskyty.",
                reason="calendar_series_future_required",
            )
            existing = current.repo.rows("school_event_occurrences", event_id=event_id)
            check_overlaps(
                event,
                existing
                + [
                    {"starts_at": start, "ends_at": end, "status": "scheduled"}
                    for start, end in targets.values()
                ],
            )
            entity = EventSeries(
                event_id=event_id,
                starts_at=payload.starts_at,
                ends_at=payload.ends_at,
                timezone=event["timezone"],
                repeat_count=payload.repeat_count,
                excluded_dates=sorted(
                    item.isoformat() for item in payload.excluded_dates
                ),
                created_by=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            for position, (start, end) in targets.items():
                occurrence = EventOccurrence(
                    event_id=event_id,
                    series_id=entity.id,
                    series_position=position,
                    starts_at=start,
                    ends_at=end,
                    created_by=fresh.user.id,
                )
                current.repo.add(occurrence)
                current.repo.flush()
                audit(current, fresh, "calendar.occurrence_created", occurrence)
                notify_occurrence(
                    current, event, occurrence.model_dump(), payload.command_id
                )
            audit(current, fresh, "calendar.series_created", entity)
            return SeriesRead.model_validate(
                series_view(current.repo, entity.model_dump())
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "calendar.series_create", event_id, apply
        )

    return current.transaction(actor, permission(actor), action)


@router.get("/{event_id}/series", response_model=list[SeriesRead])
def list_series(
    event_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, "school_events", SchoolEvent, "calendar.write")

    def read(fresh: AccessContext) -> list[SeriesRead]:
        event = current.repo.one("school_events", id=event_id)
        authorize(editable(fresh, event), "Série spravuje pořadatel události.")
        table = current.repo.table("school_event_series")
        rows = current.repo.db.execute(
            select(table)
            .where(table.c.event_id == event_id)
            .order_by(table.c.created_at, table.c.id)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [
            SeriesRead.model_validate(series_view(current.repo, dict(row)))
            for row in rows
        ]

    return current.transaction(actor, permission(actor), read)


@router.get("/{event_id}/series/{series_id}", response_model=SeriesRead)
def read_series(
    event_id: UUID, series_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "school_events", SchoolEvent, "calendar.write")

    def read(fresh: AccessContext) -> SeriesRead:
        event = current.repo.one("school_events", id=event_id)
        authorize(editable(fresh, event), "Sérii spravuje pořadatel události.")
        row = current.repo.one("school_event_series", id=series_id)
        require(row["event_id"] == event_id, "Série nepatří k události.")
        return SeriesRead.model_validate(series_view(current.repo, row))

    return current.transaction(actor, permission(actor), read)


@router.patch("/{event_id}/series/{series_id}", response_model=SeriesRead)
def change_series(
    event_id: UUID,
    series_id: UUID,
    payload: SeriesChange,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "school_events", SchoolEvent, "calendar.write")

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
                "Sérii této události nelze změnit.",
            )
            entity = current.repo.entity(EventSeries, {"id": series_id})
            before = entity.model_dump()
            require(entity.event_id == event_id, "Série nepatří k události.")
            require(
                entity.status == "active",
                "Zrušenou sérii nelze měnit.",
                reason="calendar_series_cancelled",
            )
            revision = series_view(current.repo, before)["revision"]
            if revision != payload.expected_revision:
                reject(
                    "stale_revision",
                    "Série nebo její výskyty se změnily.",
                    current_revision=revision,
                )
            targets = plan(payload, entity.timezone)
            now = utcnow()
            all_rows = current.repo.rows("school_event_occurrences", event_id=event_id)
            own = {
                row["series_position"]: row
                for row in all_rows
                if row["series_id"] == series_id
            }
            projected = [row for row in all_rows if row["series_id"] != series_id]
            changes: list[
                tuple[dict[str, Any], datetime | None, datetime | None, str]
            ] = []
            for position, row in own.items():
                if instant(row["starts_at"]) <= now or row["is_exception"]:
                    projected.append(row)
                    continue
                if position not in targets:
                    changes.append((row, None, None, "cancelled"))
                    continue
                start, end = targets[position]
                require(
                    instant(start) > now,
                    "Změna nesmí přepsat minulý termín.",
                    reason="calendar_series_past_invalid",
                )
                projected.append(
                    row | {"starts_at": start, "ends_at": end, "status": "scheduled"}
                )
                changes.append((row, start, end, "scheduled"))
            additions = [
                (position, interval)
                for position, interval in targets.items()
                if position not in own and instant(interval[0]) > now
            ]
            projected.extend(
                {"starts_at": start, "ends_at": end, "status": "scheduled"}
                for _, (start, end) in additions
            )
            check_overlaps(event, projected)
            for row, target_start, target_end, status in changes:
                occurrence = current.repo.entity(EventOccurrence, {"id": row["id"]})
                if status == occurrence.status and (
                    target_start is None
                    or (
                        target_end is not None
                        and instant(target_start) == instant(occurrence.starts_at)
                        and instant(target_end) == instant(occurrence.ends_at)
                    )
                ):
                    continue
                old = occurrence.model_dump(mode="json")
                run_hooks(
                    "calendar.before_occurrence_change",
                    current.repo,
                    fresh,
                    event,
                    occurrence.model_dump(),
                    occurrence.model_dump()
                    | {
                        "starts_at": target_start or occurrence.starts_at,
                        "ends_at": target_end or occurrence.ends_at,
                        "status": status,
                    },
                )
                if target_start is not None and target_end is not None:
                    occurrence.starts_at, occurrence.ends_at = target_start, target_end
                occurrence.status, occurrence.updated_at = status, now
                current.repo.add(occurrence)
                current.repo.flush()
                current.access.repo.audit(
                    fresh,
                    "calendar.occurrence_changed",
                    "school_event_occurrences",
                    str(occurrence.id),
                    before=old,
                    after=occurrence.model_dump(mode="json")
                    | {"reason": payload.reason},
                    operation="updated",
                )
                notify_occurrence(
                    current, event, occurrence.model_dump(), payload.command_id
                )
            for position, (start, end) in additions:
                occurrence = EventOccurrence(
                    event_id=event_id,
                    series_id=series_id,
                    series_position=position,
                    starts_at=start,
                    ends_at=end,
                    created_by=fresh.user.id,
                )
                current.repo.add(occurrence)
                current.repo.flush()
                audit(current, fresh, "calendar.occurrence_created", occurrence)
                notify_occurrence(
                    current, event, occurrence.model_dump(), payload.command_id
                )
            entity.starts_at, entity.ends_at, entity.repeat_count = (
                payload.starts_at,
                payload.ends_at,
                payload.repeat_count,
            )
            entity.excluded_dates = sorted(
                item.isoformat() for item in payload.excluded_dates
            )
            entity.updated_at = now
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "calendar.series_changed", entity, before)
            return SeriesRead.model_validate(
                series_view(current.repo, entity.model_dump())
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "calendar.series_change", series_id, apply
        )

    return current.transaction(actor, permission(actor), action)


@router.post("/{event_id}/series/{series_id}/cancel", response_model=SeriesRead)
def cancel_series(
    event_id: UUID,
    series_id: UUID,
    payload: SeriesCancel,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "school_events", SchoolEvent, "calendar.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(
            editable(fresh, current.repo.one("school_events", id=event_id)),
            "Událost patří jinému pořadateli.",
        )

        def apply() -> dict[str, Any]:
            event = current.repo.one("school_events", id=event_id)
            authorize(editable(fresh, event), "Událost patří jinému pořadateli.")
            entity = current.repo.entity(EventSeries, {"id": series_id})
            before = entity.model_dump()
            require(
                entity.event_id == event_id and entity.status == "active",
                "Série není dostupná.",
                reason="calendar_series_cancelled",
            )
            revision = series_view(current.repo, before)["revision"]
            if revision != payload.expected_revision:
                reject(
                    "stale_revision",
                    "Série nebo její výskyty se změnily.",
                    current_revision=revision,
                )
            now = utcnow()
            for row in current.repo.rows(
                "school_event_occurrences", series_id=series_id
            ):
                if row["status"] != "scheduled" or instant(row["starts_at"]) <= now:
                    continue
                occurrence = current.repo.entity(EventOccurrence, {"id": row["id"]})
                old = occurrence.model_dump(mode="json")
                run_hooks(
                    "calendar.before_occurrence_change",
                    current.repo,
                    fresh,
                    event,
                    occurrence.model_dump(),
                    occurrence.model_dump() | {"status": "cancelled"},
                )
                occurrence.status, occurrence.updated_at = "cancelled", now
                current.repo.add(occurrence)
                current.repo.flush()
                current.access.repo.audit(
                    fresh,
                    "calendar.occurrence_changed",
                    "school_event_occurrences",
                    str(occurrence.id),
                    before=old,
                    after=occurrence.model_dump(mode="json")
                    | {"reason": payload.reason},
                    operation="updated",
                )
                notify_occurrence(
                    current, event, occurrence.model_dump(), payload.command_id
                )
            entity.status, entity.updated_at = "cancelled", now
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "calendar.series_cancelled", entity, before)
            return SeriesRead.model_validate(
                series_view(current.repo, entity.model_dump())
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "calendar.series_cancel", series_id, apply
        )

    return current.transaction(actor, permission(actor), action)
