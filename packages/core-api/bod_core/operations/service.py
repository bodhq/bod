import hashlib
import json
from collections.abc import Callable
from typing import Any
from uuid import UUID

from sqlalchemy.exc import IntegrityError

from bod_core.access.repository import AccessError
from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository

from .models import CommandRecord
from .schemas import IdempotentCommand as IdempotentCommand
from .schemas import RevisionCommand as RevisionCommand


def digest(value: Any) -> str:
    from datetime import UTC, date, datetime, time

    def canonical(item: Any) -> Any:
        if isinstance(item, dict):
            return {str(k): canonical(v) for k, v in item.items()}
        if isinstance(item, (list, tuple)):
            return [canonical(v) for v in item]
        if isinstance(item, set):
            return sorted((canonical(v) for v in item), key=str)
        if isinstance(item, datetime):
            return (
                item.replace(tzinfo=UTC).isoformat()
                if item.tzinfo is None
                else item.astimezone(UTC).isoformat()
            )
        if isinstance(item, (date, time, UUID)):
            return str(item)
        return item

    return hashlib.sha256(
        json.dumps(
            canonical(value), sort_keys=True, separators=(",", ":"), default=str
        ).encode()
    ).hexdigest()


def reject(reason: str, message: str, **context: Any) -> None:
    error = AccessError("conflict", message)
    error.reason = reason
    error.context = context
    raise error


def preview_validation(
    repo: DomainRepository, action: Callable[[], Any]
) -> AccessError | None:
    # volajici musi vynechat soubory a dorucovani, savepoint vraci jen databazi
    savepoint = repo.db.begin_nested()
    try:
        action()
        repo.flush()
        return None
    except AccessError as error:
        return error
    except IntegrityError:
        return AccessError(
            "conflict",
            "Změna porušuje vazbu, unikátnost nebo databázové pravidlo.",
            reason="preview_constraint_conflict",
        )
    finally:
        savepoint.rollback()


def execute(
    repo: DomainRepository,
    actor: AccessContext,
    payload: IdempotentCommand,
    operation: str,
    target: Any,
    action: Callable[[], dict[str, Any]],
) -> dict[str, Any]:
    repo.lock_records("command:" + str(actor.user.id) + ":" + str(payload.command_id))
    fingerprint = digest({"payload": payload.model_dump(), "target": target})
    existing = repo.rows(
        "core_commands", actor_id=actor.user.id, command_id=payload.command_id
    )
    if existing:
        row = existing[0]
        legacy_matches = any(
            fields
            and not fields.intersection(payload.model_fields_set)
            and row["request_hash"]
            == digest(
                {"payload": payload.model_dump(exclude=set(fields)), "target": target}
            )
            for fields in (
                payload.legacy_default_fields,
                *payload.legacy_default_field_sets,
            )
        )
        if row["operation"] != operation or (
            row["request_hash"] != fingerprint and not legacy_matches
        ):
            reject(
                "idempotency_key_reused",
                "Identifikátor příkazu již patří jinému požadavku.",
                command_id=str(payload.command_id),
            )
        return dict(row["response"])
    from fastapi.encoders import jsonable_encoder

    result = dict(jsonable_encoder(action()))
    repo.add(
        CommandRecord(
            actor_id=actor.user.id,
            command_id=payload.command_id,
            operation=operation,
            request_hash=fingerprint,
            response=result,
        )
    )
    repo.flush()
    return result
