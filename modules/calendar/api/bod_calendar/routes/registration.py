from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import authorize, instant, require
from bod_core.domain.workflows import audit, check_revision, record_revision, service
from bod_core.operations.schemas import IdempotentCommand
from bod_core.operations.service import execute
from bod_core.users.models import utcnow
from fastapi import Query

from ..models import EventRegistration, EventRegistrationSettings, SchoolEvent
from ..registration import (
    RegistrationOverview,
    RegistrationParticipant,
    RegistrationRead,
    SetRegistration,
    SettingsRead,
    reconcile_waiting,
)
from ..service import editable

router = domain_router("/school-calendar/events", "event registration")


@router.post(
    "/{event_id}/registration-settings", response_model=SettingsRead, status_code=201
)
def create_settings(
    event_id: UUID,
    payload: SetRegistration,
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
            check_revision(payload, event)
            require(
                event["status"] in {"draft", "active"}
                and utcnow() < instant(event["starts_at"]),
                "Přihlašování nelze nastavit pro tuto událost.",
            )
            require(
                not current.repo.rows("event_registration_settings", event_id=event_id),
                "Přihlašování je již nastaveno.",
            )
            entity = EventRegistrationSettings(
                event_id=event_id, capacity=payload.capacity, created_by=fresh.user.id
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "calendar.registration_settings_created", entity)
            return SettingsRead.model_validate(
                entity.model_dump() | {"revision": record_revision(entity.model_dump())}
            ).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "calendar.registration_settings",
            event_id,
            apply,
        )

    return current.transaction(actor, permission, action)


@router.get("/{event_id}/registration-settings", response_model=SettingsRead)
def read_settings(
    event_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "school_events", SchoolEvent, "calendar.write")
    permission = (
        "calendar.write" if "calendar.write" in actor.permissions else "calendar.manage"
    )

    def read(fresh: AccessContext) -> dict[str, Any]:
        event = current.repo.one("school_events", id=event_id)
        authorize(editable(fresh, event), "Událost patří jinému pořadateli.")
        row = current.repo.one("event_registration_settings", event_id=event_id)
        return row | {"revision": record_revision(row)}

    return current.transaction(actor, permission, read)


@router.patch("/{event_id}/registration-settings", response_model=SettingsRead)
def update_settings(
    event_id: UUID,
    payload: SetRegistration,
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
                event["status"] in {"draft", "active"}
                and utcnow() < instant(event["starts_at"]),
                "Přihlašování již nelze změnit.",
            )
            entity = current.repo.entity(
                EventRegistrationSettings, {"event_id": event_id}
            )
            before = entity.model_dump()
            check_revision(payload, before)
            rows = current.repo.rows("event_registrations", event_id=event_id)
            require(
                sum(
                    r["status"] == "registered"
                    and str(r["student_id"]) in event["recipient_ids"]
                    for r in rows
                )
                <= payload.capacity,
                "Kapacita nemůže být menší než počet přihlášených.",
                reason="calendar_registration_capacity_below_registered",
            )
            entity.capacity = payload.capacity
            current.repo.add(entity)
            current.repo.flush()
            audit(
                current, fresh, "calendar.registration_settings_changed", entity, before
            )
            reconcile_waiting(current, fresh, event, entity.capacity)
            return SettingsRead.model_validate(
                entity.model_dump() | {"revision": record_revision(entity.model_dump())}
            ).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "calendar.registration_settings_update",
            event_id,
            apply,
        )

    return current.transaction(actor, permission, action)


@router.get(
    "/{event_id}/registration-participants",
    response_model=list[RegistrationParticipant],
)
def registration_participants(
    event_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, "school_events", SchoolEvent, "calendar.write")
    permission = (
        "calendar.write" if "calendar.write" in actor.permissions else "calendar.manage"
    )

    def read(fresh: AccessContext) -> list[dict[str, Any]]:
        event = current.repo.one("school_events", id=event_id)
        authorize(editable(fresh, event), "Událost patří jinému pořadateli.")
        rows = sorted(
            current.repo.rows("event_registrations", event_id=event_id),
            key=lambda row: (instant(row["updated_at"]), str(row["id"])),
        )[offset : offset + limit]
        users = {
            u["id"]: u
            for u in current.repo.rows("people")
            if u["id"] in {row["student_id"] for row in rows}
        }
        return [
            row
            | {
                "student_name": users[row["student_id"]]["display_name"]
                or " ".join(
                    part
                    for part in (
                        users[row["student_id"]]["first_name"],
                        users[row["student_id"]]["last_name"],
                    )
                    if part
                )
                or users[row["student_id"]]["username"]
            }
            for row in rows
        ]

    return current.transaction(actor, permission, read)


@router.post(
    "/{event_id}/registration-participants/{student_id}/cancel",
    response_model=RegistrationRead,
)
def cancel_participant(
    event_id: UUID,
    student_id: UUID,
    payload: IdempotentCommand,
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
                utcnow() < instant(event["starts_at"]), "Přihlašování již skončilo."
            )
            row = current.repo.one(
                "event_registrations", event_id=event_id, student_id=student_id
            )
            entity = current.repo.entity(EventRegistration, {"id": row["id"]})
            if entity.status != "cancelled":
                before = entity.model_dump(mode="json")
                entity.status, entity.updated_at = "cancelled", utcnow()
                current.repo.add(entity)
                current.repo.flush()
                audit(
                    current,
                    fresh,
                    "calendar.event_registration_cancelled",
                    entity,
                    before,
                )
                settings = current.repo.one(
                    "event_registration_settings", event_id=event_id
                )
                reconcile_waiting(current, fresh, event, settings["capacity"])
            return RegistrationRead.model_validate(entity).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "calendar.event_registration_admin_cancel",
            {"event_id": event_id, "student_id": student_id},
            apply,
        )

    return current.transaction(actor, permission, action)


