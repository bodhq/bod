import secrets
from dataclasses import dataclass
from datetime import timedelta
from uuid import UUID

from bod_core.audit.privacy import ACCOUNT_FIELDS
from bod_core.auth.models import AuthSession
from bod_core.config import settings
from bod_core.modules import permission_available
from bod_core.security import create_session_token, generate_password, verify_password
from bod_core.security import get_password_hash as hash_password
from bod_core.security import hash_session_token as token_hash
from bod_core.users.avatar_storage import LocalAvatarStorage
from bod_core.users.models import User, utcnow

from .catalog import (
    ADMIN_PERMISSIONS,
    DEFAULT_ROLE_CONTEXTS,
    DEFAULT_ROLES,
    PERMISSIONS,
)
from .models import Permission, Role, RolePermission
from .repository import AccessError, AccessRepository
from .schemas import (
    AccountInvitation,
    AuditEventRead,
    IssuedAccount,
    MeRead,
    ProfilePatch,
    ProfileSources,
    RoleCreate,
    RoleWrite,
    UserCreate,
    UserDirectoryRead,
    UserPatch,
    UserRead,
)


@dataclass(frozen=True)
class AccessContext:
    user: User
    session: AuthSession
    roles: list[str]
    permissions: set[str]
    # Snapshot pro audit: při odebrání vlastní role se session může změnit.
    active_role_code: str | None
    context_type: str | None = None
    mfa_setup_required: bool = False

    @property
    def person_id(self) -> UUID:
        return self.user.person_id or self.user.id


