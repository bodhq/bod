from typing import Any

from sqlmodel import SQLModel

from bod_core.access.service import AccessContext
from bod_core.operations.schemas import RevisionCommand
from bod_core.operations.service import digest, reject

from .resource import Resource
from .schemas import DomainInput, DomainRead
from .service import DomainService, audit_snapshot


def service(
    session: Any, name: str, model: type[SQLModel], permission: str
) -> DomainService:
    return DomainService(
        session,
        Resource(
            name,
            model,
            DomainInput,
            DomainInput,
            DomainRead,
            permission,
            lock_namespace=name,
        ),
    )


def record_revision(row: dict[str, Any]) -> str:
    from contextlib import suppress
    from datetime import datetime

    normalized = dict(row)
    for key in (
        "created_at",
        "updated_at",
        "starts_at",
        "ends_at",
        "published_at",
        "due_at",
        "submitted_at",
        "feedback_at",
        "reviewed_at",
        "expires_at",
        "enabled_at",
        "decided_at",
        "cancelled_at",
    ):
        value = normalized.get(key)
        if isinstance(value, str):
            with suppress(ValueError):
                normalized[key] = datetime.fromisoformat(value)
    return digest(normalized)


def check_revision(payload: RevisionCommand, row: dict[str, Any]) -> None:
    revision = record_revision(row)
    if payload.expected_revision != revision:
        reject(
            "stale_revision",
            "Záznam se mezitím změnil.",
            expected_revision=payload.expected_revision,
            current_revision=revision,
            record_id=str(row.get("id")),
        )


def audit(
    current: DomainService,
    actor: AccessContext,
    event: str,
    entity: SQLModel,
    old: dict[str, Any] | None = None,
) -> None:
    current.access.repo.audit(
        actor,
        event,
        str(entity.__tablename__),
        ":".join(
            str(getattr(entity, column.name))
            for column in current.repo.table(
                str(entity.__tablename__)
            ).primary_key.columns
        ),
        before=audit_snapshot(entity, old),
        after=audit_snapshot(entity, entity.model_dump(mode="json")),
        operation="updated" if old else "created",
    )
