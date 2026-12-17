from typing import Any
from uuid import UUID

from fastapi import Query

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.resource import Resource
from bod_core.domain.router import domain_router
from bod_core.domain.schemas import DomainInput
from bod_core.domain.service import DomainService, authorize, require
from bod_core.operations.schemas import IdempotentCommand
from bod_core.operations.service import execute
from bod_core.users.models import utcnow

from .models import Notification, NotificationPreference
from .push import cancel_pending, public_configuration, validate_subscription
from .schemas import (
    MarkRead,
    NotificationPage,
    NotificationRead,
    PreferenceWrite,
    PushConfiguration,
    PushDeliveryRead,
    PushDeviceCreate,
    PushDeviceRead,
    ReadResult,
    WorkOverview,
    WorkProvider,
)
from .service import allowed, event_types, visible

router = domain_router("/notifications", "notifications")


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
            for code in sorted(event_types())
        ]

    return current.transaction(actor, "profile.self.read", read)


@router.put("/preferences", response_model=PreferenceWrite)
def write_preference(
    payload: PreferenceWrite, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session)

    def action(fresh: AccessContext) -> object:
        require(payload.event_type in event_types(), "Neznámý typ oznámení.")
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


@router.get("/work", response_model=WorkOverview)
def work_overview(actor: CurrentContextDep, session: SessionDep) -> object:
    from bod_core.modules import hook_results

    current = service(session)

    def read(fresh: AccessContext) -> WorkOverview:
        return WorkOverview(
            providers=[
                WorkProvider.model_validate(result)
                for result in hook_results("work.items", current.repo, fresh, 100)
            ]
        )

    return current.transaction(actor, "profile.self.read", read)


@router.post("/push-devices", response_model=PushDeviceRead, status_code=201)
def register_push_device(
    payload: PushDeviceCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    import hashlib
    import json

    from bod_core.auth.mfa import cipher

    from .models import PushDevice

    current = service(session)

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            validate_subscription(payload.endpoint, payload.p256dh, payload.auth)
            endpoint_hash = hashlib.sha256(payload.endpoint.encode()).hexdigest()
            rows = current.repo.rows(
                "notification_push_devices", endpoint_hash=endpoint_hash
            )
            if rows:
                authorize(
                    rows[0]["user_id"] == fresh.user.id, "Zařízení není dostupné."
                )
                entity = current.repo.entity(PushDevice, {"id": rows[0]["id"]})
                before = entity.model_dump(mode="json")
                cancel_pending(current.repo, entity.id, "push_subscription_replaced")
            else:
                entity = PushDevice(
                    user_id=fresh.user.id,
                    endpoint_hash=endpoint_hash,
                    label=payload.label,
                )
                before = None
            secret = json.dumps(
                {
                    "endpoint": payload.endpoint,
                    "p256dh": payload.p256dh,
                    "auth": payload.auth,
                },
                separators=(",", ":"),
            )
            entity.encrypted_payload = cipher().encrypt(secret.encode()).decode()
            entity.label, entity.revoked_at = payload.label, None
            current.repo.add(entity)
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "notifications.push_device_registered",
                "notification_push_devices",
                str(entity.id),
                before={"revoked": bool(before and before["revoked_at"])},
                after={"label": entity.label},
                operation="updated" if before else "created",
            )
            return (
                PushDeviceRead.model_validate(entity)
                .model_copy(
                    update={
                        "delivery_available": public_configuration()[
                            "delivery_available"
                        ]
                        and entity.revoked_at is None
                    }
                )
                .model_dump(mode="json")
            )

        result = execute(
            current.repo,
            fresh,
            payload,
            "notifications.push_device_register",
            None,
            apply,
        )
        device = current.repo.one("notification_push_devices", id=UUID(result["id"]))
        return result | {
            "delivery_available": public_configuration()["delivery_available"]
            and device["revoked_at"] is None
        }

    return current.transaction(actor, "profile.self.update", action)


@router.get("/push-devices", response_model=list[PushDeviceRead])
def list_push_devices(
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    from sqlalchemy import select

    current = service(session)

    def read(fresh: AccessContext) -> list[PushDeviceRead]:
        table = current.repo.table("notification_push_devices")
        rows = current.repo.db.execute(
            select(table)
            .where(table.c.user_id == fresh.user.id)
            .order_by(table.c.created_at.desc(), table.c.id)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [
            PushDeviceRead.model_validate(dict(row)).model_copy(
                update={
                    "delivery_available": public_configuration()["delivery_available"]
                    and row["revoked_at"] is None
                }
            )
            for row in rows
        ]

    return current.transaction(actor, "profile.self.read", read)


@router.post("/push-devices/{device_id}/revoke", response_model=PushDeviceRead)
def revoke_push_device(
    device_id: UUID,
    payload: IdempotentCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    from .models import PushDevice

    current = service(session)

    def action(fresh: AccessContext) -> dict[str, Any]:
        row = current.repo.one("notification_push_devices", id=device_id)
        authorize(row["user_id"] == fresh.user.id, "Zařízení není dostupné.")

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(PushDevice, {"id": device_id})
            authorize(entity.user_id == fresh.user.id, "Zařízení není dostupné.")
            if entity.revoked_at is None:
                cancel_pending(current.repo, entity.id, "push_subscription_revoked")
                entity.revoked_at, entity.encrypted_payload = utcnow(), None
                current.repo.add(entity)
                current.repo.flush()
                current.access.repo.audit(
                    fresh,
                    "notifications.push_device_revoked",
                    "notification_push_devices",
                    str(entity.id),
                    operation="updated",
                )
            return (
                PushDeviceRead.model_validate(entity)
                .model_copy(
                    update={
                        "delivery_available": public_configuration()[
                            "delivery_available"
                        ]
                        and entity.revoked_at is None
                    }
                )
                .model_dump(mode="json")
            )

        return execute(
            current.repo,
            fresh,
            payload,
            "notifications.push_device_revoke",
            device_id,
            apply,
        )

    return current.transaction(actor, "profile.self.update", action)


@router.get("/push-config", response_model=PushConfiguration)
def push_configuration() -> object:
    return public_configuration()


@router.get(
    "/push-devices/{device_id}/deliveries", response_model=list[PushDeliveryRead]
)
def push_deliveries(
    device_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    from sqlalchemy import select

    current = service(session)

    def read(fresh: AccessContext) -> object:
        device = current.repo.one("notification_push_devices", id=device_id)
        authorize(device["user_id"] == fresh.user.id, "Zařízení není dostupné.")
        table = current.repo.table("notification_push_deliveries")
        return [
            dict(row)
            for row in current.repo.db.execute(
                select(table)
                .where(table.c.device_id == device_id)
                .order_by(table.c.available_at.desc(), table.c.id)
                .offset(offset)
                .limit(limit)
            ).mappings()
        ]

    return current.transaction(actor, "profile.self.read", read)