class AccessService:
    def __init__(self, repository: AccessRepository) -> None:
        self.repo = repository
        self.avatar_storage = LocalAvatarStorage(settings.media_root)

    def present_users(self, users: list[User]) -> list[UserRead]:
        role_map = self.repo.roles_for_users([user.id for user in users])
        return [
            UserRead.model_validate(user).model_copy(
                update={"roles": role_map[user.id]}
            )
            for user in users
        ]

    def present_user(self, user: User) -> UserRead:
        return self.present_users([user])[0]

    def context(self, user: User, session: AuthSession) -> AccessContext:
        roles = self.repo.role_codes(user.id)
        if session.login_method != "password":
            from bod_core.auth.policy import effective

            policy = effective(self.repo, roles)
            method = session.login_method
            if not policy.allows("passkey" if method == "passkey_uv" else method) or (
                method == "passkey_uv" and not policy.passkey_alone
            ):
                raise AccessError("unauthenticated", "Změnila se pravidla přihlášení.")
        active = session.active_role_code if session.active_role_code in roles else None
        permissions = {
            code
            for code in self.repo.permission_codes(active)
            if permission_available(code)
        }
        mfa_setup_required = False
        if settings.require_privileged_mfa and permissions & (
            ADMIN_PERMISSIONS | {"accounts.issue", "accounts.roles.assign"}
        ):
            from bod_core.auth.models import MfaCredential

            credential = self.repo.db.get(
                MfaCredential, user.id, populate_existing=True
            )
            mfa_setup_required = credential is None or not credential.enabled
            if mfa_setup_required:
                permissions &= {"profile.self.read", "profile.self.update"}
        return AccessContext(
            user,
            session,
            roles,
            permissions,
            active,
            self.repo.role_context(active),
            mfa_setup_required,
        )

    def me(self, context: AccessContext) -> MeRead:
        data = self.present_user(context.user).model_dump()
        from bod_core.people.models import Person

        person = self.repo.db.get(Person, context.person_id)
        allowed = (
            context.permissions if not context.user.must_change_password else set()
        )
        return MeRead(
            **data,
            profile_sources=ProfileSources(
                school_first_name=person.first_name if person else None,
                school_last_name=person.last_name if person else None,
                login_email_verified=bool(
                    context.user.email and context.user.email_verified_at
                ),
                editable_fields=sorted(ProfilePatch.model_fields)
                if "profile.self.update" in allowed
                else [],
                can_edit_school_name=False,
            ),
            active_role=context.active_role_code,
            active_context=context.context_type,
            mfa_setup_required=context.mfa_setup_required,
            permissions=[]
            if context.user.must_change_password
            else sorted(context.permissions),
        )

    def require(self, context: AccessContext, permission: str) -> None:
        if context.user.must_change_password:
            raise AccessError("password_change_required", "Nejdřív změň dočasné heslo.")
        if context.mfa_setup_required and permission not in {
            "profile.self.read",
            "profile.self.update",
        }:
            error = AccessError(
                "forbidden", "Pro správu systému nejdřív aktivuj druhý faktor."
            )
            error.reason = "mfa_setup_required"
            raise error
        if permission not in context.permissions:
            raise AccessError(
                "forbidden", "Pro tuto operaci nemáš oprávnění v aktivní roli."
            )

    def manage(self, actor: AccessContext, permission: str) -> AccessContext:
        fresh = self.refresh_actor(actor)
        self.require(fresh, permission)
        return fresh

    def refresh_actor(
        self,
        actor: AccessContext,
        *,
        domain: bool = False,
    ) -> AccessContext:
        if domain:
            self.repo.lock_authorization()
        else:
            self.repo.lock_management()
        session = self.repo.session_id(actor.session.id)
        if session is None or session.expires_at <= utcnow():
            raise AccessError("unauthenticated", "Přihlášení již není platné.")
        user = self.repo.user(session.user_id)
        if not user.is_active:
            raise AccessError("unauthenticated", "Účet není aktivní.")
        fresh = self.context(user, session)
        return fresh

    def new_session(
        self,
        user: User,
        ip: str | None,
        agent: str | None,
        active: str | None = None,
        *,
        method: str = "password",
    ) -> tuple[str, AccessContext]:
        roles = self.repo.role_codes(user.id)
        if active not in roles:
            active = roles[0] if len(roles) == 1 else None
        raw_token = create_session_token()
        session = AuthSession(
            user_id=user.id,
            token_hash=token_hash(raw_token),
            active_role_code=active,
            login_method=method,
            ip_address=ip,
            user_agent=agent[:512] if agent else None,
            expires_at=utcnow() + timedelta(days=settings.session_idle_days),
        )
        self.repo.add(session)
        self.repo.flush()
        return raw_token, self.context(user, session)

    def change_password(
        self, context: AccessContext, current: str, new: str
    ) -> tuple[str, AccessContext]:
        context = self.refresh_actor(context)
        user = self.repo.user(context.user.id, lock=True)
        if not verify_password(current, user.hashed_password):
            raise AccessError("invalid_credentials", "Současné heslo není správné.")
        if verify_password(new, user.hashed_password):
            raise AccessError("invalid_request", "Nové heslo musí být jiné.")
        ip, agent, active = (
            context.session.ip_address,
            context.session.user_agent,
            context.session.active_role_code,
        )
        user.hashed_password = hash_password(new)
        user.must_change_password = False
        user.updated_at = utcnow()
        self.repo.revoke_sessions(user.id)
        self.repo.audit(context, "password.changed", "users", str(user.id))
        token, new_context = self.new_session(
            user, ip, agent, active, method=context.session.login_method
        )
        self.repo.commit()
        return token, new_context

    def switch_role(self, context: AccessContext, code: str) -> AccessContext:
        context = self.refresh_actor(context)
        if context.user.must_change_password:
            raise AccessError("password_change_required", "Nejdřív změň dočasné heslo.")
        if code not in self.repo.role_codes(context.user.id):
            raise AccessError("forbidden", "Tato role ti není přidělena.")
        context.session.active_role_code = code
        self.repo.commit()
        return self.context(context.user, context.session)

    def update_profile(self, actor: AccessContext, payload: ProfilePatch) -> UserRead:
        actor = self.manage(actor, "profile.self.update")
        user = self.repo.user(actor.user.id, lock=True)
        for field, value in payload.model_dump(exclude_unset=True).items():
            setattr(user, field, value)
        user.updated_at = utcnow()
        self.repo.audit(
            actor,
            "profile.updated",
            "users",
            str(user.id),
        )
        self.repo.commit()
        return self.present_user(user)

    def validate_roles(self, codes: set[str]) -> None:
        if "admin" in codes and len(codes) != 1:
            raise AccessError("invalid_request", "Admin musí mít samostatný účet.")
        for code in codes:
            self.repo.role(code)

    def validate_permissions(self, code: str, permissions: set[str]) -> None:
        for permission in permissions:
            if self.repo.find_permission(permission) is None:
                raise AccessError("invalid_request", "Neznámé oprávnění.")
        if code == "admin" and not permissions >= ADMIN_PERMISSIONS:
            raise AccessError(
                "conflict", "Administrátorovi nelze odebrat základní správu systému."
            )
        if code != "admin" and ADMIN_PERMISSIONS & permissions:
            raise AccessError(
                "invalid_request", "Správa systému patří na oddělenou roli admin."
            )

    def _invite(self, actor: AccessContext, user: User) -> AccountInvitation:
        from bod_core.auth.identity import issue
        from bod_core.domain.repository import DomainRepository
        from bod_core.domain.service import instant

        repo = DomainRepository(self.repo.db)
        code = issue(
            repo,
            user,
            "account_activation",
            delivery_method="handoff",
            issued_by=actor.user.id,
        )
        invitation_id = UUID(code.split(".", 1)[0])
        token = repo.one("identity_tokens", id=invitation_id)
        self.repo.audit(
            actor,
            "identity.invitation_handoff_read",
            "identity_tokens",
            str(invitation_id),
        )
        return AccountInvitation(
            user=self.present_user(user),
            activation_code=code,
            expires_at=instant(token["expires_at"]),
        )

    def reissue_invitation(
        self, actor: AccessContext, user_id: UUID
    ) -> AccountInvitation:
        actor = self.manage(actor, "users.manage")
        user = self.repo.user(user_id, lock=True)
        if (
            user.is_active
            or not user.activation_pending
            or not user.must_change_password
        ):
            raise AccessError("conflict", "Účet nečeká na aktivaci.")
        invitation = self._invite(actor, user)
        self.repo.commit()
        return invitation

    def create_users(
        self, actor: AccessContext, payloads: list[UserCreate]
    ) -> list[AccountInvitation]:
        actor = self.manage(actor, "users.manage")
        if settings.require_account_invitations:
            raise AccessError(
                "conflict",
                "Vyber osobu a před vydáním pozvánky ověř náhled.",
                reason="account_invitation_required",
            )
        issued = []
        for payload in payloads:
            roles = set(payload.role_codes)
            self.validate_roles(roles)
            password = generate_password()
            fields = payload.model_dump(exclude={"username", "role_codes"})
            if "locale" not in payload.model_fields_set:
                from bod_core.domain.repository import DomainRepository
                from bod_core.operations.configuration import configuration

                fields["locale"] = configuration(DomainRepository(self.repo.db))[
                    "locale"
                ]
            username = payload.username or f"u_{secrets.token_hex(6)}"
            user = User(
                username=username,
                hashed_password=hash_password(password),
                is_active=False,
                activation_pending=True,
                **fields,
            )
            self.repo.add(user)
            self.repo.flush()
            self.repo.replace_user_roles(user.id, roles)
            invitation = self._invite(actor, user)
            self.repo.audit(
                actor,
                "user.created",
                "users",
                str(user.id),
                after=invitation.user.model_dump(
                    mode="json", include=set(ACCOUNT_FIELDS)
                ),
                operation="created",
            )
            issued.append(invitation)
        self.repo.commit()
        return issued

    def protect_last_admin(
        self, user: User, next_roles: set[str], next_active: bool
    ) -> None:
        if (
            user.is_active
            and "admin" in self.repo.role_codes(user.id)
            and (not next_active or "admin" not in next_roles)
            and self.repo.active_admins_except(user.id) == 0
        ):
            raise AccessError(
                "conflict", "Nelze odstranit posledního aktivního administrátora."
            )

    def update_user(
        self, actor: AccessContext, user_id: UUID, payload: UserPatch
    ) -> UserRead:
        actor = self.manage(actor, "users.manage")
        user = self.repo.user(user_id, lock=True)
        before = self.present_user(user).model_dump(
            mode="json", include=set(ACCOUNT_FIELDS)
        )
        fields = payload.model_dump(exclude_unset=True)
        if user.activation_pending and (
            fields.get("is_active") is True
            or (user.email is None and fields.get("email") is not None)
        ):
            raise AccessError(
                "conflict",
                "Nejdříve dokončete aktivaci účtu.",
                reason="account_activation_required",
            )
        previous_email = user.email
        previous_roles = set(self.repo.role_codes(user_id))
        roles = set(fields.pop("role_codes", previous_roles))
        self.validate_roles(roles)
        self.protect_last_admin(user, roles, fields.get("is_active", user.is_active))
        from bod_core.modules import run_hooks

        emergency = fields.pop("emergency_block", False)
        if emergency and fields.get("is_active") is not False:
            raise AccessError(
                "invalid_request", "Nouzové odebrání přístupu vyžaduje deaktivaci."
            )
        if user.is_active and not emergency:
            if fields.get("is_active") is False:
                run_hooks("access.before_deactivation", self.repo.db, user.id)
            elif "role_codes" in payload.model_fields_set:
                run_hooks("access.before_role_change", self.repo.db, user.id, roles)
        for field, value in fields.items():
            setattr(user, field, value)
        user.updated_at = utcnow()
        if user.activation_pending and (
            previous_roles != roles or previous_email != user.email
        ):
            self.repo.revoke_activation(user_id)
        self.repo.replace_user_roles(user_id, roles)
        if not user.is_active:
            self.repo.revoke_sessions(user_id)
        self.repo.audit(
            actor,
            "user.emergency_blocked" if emergency else "user.updated",
            "users",
            str(user_id),
            before=before,
            after=self.present_user(user).model_dump(
                mode="json", include=set(ACCOUNT_FIELDS)
            ),
        )
        self.repo.commit()
        return self.present_user(user)

    def reset_password(self, actor: AccessContext, user_id: UUID) -> IssuedAccount:
        actor = self.manage(actor, "users.manage")
        user = self.repo.user(user_id, lock=True)
        if user.activation_pending:
            raise AccessError(
                "conflict",
                "Nejdříve dokončete aktivaci účtu.",
                reason="account_activation_required",
            )
        password = generate_password()
        user.hashed_password = hash_password(password)
        user.must_change_password = True
        user.updated_at = utcnow()
        self.repo.revoke_sessions(user_id)
        self.repo.audit(actor, "password.reset", "users", str(user_id))
        self.repo.commit()
        return IssuedAccount(user=self.present_user(user), temporary_password=password)

    def delete_user(self, actor: AccessContext, user_id: UUID) -> None:
        actor = self.manage(actor, "users.manage")
        user = self.repo.user(user_id, lock=True)
        self.protect_last_admin(user, set(), False)
        if user.id == actor.user.id:
            raise AccessError("conflict", "Vlastní účet nemaž v aktuálním přihlášení.")
        before = self.present_user(user).model_dump(
            mode="json", include=set(ACCOUNT_FIELDS)
        )
        avatar_key = (
            self.avatar_storage.key_from_url(user.id, user.avatar_url)
            if user.avatar_url is not None
            else None
        )
        from bod_core.modules import run_hooks

        if user.is_active:
            run_hooks("access.before_deactivation", self.repo.db, user.id)
        self.repo.revoke_sessions(user_id)
        self.repo.replace_user_roles(user_id, set())
        self.repo.remove_identity_tokens(user_id)
        self.repo.remove(user)
        self.repo.audit(
            actor,
            "user.deleted",
            "users",
            str(user_id),
            before=before,
            operation="deleted",
        )
        self.repo.commit()
        self.avatar_storage.delete(avatar_key)

    def role_data(self, role: Role) -> dict[str, object]:
        from bod_core.operations.service import digest

        data = {
            "code": role.code,
            "name": role.name,
            "description": role.description,
            "permission_codes": sorted(
                code
                for code in self.repo.permission_codes(role.code)
                if permission_available(code)
            ),
            "school_role_code": self.repo.role_context(role.code),
        }

        return {**data, "revision": digest(data)}

    def write_role(
        self,
        actor: AccessContext,
        code: str,
        payload: RoleWrite | RoleCreate,
        *,
        create: bool = False,
    ) -> dict[str, object]:
        actor = self.manage(actor, "roles.manage")
        role = Role(code=code, name=payload.name) if create else self.repo.role(code)
        before = None if create else self.role_data(role)
        if before is not None:
            from bod_core.operations.service import reject

            if (
                not isinstance(payload, RoleWrite)
                or before["revision"] != payload.expected_revision
            ):
                reject(
                    "stale_revision",
                    "Role se mezitím změnila.",
                    record_id=code,
                    current_revision=before["revision"],
                    expected_revision=getattr(payload, "expected_revision", None),
                )
        permissions = set(payload.permission_codes)
        if not create:
            permissions |= {
                permission
                for permission in self.repo.permission_codes(code)
                if not permission_available(permission)
            }
        self.validate_permissions(code, permissions)
        if code in DEFAULT_ROLES and payload.school_role_code not in {
            None,
            DEFAULT_ROLE_CONTEXTS.get(code),
        }:
            raise AccessError("invalid_request", "Kontext výchozí role je neměnný.")
        role.name, role.description = payload.name, payload.description
        self.repo.add(role)
        self.repo.flush()
        if not create:
            from bod_core.modules import run_hooks

            run_hooks(
                "access.before_permission_change", self.repo.db, code, permissions
            )
        self.repo.replace_permissions(code, permissions)
        if code not in DEFAULT_ROLES:
            self.repo.set_role_context(code, payload.school_role_code)
        after = self.role_data(role)
        if before is not None and any(
            before[key] != after[key]
            for key in ("permission_codes", "school_role_code")
        ):
            self.repo.revoke_role_activations(code)
        self.repo.audit(
            actor,
            "role.created" if create else "role.updated",
            "roles",
            code,
            before=before,
            after=after,
            operation="created" if create else "updated",
        )
        self.repo.commit()
        return after

    def delete_role(self, actor: AccessContext, code: str) -> None:
        actor = self.manage(actor, "roles.manage")
        if code in DEFAULT_ROLES:
            raise AccessError("conflict", "Výchozí systémovou roli nelze smazat.")
        role = self.repo.role(code)
        if self.repo.role_is_assigned(code):
            raise AccessError("conflict", "Role je stále přiřazená uživatelům.")
        before = self.role_data(role)
        self.repo.delete_role(role)
        self.repo.audit(
            actor, "role.deleted", "roles", code, before=before, operation="deleted"
        )
        self.repo.commit()

    def seed_catalog(self) -> None:
        # Existujícím rolím se po restartu nevracejí ručně odebraná oprávnění.
        for code, description in PERMISSIONS.items():
            if self.repo.find_permission(code) is None:
                self.repo.add(Permission(code=code, description=description))
        self.repo.flush()
        for code, (name, defaults) in DEFAULT_ROLES.items():
            created = self.repo.find_role(code) is None
            if created:
                self.repo.add(Role(code=code, name=name))
                self.repo.flush()
            existing = self.repo.permission_codes(code)
            for permission in defaults - existing:
                if created or (code == "admin" and permission in ADMIN_PERMISSIONS):
                    self.repo.add(
                        RolePermission(role_code=code, permission_code=permission)
                    )
        self.repo.flush()

    def bootstrap(self, username: str = "root") -> IssuedAccount | None:
        self.repo.lock_management()
        self.seed_catalog()
        if self.repo.has_any_admin():
            self.repo.commit()
            return None
        normalized = UserCreate(username=username, role_codes=["admin"]).username
        assert normalized is not None
        password = generate_password()
        user = User(username=normalized, hashed_password=hash_password(password))
        self.repo.add(user)
        self.repo.flush()
        self.repo.replace_user_roles(user.id, {"admin"})
        public = self.present_user(user)
        self.repo.audit(
            None,
            "admin.bootstrapped",
            "users",
            str(user.id),
            after=public.model_dump(mode="json", include=set(ACCOUNT_FIELDS)),
            operation="created",
        )
        self.repo.commit()
        return IssuedAccount(user=public, temporary_password=password)

    def list_users(
        self, actor: AccessContext, offset: int, limit: int
    ) -> list[UserRead]:
        self.require(actor, "users.manage")
        return self.present_users(self.repo.users(offset, limit))

    def read_user(self, actor: AccessContext, user_id: UUID) -> UserRead:
        self.require(actor, "users.manage")
        return self.present_user(self.repo.user(user_id))

    def user_directory(
        self,
        actor: AccessContext,
        offset: int,
        limit: int,
        search: str,
        active: bool | None,
        role: str | None,
    ) -> UserDirectoryRead:
        self.require(actor, "users.manage")
        users, total = self.repo.user_directory(offset, limit, search, active, role)
        return UserDirectoryRead(items=self.present_users(users), total=total)

    def list_roles(self, actor: AccessContext) -> list[dict[str, object]]:
        self.require(actor, "roles.manage")
        return [self.role_data(role) for role in self.repo.roles()]

    def list_permissions(self, actor: AccessContext) -> list[Permission]:
        self.require(actor, "roles.manage")
        return [
            permission
            for permission in self.repo.permissions()
            if permission_available(permission.code)
        ]

    def read_audit(
        self, actor: AccessContext, offset: int, limit: int
    ) -> list[AuditEventRead]:
        self.require(self.refresh_actor(actor, domain=True), "audit.read")
        return self.repo.audit_events(offset, limit)
