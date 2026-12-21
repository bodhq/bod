"""Transaction boundary for audited domain mutations.

The existing management lock also serializes role revocation with domain writes.
This favors correctness while this single-school backend is being implemented.
"""

from collections.abc import Callable
from datetime import UTC, date, datetime
from typing import Any, TypeVar
from zoneinfo import ZoneInfo

from pydantic import BaseModel, ValidationError
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, SQLModel

from bod_core.access.repository import AccessError, AccessRepository
from bod_core.access.service import AccessContext, AccessService
from bod_core.users.models import utcnow

from .repository import DomainRepository
from .resource import Resource

T = TypeVar("T")


def require(
    condition: bool,
    message: str,
    *,
    reason: str | None = None,
    context: dict[str, Any] | None = None,
) -> None:
    if not condition:
        raise AccessError("invalid_request", message, reason=reason, context=context)


def conflict(condition: bool, message: str) -> None:
    if condition:
        raise AccessError("conflict", message)


def authorize(condition: bool, message: str) -> None:
    if not condition:
        raise AccessError("forbidden", message)


def overlaps(start: Any, end: Any, other_start: Any, other_end: Any) -> bool:
    return (end is None or other_start < end) and (
        other_end is None or start < other_end
    )


def instant(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value


def local_instant(naive: datetime, zone: ZoneInfo) -> datetime | None:
    # pri zmene casu odmitneme neexistujici i dvojznacny mistni cas
    candidates = []
    for fold in (0, 1):
        candidate = naive.replace(tzinfo=zone, fold=fold)
        back = candidate.astimezone(UTC).astimezone(zone)
        if back.replace(tzinfo=None) == naive and back.fold == fold:
            candidates.append(candidate)
    return candidates[0] if len(candidates) == 1 else None


def audit_snapshot(
    entity: SQLModel, values: dict[str, Any] | None
) -> dict[str, Any] | None:
    # agenda urcuje, ktere hodnoty muze obecny audit kopirovat
    fields: frozenset[str] | None = getattr(type(entity), "audit_fields", None)
    if fields is None or values is None:
        return values
    return {key: value for key, value in values.items() if key in fields}


class DomainService:
    def __init__(self, session: Session, resource: Resource) -> None:
        self.repo = DomainRepository(session, resource.lock_namespace)
        self.resource = resource
        self.access = AccessService(AccessRepository(session))

    def transaction(
        self,
        actor: AccessContext,
        permission: str,
        action: Callable[[AccessContext], T],
    ) -> T:
        try:
            fresh = self.access.refresh_actor(actor, domain=True)
            self.access.require(fresh, permission)
            self.repo.lock_school(shared=self.resource.shared_lock)
            previous_actor = self.repo.db.info.get("domain_actor")
            self.repo.db.info["domain_actor"] = fresh
            try:
                result = action(fresh)
                self.repo.commit()
                return result
            finally:
                if previous_actor is None:
                    self.repo.db.info.pop("domain_actor", None)
                else:
                    self.repo.db.info["domain_actor"] = previous_actor
        except IntegrityError as error:
            self.repo.rollback()
            raise AccessError(
                "conflict", "Změna porušuje vazbu, unikátnost nebo databázové pravidlo."
            ) from error
        except ValidationError as error:
            self.repo.rollback()
            raise AccessError(
                "invalid_request", "Neplatná kombinace hodnot."
            ) from error
        except Exception:
            self.repo.rollback()
            raise

    def list(self, actor: AccessContext, offset: int, limit: int) -> list[SQLModel]:
        self.access.require(actor, self.resource.permission)
        return self.repo.page(self.resource.model, offset, limit)

    def lock_mutation(self, data: dict[str, Any]) -> None:
        """Modules may protect their independent records under the school read lock."""

    def get(self, actor: AccessContext, key: dict[str, Any]) -> SQLModel:
        self.access.require(actor, self.resource.permission)
        return self.repo.entity(self.resource.model, key)

    def create(self, actor: AccessContext, payload: BaseModel) -> SQLModel:
        def action(fresh: AccessContext) -> SQLModel:
            return self.apply_create(fresh, payload)

        return self.transaction(actor, self.resource.permission, action)

    def apply_create(self, fresh: AccessContext, payload: BaseModel) -> SQLModel:
        data = payload.model_dump()
        self.lock_mutation(data)
        fields = self.resource.model.model_fields
        for field in ("created_by", "updated_by", "recorded_by"):
            if field in fields:
                data[field] = fresh.user.id
        self.validate(data, None, fresh)
        entity = self.resource.model.model_validate(data)
        self.repo.add(entity)
        self.repo.flush()
        self.after_write(entity.model_dump(), None, fresh)
        self.audit(fresh, entity, "created", None)
        return entity

    def patch(
        self,
        actor: AccessContext,
        key: dict[str, Any],
        payload: BaseModel,
    ) -> SQLModel:
        require(
            bool(
                payload.model_fields_set
                & self.resource.create_schema.model_fields.keys()
            ),
            "Pošli alespoň jedno měnitelné pole.",
        )

        def action(fresh: AccessContext) -> SQLModel:
            return self.apply_patch(fresh, key, payload)

        return self.transaction(actor, self.resource.permission, action)

    def apply_patch(
        self, fresh: AccessContext, key: dict[str, Any], payload: BaseModel
    ) -> SQLModel:
        entity = self.repo.entity(self.resource.model, key)
        self.lock_mutation(entity.model_dump())
        entity = self.repo.entity(self.resource.model, key)
        old = entity.model_dump()
        data = old | payload.model_dump(exclude_unset=True)
        writable = self.resource.create_schema.model_fields
        self.resource.create_schema.model_validate(
            {key: value for key, value in data.items() if key in writable}
        )
        if (
            payload.model_dump(exclude_unset=True).get("expected_updated_at")
            is not None
            and old.get("updated_at") is not None
            and instant(data["expected_updated_at"]) != instant(old["updated_at"])
        ):
            from bod_core.operations.service import reject

            reject(
                "stale_record",
                "Záznam se mezitím změnil.",
                expected_updated_at=data["expected_updated_at"].isoformat(),
                current_updated_at=old["updated_at"].isoformat(),
                record_key={k: str(v) for k, v in key.items()},
            )
        self.validate(data, old, fresh)
        # validace muze upravit zavisle hodnoty
        for field in self.resource.create_schema.model_fields:
            if field in data:
                setattr(entity, field, data[field])
        self.touch(entity, fresh)
        self.repo.flush()
        self.after_write(entity.model_dump(), old, fresh)
        self.audit(fresh, entity, "updated", old)
        return entity

    def delete(self, actor: AccessContext, key: dict[str, Any]) -> None:
        def action(fresh: AccessContext) -> None:
            return self.apply_delete(
                fresh,
                key,
            )

        self.transaction(actor, self.resource.permission, action)

    def apply_delete(self, fresh: AccessContext, key: dict[str, Any]) -> None:
        entity = self.repo.entity(self.resource.model, key)
        self.lock_mutation(entity.model_dump())
        entity = self.repo.entity(self.resource.model, key)
        old = entity.model_dump()
        self.validate_delete(old, fresh)
        self.audit(fresh, entity, "deleted", old)
        self.repo.remove(entity)
        self.repo.flush()
        self.after_write(None, old, fresh)

    def touch(self, entity: SQLModel, actor: AccessContext) -> None:
        if "updated_at" in type(entity).model_fields:
            entity.updated_at = utcnow()
        if "updated_by" in type(entity).model_fields:
            entity.updated_by = actor.user.id

    def audit(
        self,
        actor: AccessContext,
        entity: SQLModel,
        operation: str,
        old: dict[str, Any] | None,
    ) -> None:
        read = self.resource.read_schema
        after = read.model_validate(entity).model_dump(mode="json")
        before = read.model_validate(old).model_dump(mode="json") if old else None
        table = self.repo.table(self.resource.name)
        identity = ":".join(str(getattr(entity, c.name)) for c in table.primary_key)
        self.access.repo.audit(
            actor,
            self.resource.name + "." + operation,
            self.resource.name,
            identity,
            before=audit_snapshot(entity, before),
            after=None if operation == "deleted" else audit_snapshot(entity, after),
            operation=operation,
        )

    def validate(
        self,
        data: dict[str, Any],
        old: dict[str, Any] | None,
        actor: AccessContext,
    ) -> None:
        for start, end in (
            ("starts_on", "ends_on"),
            ("valid_from", "valid_to"),
            ("starts_at", "ends_at"),
            ("start_time", "end_time"),
        ):
            if data.get(start) is not None and data.get(end) is not None:
                require(data[start] < data[end], "Začátek musí být před koncem.")
        for field in (
            "capacity",
            "position",
            "duration_weeks",
            "relative_cost",
        ):
            if data.get(field) is not None:
                require(
                    data[field] is not None and data[field] > 0,
                    f"{field} musí být kladné.",
                )
        if "day_of_week" in data:
            require(
                data["day_of_week"] is not None and 1 <= data["day_of_week"] <= 7,
                "Neplatný den týdne.",
            )
        for field in ("cycle_anchor_monday", "week_starts_on"):
            if field in data:
                require(
                    isinstance(data[field], date) and data[field].weekday() == 0,
                    "Kotva i začátek týdne musí být pondělí.",
                )

    def validate_delete(self, old: dict[str, Any], actor: AccessContext) -> None:
        pass

    def after_write(
        self,
        data: dict[str, Any] | None,
        old: dict[str, Any] | None,
        actor: AccessContext,
    ) -> None:
        pass

    def user_role(self, user_id: Any, role: str) -> None:
        from bod_core.modules import hook_results

        person = self.repo.person(user_id)
        require(
            person["is_active"] and person["redirected_to_id"] is None,
            "Evidenční osoba není aktivní.",
            reason="person_inactive",
        )
        results = hook_results("people.has_role", self.repo, user_id, role)
        require(
            results == [True],
            f"Osoba musí být evidována jako {role}.",
            reason="person_role_missing",
            context={"person_id": str(user_id), "role": role},
        )