@router.post("/{event_id}/registration", response_model=RegistrationRead)
def join_event(
    event_id: UUID,
    payload: IdempotentCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "school_events", SchoolEvent, "calendar.read")

    def action(fresh: AccessContext) -> dict[str, Any]:
        event = current.repo.one("school_events", id=event_id)
        authorize(
            fresh.context_type == "student"
            and str(fresh.person_id) in event["recipient_ids"]
            and event["status"] == "active",
            "Přihlášení není dostupné.",
        )

        def apply() -> dict[str, Any]:
            event = current.repo.one("school_events", id=event_id)
            authorize(
                fresh.context_type == "student"
                and str(fresh.person_id) in event["recipient_ids"]
                and event["status"] == "active",
                "Přihlášení není dostupné.",
            )
            require(utcnow() < instant(event["starts_at"]), "Přihlášení již skončilo.")
            settings = current.repo.one(
                "event_registration_settings", event_id=event_id
            )
            rows = current.repo.rows(
                "event_registrations", event_id=event_id, student_id=fresh.person_id
            )
            reconcile_waiting(current, fresh, event, settings["capacity"])
            registrations = current.repo.rows("event_registrations", event_id=event_id)
            rows = [
                row for row in registrations if row["student_id"] == fresh.person_id
            ]
            if rows and rows[0]["status"] in {"registered", "waiting"}:
                return RegistrationRead.model_validate(rows[0]).model_dump(mode="json")
            entity = (
                current.repo.entity(EventRegistration, {"id": rows[0]["id"]})
                if rows
                else EventRegistration(event_id=event_id, student_id=fresh.person_id)
            )
            before = entity.model_dump(mode="json") if rows else None
            entity.status = (
                "registered"
                if sum(row["status"] == "registered" for row in registrations)
                < settings["capacity"]
                else "waiting"
            )
            entity.updated_at = utcnow()
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "calendar.event_registered", entity, before)
            return RegistrationRead.model_validate(entity).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "calendar.event_join", event_id, apply
        )

    return current.transaction(actor, "calendar.read", action)


@router.post("/{event_id}/registration/cancel", response_model=RegistrationRead)
def leave_event(
    event_id: UUID,
    payload: IdempotentCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "school_events", SchoolEvent, "calendar.read")

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(fresh.context_type == "student", "Odhlášení je určeno žákovi.")

        def apply() -> dict[str, Any]:
            event = current.repo.one("school_events", id=event_id)
            require(utcnow() < instant(event["starts_at"]), "Odhlášení již skončilo.")
            row = current.repo.one(
                "event_registrations", event_id=event_id, student_id=fresh.person_id
            )
            entity = current.repo.entity(EventRegistration, {"id": row["id"]})
            if entity.status != "cancelled":
                before = entity.model_dump(mode="json")
                entity.status, entity.updated_at = "cancelled", utcnow()
                current.repo.add(entity)
                current.repo.flush()
                audit(
                    current,
                    fresh,
                    "calendar.event_registration_cancelled",
                    entity,
                    before,
                )
                settings = current.repo.one(
                    "event_registration_settings", event_id=event_id
                )
                reconcile_waiting(current, fresh, event, settings["capacity"])
            return RegistrationRead.model_validate(entity).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "calendar.event_leave", event_id, apply
        )

    return current.transaction(actor, "calendar.read", action)


@router.get("/{event_id}/registration", response_model=RegistrationOverview)
def registration_overview(
    event_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "school_events", SchoolEvent, "calendar.read")

    def read(fresh: AccessContext) -> RegistrationOverview:
        event = current.repo.one("school_events", id=event_id)
        own = current.repo.rows(
            "event_registrations", event_id=event_id, student_id=fresh.person_id
        )
        authorize(
            fresh.context_type == "student"
            and event["status"] == "active"
            and str(fresh.person_id) in event["recipient_ids"],
            "Přihlášení není dostupné.",
        )
        settings = current.repo.one("event_registration_settings", event_id=event_id)
        rows = current.repo.rows("event_registrations", event_id=event_id)
        count = sum(row["status"] == "registered" for row in rows)
        waiting = sorted(
            (row for row in rows if row["status"] == "waiting"),
            key=lambda row: (instant(row["updated_at"]), str(row["id"])),
        )
        return RegistrationOverview(
            event_id=event_id,
            capacity=settings["capacity"],
            registered_count=count,
            my_status=own[0]["status"] if own else None,
            waiting_count=len(waiting),
            my_waiting_position=next(
                (
                    index
                    for index, row in enumerate(waiting, 1)
                    if row["student_id"] == fresh.person_id
                ),
                None,
            ),
            registration_open=(
                event["status"] == "active"
                and str(fresh.person_id) in event["recipient_ids"]
                and utcnow() < instant(event["starts_at"])
            ),
        )

    return current.transaction(actor, "calendar.read", read)
