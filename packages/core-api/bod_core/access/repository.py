import unicodedata
from typing import TYPE_CHECKING, Any
from uuid import UUID

from sqlalchemy import delete, func, text, update
from sqlalchemy.engine import Result
from sqlalchemy.exc import IntegrityError
from sqlalchemy.sql import ColumnElement, Executable
from sqlmodel import Session, SQLModel, col, select

from bod_core.audit.models import AuditEvent
from bod_core.audit.privacy import project
from bod_core.auth.models import AuthSession, IdentityDelivery, IdentityToken
from bod_core.exceptions import AppException, ErrorCode
from bod_core.users.models import User, utcnow

from .models import Permission, Role, RolePermission, UserRole
from .schemas import AuditEventRead

if TYPE_CHECKING:
    from .service import AccessContext


class AccessError(AppException):
    def __init__(
        self,
        code: str,
        message: str,
        *,
        reason: str | None = None,
        context: dict[str, Any] | None = None,
    ) -> None:
        statuses = {
            "invalid_request": (422, ErrorCode.VALIDATION_ERROR),
            "invalid_credentials": (401, ErrorCode.AUTH_INVALID_CREDENTIALS),
            "unauthenticated": (401, ErrorCode.AUTH_UNAUTHENTICATED),
            "forbidden": (403, ErrorCode.AUTH_FORBIDDEN),
            "password_change_required": (403, ErrorCode.AUTH_PASSWORD_CHANGE_REQUIRED),
            "not_found": (404, ErrorCode.RESOURCE_NOT_FOUND),
            "conflict": (409, ErrorCode.RESOURCE_CONFLICT),
        }
        status, error_code = statuses[code]
        super().__init__(status, error_code, message, reason=reason, context=context)


class AccessRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def lock_management(self) -> None:
        # Serializuje změny administrátorů, aby nešlo souběžně odebrat oba poslední.
        self.execute(text("SELECT pg_advisory_xact_lock(7463812041)"))

    def lock_authorization(self) -> None:
        """Domain writes share authorization; role changes remain exclusive."""
        if self.db.get_bind().dialect.name != "postgresql":
            self.lock_management()
            return
        self.execute(text("SELECT pg_advisory_xact_lock_shared(7463812041)"))

    def user(self, user_id: UUID, *, lock: bool = False) -> User:
        query = select(User).where(col(User.id) == user_id)
        if lock:
            query = query.with_for_update()
        user = self.db.exec(query.execution_options(populate_existing=True)).first()
        if user is None:
            raise AccessError("not_found", "Účet nebyl nalezen.")
        return user

    def role_codes(self, user_id: UUID) -> list[str]:
        return list(
            self.db.exec(
                select(col(UserRole.role_code))
                .where(col(UserRole.user_id) == user_id)
                .order_by(col(UserRole.role_code))
            ).all()
        )

    def role_context(self, code: str | None) -> str | None:
        from bod_core.modules import role_scopes

        if code is None:
            return None
        return next(
            (
                value
                for adapter in role_scopes()
                if (value := adapter.get_scope(self.db, code)) is not None
            ),
            None,
        )

    def set_role_context(self, code: str, context: str | None) -> None:
        from bod_core.modules import role_scopes

        for adapter in role_scopes():
            adapter.set_scope(self.db, code, context)
        self.flush()

    def permission_codes(self, role_code: str | None) -> set[str]:
        if role_code is None:
            return set()
        return set(
            self.db.exec(
                select(col(RolePermission.permission_code)).where(
                    col(RolePermission.role_code) == role_code
                )
            ).all()
        )

    def users(self, offset: int, limit: int) -> list[User]:
        return list(
            self.db.exec(
                select(User).order_by(col(User.username)).offset(offset).limit(limit)
            ).all()
        )

    def roles_for_users(self, ids: list[UUID]) -> dict[UUID, list[str]]:
        result: dict[UUID, list[str]] = {user_id: [] for user_id in ids}
        if ids:
            for item in self.db.exec(
                select(UserRole)
                .where(col(UserRole.user_id).in_(ids))
                .order_by(col(UserRole.role_code))
            ).all():
                result[item.user_id].append(item.role_code)
        return result

    def user_directory(
        self,
        offset: int,
        limit: int,
        search: str,
        active: bool | None,
        role: str | None,
    ) -> tuple[list[User], int]:
        query = select(User)
        if active is not None:
            query = query.where(col(User.is_active) == active)
        if role is not None:
            assigned = select(UserRole).where(col(UserRole.user_id) == User.id)
            if role == "none":
                query = query.where(~assigned.exists())
            else:
                query = query.where(
                    assigned.where(col(UserRole.role_code) == role).exists()
                )
        query = query.order_by(col(User.username), col(User.id))

        def normalized(value: str) -> str:
            return "".join(
                c
                for c in unicodedata.normalize("NFKD", value.casefold())
                if not unicodedata.combining(c)
            )

        tokens = normalized(search).split()
        if not tokens:
            total = self.db.exec(
                select(func.count()).select_from(query.subquery())
            ).one()
            return list(self.db.exec(query.offset(offset).limit(limit)).all()), total
        # Normalize on the server without requiring a PostgreSQL unaccent extension.
        # Search and count both precede pagination, including multi-field names.
        users = []
        for user in self.db.exec(query):
            text = normalized(
                " ".join(
                    value or ""
                    for value in (
                        user.username,
                        user.display_name,
                        user.first_name,
                        user.last_name,
                        user.email,
                    )
                )
            )
            if all(token in text for token in tokens):
                users.append(user)
        return users[offset : offset + limit], len(users)

    def session(self, token_hash: str) -> AuthSession | None:
        return self.db.exec(
            select(AuthSession).where(col(AuthSession.token_hash) == token_hash)
        ).first()

    def remove_identity_tokens(self, user_id: UUID) -> None:
        owned = col(IdentityToken.user_id) == user_id
        tokens = select(IdentityToken.id).where(owned)
        self.execute(
            delete(IdentityDelivery).where(col(IdentityDelivery.token_id).in_(tokens))
        )
        self.execute(delete(IdentityToken).where(owned))
        self.execute(
            update(IdentityToken)
            .where(col(IdentityToken.issued_by) == user_id)
            .values(issued_by=None)
        )

    def revoke_sessions(self, user_id: UUID) -> None:
        self.execute(delete(AuthSession).where(col(AuthSession.user_id) == user_id))

    def revoke_activation(self, user_id: UUID) -> None:
        self._revoke_activations(col(IdentityToken.user_id) == user_id)

    def revoke_role_activations(self, code: str) -> None:
        accounts = select(col(UserRole.user_id)).where(col(UserRole.role_code) == code)
        self._revoke_activations(col(IdentityToken.user_id).in_(accounts))

    def _revoke_activations(self, affected: ColumnElement[bool]) -> None:
        now = utcnow()
        self.execute(
            update(IdentityToken)
            .where(
                affected,
                col(IdentityToken.purpose) == "account_activation",
                col(IdentityToken.expires_at) > now,
                col(IdentityToken.revoked_at).is_(None),
                col(IdentityToken.consumed_at).is_(None),
            )
            .values(revoked_at=now, consumed_at=now)
        )

    def replace_user_roles(self, user_id: UUID, codes: set[str]) -> None:
        # Composite FK vyžaduje zrušit aktivní výběr před smazáním user_roles.
        self.execute(
            update(AuthSession)
            .where(
                col(AuthSession.user_id) == user_id,
                col(AuthSession.active_role_code).not_in(codes),
            )
            .values(active_role_code=None)
        )
        self.execute(
            delete(UserRole).where(
                col(UserRole.user_id) == user_id, col(UserRole.role_code).not_in(codes)
            )
        )
        existing = set(self.role_codes(user_id))
        for code in sorted(codes - existing):
            self.db.add(UserRole(user_id=user_id, role_code=code))
        self.flush()

    def active_admins_except(self, user_id: UUID) -> int:
        query = (
            select(func.count())
            .select_from(User)
            .join(UserRole)
            .where(
                col(UserRole.role_code) == "admin",
                col(User.is_active),
                col(User.id) != user_id,
            )
        )
        return self.db.exec(query).one()

    def has_any_admin(self) -> bool:
        return (
            self.db.exec(
                select(UserRole).where(col(UserRole.role_code) == "admin")
            ).first()
            is not None
        )

    def flush(self) -> None:
        try:
            self.db.flush()
        except IntegrityError as error:
            self.db.rollback()
            raise AccessError(
                "conflict", "Záznam již existuje nebo je navázán na jiná data."
            ) from error

    def commit(self) -> None:
        try:
            self.db.commit()
        except IntegrityError as error:
            self.db.rollback()
            raise AccessError(
                "conflict", "Operace by porušila databázové vazby."
            ) from error

    def role(self, code: str) -> Role:
        role = self.db.get(Role, code, populate_existing=True)
        if role is None:
            raise AccessError("not_found", "Role nebyla nalezena.")
        return role

    def replace_permissions(self, code: str, permissions: set[str]) -> None:
        self.execute(
            delete(RolePermission).where(col(RolePermission.role_code) == code)
        )
        for permission in sorted(permissions):
            self.db.add(RolePermission(role_code=code, permission_code=permission))
        self.flush()

    def audit(
        self,
        actor: "AccessContext | None",
        event: str,
        entity_type: str,
        entity_id: str,
        *,
        before: dict[str, Any] | None = None,
        after: dict[str, Any] | None = None,
        operation: str = "updated",
    ) -> None:
        from fastapi.encoders import jsonable_encoder

        before = jsonable_encoder(before)
        after = jsonable_encoder(after)
        record = AuditEvent(
            actor_user_id=actor.user.id if actor else None,
            actor_role_code=actor.active_role_code if actor else None,
            operation=operation,
            event_code=event,
            entity_type=entity_type,
            entity_id=entity_id,
            before_data=project(event, before),
            after_data=project(event, after),
        )
        self.db.add(record)
        from bod_core.modules import run_hooks

        run_hooks("audit.recorded", self.db, record)

    def add(self, entity: SQLModel) -> None:
        self.db.add(entity)

    def remove(self, entity: SQLModel) -> None:
        self.db.delete(entity)

    def find_role(self, code: str) -> Role | None:
        return self.db.get(Role, code)

    def find_permission(self, code: str) -> Permission | None:
        return self.db.get(Permission, code)

    def session_id(self, session_id: UUID) -> AuthSession | None:
        return self.db.exec(
            select(AuthSession)
            .where(col(AuthSession.id) == session_id)
            .execution_options(populate_existing=True)
        ).first()

    def role_is_assigned(self, code: str) -> bool:
        return (
            self.db.exec(
                select(UserRole).where(col(UserRole.role_code) == code)
            ).first()
            is not None
        )

    def delete_role(self, role: Role) -> None:
        self.execute(
            delete(RolePermission).where(col(RolePermission.role_code) == role.code)
        )
        self.db.delete(role)

    def roles(self) -> list[Role]:
        return list(self.db.exec(select(Role).order_by(col(Role.code))).all())

    def permissions(self) -> list[Permission]:
        return list(
            self.db.exec(select(Permission).order_by(col(Permission.code))).all()
        )

    def audit_events(self, offset: int, limit: int) -> list[AuditEventRead]:
        # obecne opravneni k auditu nezahrnuje obsah zdrojove agendy
        events = SQLModel.metadata.tables["audit_events"]
        query = (
            events.select()
            .with_only_columns(
                events.c.id,
                events.c.actor_user_id,
                events.c.actor_role_code,
                events.c.operation,
                events.c.event_code,
                events.c.entity_type,
                events.c.entity_id,
                events.c.created_at,
            )
            .order_by(events.c.created_at.desc(), events.c.id.desc())
            .offset(offset)
            .limit(limit)
        )
        return [
            AuditEventRead.model_validate(
                dict(row) | {"before_data": None, "after_data": None}
            )
            for row in self.db.execute(query).mappings()
        ]

    def avatar_references(self) -> list[tuple[UUID, str]]:
        return [
            (user_id, url)
            for user_id, url in self.db.exec(
                select(col(User.id), col(User.avatar_url))
            ).all()
            if url is not None
        ]

    def execute(self, statement: Executable) -> Result[Any]:
        try:
            return self.db.execute(statement)
        except IntegrityError as error:
            self.db.rollback()
            raise AccessError(
                "conflict",
                "Operace by porušila databázové vazby; účet s historií deaktivuj.",
            ) from error
