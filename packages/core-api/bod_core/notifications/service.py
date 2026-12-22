from collections.abc import Iterator
from datetime import timedelta
from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.audit.models import AuditEvent
from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import instant
from bod_core.modules import enabled, hook_results
from bod_core.users.models import utcnow

from .models import Notification, NotificationEvent

EVENT_TYPES = {
    "classbook.excuse_submitted",
    "classbook.excuse_decided",
    "timetable.lesson_changed",
}
RETENTION_DAYS = 180


def event_types() -> set[str]:
    result = {code for code in EVENT_TYPES if enabled(code.split(".", 1)[0])}
    for registered in hook_results("notification.types"):
        result.update(registered)
    return result


def emit(
    repo: DomainRepository,
    *,
    key: str,
    event_type: str,
    source_type: str,
    source_id: str,
    parameters: dict[str, Any],
    recipients: set[UUID],
    created_at: Any = None,
    recipient_kind: str = "account",
) -> None:
    if recipient_kind == "person":
        from bod_core.people.repository import account_ids

        recipients = account_ids(repo, recipients)
    if repo.rows("notification_events", deduplication_key=key):
        return
    existing = {u["id"] for u in repo.rows("users") if u["is_active"]}
    disabled = {
        r["user_id"]
        for r in repo.rows("notification_preferences", event_type=event_type)
        if not r["enabled"]
    }
    event = NotificationEvent(
        deduplication_key=key,
        event_type=event_type,
        source_type=source_type,
        source_id=source_id,
        parameters=parameters,
        recipients=sorted(map(str, (recipients & existing) - disabled)),
        created_at=created_at or utcnow(),
    )
    repo.add(event)
    repo.flush()
    deliver(repo, event.model_dump())


def deliver(repo: DomainRepository, event: dict[str, Any]) -> None:
    existing = {r["user_id"] for r in repo.rows("notifications", event_id=event["id"])}
    disabled = {
        r["user_id"]
        for r in repo.rows("notification_preferences", event_type=event["event_type"])
        if not r["enabled"]
    }
    for recipient in event["recipients"]:
        identity = UUID(recipient)
        if identity not in existing and identity not in disabled:
            notification = Notification(
                user_id=identity, event_id=event["id"], created_at=event["created_at"]
            )
            repo.add(notification)
            repo.flush()
            from .push import enqueue

            enqueue(repo, notification)
    repo.flush()


def allowed(
    repo: DomainRepository, actor: AccessContext, event: dict[str, Any]
) -> bool:
    if event["source_type"] == "account_security":
        return event["source_id"] == str(actor.user.id) and event["event_type"] in {
            "identity.new_browser",
            "identity.recovered",
        }
    checks = hook_results("notification.authorize", repo, actor, event)
    return any(result is True for result in checks) and not any(
        result is False for result in checks
    )


def visible(repo: DomainRepository, actor: AccessContext) -> list[dict[str, Any]]:
    from sqlalchemy import select

    notifications = repo.table("notifications")
    events = repo.table("notification_events")
    cutoff = utcnow() - timedelta(days=RETENTION_DAYS)
    query = (
        select(
            notifications,
            *[
                column.label("notification_event__" + column.name)
                for column in events.columns
            ],
        )
        .join(events, events.c.id == notifications.c.event_id)
        .where(
            notifications.c.user_id == actor.user.id,
            notifications.c.created_at >= cutoff,
        )
    )
    result = []
    permissions: dict[UUID, bool] = {}
    for mapping in repo.db.execute(query).mappings():
        event = {
            column.name: mapping["notification_event__" + column.name]
            for column in events.columns
        }
        key = event["id"]
        if key not in permissions:
            permissions[key] = allowed(repo, actor, event)
        if permissions[key]:
            result.append(
                {column.name: mapping[column.name] for column in notifications.columns}
                | {"event": event}
            )
    return result


def missing_notification_events(
    repo: DomainRepository, *entity_types: str
) -> Iterator[AuditEvent]:
    from sqlalchemy import String, cast, exists, select

    audit = repo.table("audit_events")
    delivered = repo.table("notification_events")
    # obnovujeme jen chybejici oznameni, bez opakovani ostatnich ucinku auditu
    query = (
        select(AuditEvent)
        .where(
            audit.c.entity_type.in_(entity_types),
            audit.c.created_at >= utcnow() - timedelta(days=RETENTION_DAYS),
            ~exists(
                select(1).where(
                    delivered.c.deduplication_key == "audit:" + cast(audit.c.id, String)
                )
            ),
        )
        .order_by(audit.c.created_at, audit.c.id)
        .execution_options(yield_per=500)
    )
    yield from repo.db.scalars(query)


def recover(repo: DomainRepository) -> None:
    repo.lock_records("notification-recovery")
    cutoff = utcnow() - timedelta(days=RETENTION_DAYS)
    for event in repo.rows("notification_events"):
        if instant(event["created_at"]) >= cutoff:
            deliver(repo, event)
