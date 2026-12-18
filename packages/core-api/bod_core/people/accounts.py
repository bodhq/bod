from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import EmailStr, Field

from bod_core.access.catalog import ADMIN_PERMISSIONS, PERSON_PERMISSIONS
from bod_core.access.service import AccessContext
from bod_core.auth.mfa import cipher
from bod_core.config import settings
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import DomainService, authorize, instant
from bod_core.domain.workflows import record_revision
from bod_core.exceptions import AppException
from bod_core.modules import hook_results
from bod_core.operations.schemas import RevisionCommand
from bod_core.operations.service import digest, reject
from bod_core.users.models import User, utcnow
from bod_core.validation import RoleCode, Username


class AccountChoice(DomainInput):
    person_id: UUID
    username: Username
    role_codes: list[RoleCode] = Field(default_factory=list, max_length=20)
    delivery_method: Literal["handoff", "email"] = "handoff"
    email: EmailStr | None = None


class AccountIssuePreviewRequest(DomainInput):
    people: list[AccountChoice] = Field(min_length=1, max_length=500)


def delivery_address(item: AccountChoice, person: dict[str, Any] | None) -> str | None:
    if item.delivery_method == "handoff":
        return None
    return str(item.email) if item.email else person["email"] if person else None


def mask_address(address: str) -> str:
    local, _, domain = address.rpartition("@")
    if not local or not domain:
        return "***"
    return local[:1] + "***@" + domain


class IssueRow(DomainRead):
    masked_target: str | None = None
    address_source: Literal["request", "person"] | None = None
    person_id: UUID
    account_id: UUID | None
    username: str
    conflicts: list[str]
    existing_account: bool


class AccountIssuePreview(DomainRead):
    revision: str
    confirmation_available: bool
    rows: list[IssueRow]


class AccountIssueCommand(AccountIssuePreviewRequest, RevisionCommand):
    pass


class AccountIssued(DomainRead):
    person_id: UUID
    account_id: UUID
    username: str
    invitation_id: UUID | None
    expires_at: datetime | None
    created_account: bool
    status: Literal["invited", "already_issued"]


class AccountIssueResult(DomainRead):
    people: list[AccountIssued]


def delegable_roles(
    current: DomainService, actor: AccessContext, identity: UUID
) -> set[str]:
    codes = {row["code"] for row in current.repo.rows("roles")}
    if "roles.manage" in actor.permissions:
        return codes
    if "accounts.roles.assign" not in actor.permissions:
        return set()
    allowed = {
        code
        for result in hook_results("people.account_roles", current.repo, identity)
        for code in result
    }
    protected = {
        row["role_code"]
        for row in current.repo.rows("role_permissions")
        if row["permission_code"] in ADMIN_PERMISSIONS | PERSON_PERMISSIONS
    }
    return (allowed & codes) - protected


def role_conflicts(
    current: Any, actor: AccessContext, identity: UUID, codes: list[str]
) -> list[str]:
    conflicts = []
    if (
        "accounts.roles.assign" not in actor.permissions
        and "roles.manage" not in actor.permissions
    ):
        conflicts.append("role_assignment_forbidden")
    if "admin" in codes and len(codes) != 1:
        conflicts.append("admin_role_requires_separate_account")
    if len(codes) != len(set(codes)):
        conflicts.append("duplicate_role")
    allowed = delegable_roles(current, actor, identity)
    for code in codes:
        if not current.repo.rows("roles", code=code):
            conflicts.append("role_missing")
        elif code not in allowed:
            conflicts.append("role_not_delegable")
    return sorted(set(conflicts))


def calculate(
    current: Any, actor: AccessContext, payload: AccountIssuePreviewRequest
) -> AccountIssuePreview:
    repo = current.repo
    rows = []
    try:
        cipher()
        encryption_available = True
    except AppException:
        encryption_available = False
    ids: set[UUID] = set()
    usernames: set[str] = set()
    for item in payload.people:
        people = repo.rows("persons", id=item.person_id)
        accounts = repo.rows("users", person_id=item.person_id)
        existing = accounts[0] if accounts else None
        conflicts = []
        if (
            not people
            or people[0]["redirected_to_id"] is not None
            or not people[0]["is_active"]
        ):
            conflicts.append("person_unavailable")
        if people and any(
            hook_results("people.identity_conflict", repo, item.person_id)
        ):
            conflicts.append("registry_identity_history_conflict")
        if item.person_id in ids or item.username in usernames:
            conflicts.append("duplicate_selection")
        ids.add(item.person_id)
        usernames.add(item.username)
        collisions = repo.rows("users", username=item.username)
        if collisions and (existing is None or collisions[0]["id"] != existing["id"]):
            conflicts.append("username_taken")
        if existing and existing["username"] != item.username:
            conflicts.append("account_username_mismatch")
        invited = existing is None or (
            not existing["is_active"] and existing["activation_pending"]
        )
        address = delivery_address(item, people[0] if people else None)
        if (
            existing
            and invited
            and item.delivery_method == "email"
            and existing["email"] != address
        ):
            conflicts.append("account_invitation_contact_changed")
        if invited:
            if not encryption_available:
                conflicts.append("credential_encryption_unavailable")
            if item.delivery_method == "email" and (
                not address or not settings.smtp_host or not settings.smtp_sender
            ):
                conflicts.append("email_delivery_unavailable")
        if len(set(item.role_codes)) != len(item.role_codes):
            conflicts.append("duplicate_role")
        if existing is None and item.role_codes:
            conflicts.extend(
                role_conflicts(current, actor, item.person_id, item.role_codes)
            )
        rows.append(
            IssueRow(
                masked_target=mask_address(address) if invited and address else None,
                address_source=("request" if item.email else "person")
                if invited and address
                else None,
                person_id=item.person_id,
                account_id=existing["id"] if existing else None,
                username=item.username,
                conflicts=sorted(set(conflicts)),
                existing_account=existing is not None,
            )
        )
    revision = digest(
        {
            "request": payload.model_dump(mode="json"),
            "persons": sorted(repo.rows("persons"), key=digest),
            "accounts": sorted(
                (
                    {
                        key: row[key]
                        for key in (
                            "id",
                            "person_id",
                            "username",
                            "is_active",
                            "must_change_password",
                            "activation_pending",
                            "email",
                        )
                    }
                    for row in repo.rows("users")
                ),
                key=digest,
            ),
            "invitations": sorted(
                (
                    {
                        key: token[key]
                        for key in (
                            "id",
                            "user_id",
                            "expires_at",
                            "consumed_at",
                            "revoked_at",
                        )
                    }
                    for token in repo.rows(
                        "identity_tokens", purpose="account_activation"
                    )
                ),
                key=digest,
            ),
            "roles": sorted(repo.rows("roles"), key=digest),
            "permissions": sorted(repo.rows("role_permissions"), key=digest),
            "capabilities": sorted(actor.permissions),
            "rows": [row.model_dump(mode="json") for row in rows],
        }
    )
    return AccountIssuePreview(
        revision=revision,
        confirmation_available=all(not row.conflicts for row in rows),
        rows=rows,
    )


class IssuedBatch(DomainRead):
    command_id: UUID
    created_at: datetime
    account_ids: list[UUID]
    created_count: int
    invited_count: int


class InvitationRead(DomainRead):
    id: UUID
    account_id: UUID
    expires_at: datetime
    status: Literal["pending", "expired", "used", "revoked"]
    delivery_method: str
    revision: str


def invitation_view(row: dict[str, Any], now: datetime | None = None) -> dict[str, Any]:
    status = (
        "revoked"
        if row["revoked_at"]
        else "used"
        if row["consumed_at"]
        else "expired"
        if instant(row["expires_at"]) <= (now or utcnow())
        else "pending"
    )
    return {
        "id": row["id"],
        "account_id": row["user_id"],
        "expires_at": row["expires_at"],
        "status": status,
        "delivery_method": row["delivery_method"],
        "revision": record_revision(row),
    }


def invitation_access(actor: AccessContext, row: dict[str, Any]) -> None:
    authorize(
        row["purpose"] == "account_activation"
        and (row["issued_by"] == actor.user.id or "users.manage" in actor.permissions),
        "Pozvánka není dostupná.",
    )


class InvitationHandoff(DomainRead):
    token: str = Field(repr=False)
    expires_at: datetime


class AccountRoleRead(DomainRead):
    account_id: UUID
    person_id: UUID
    role_codes: list[str]
    revision: str


class AccountRoleWrite(RevisionCommand):
    role_codes: list[RoleCode] = Field(max_length=20)


def role_view(current: Any, user: User) -> dict[str, Any]:
    data = {
        "account_id": user.id,
        "person_id": user.person_id,
        "role_codes": sorted(current.access.repo.role_codes(user.id)),
    }
    return data | {"revision": digest(data)}


def apply_assign_account_roles(
    current: DomainService,
    fresh: AccessContext,
    account_id: UUID,
    payload: AccountRoleWrite,
) -> dict[str, Any]:
    user = current.repo.entity(User, {"id": account_id})
    before = role_view(current, user)
    if payload.expected_revision != before["revision"]:
        reject(
            "stale_revision",
            "Role účtu se změnily.",
            current_revision=before["revision"],
        )
    conflicts = role_conflicts(
        current, fresh, user.person_id or user.id, payload.role_codes
    )
    protected = set().union(
        *(
            current.access.repo.permission_codes(code)
            for code in current.access.repo.role_codes(user.id)
        )
    )
    if "roles.manage" not in fresh.permissions and protected & (
        ADMIN_PERMISSIONS | PERSON_PERMISSIONS
    ):
        conflicts.append("privileged_account_forbidden")
    if conflicts:
        reject(
            "account_role_assignment_conflict",
            "Role nelze přidělit.",
            reasons=conflicts,
        )
    current.access.validate_roles(set(payload.role_codes))
    current.access.protect_last_admin(user, set(payload.role_codes), user.is_active)
    current.access.repo.replace_user_roles(user.id, set(payload.role_codes))
    current.access.repo.audit(
        fresh,
        "people.account_roles_assigned",
        "users",
        str(user.id),
        before=before,
        after=role_view(current, user),
    )
    return AccountRoleRead.model_validate(role_view(current, user)).model_dump(
        mode="json"
    )


def require_new_activation(current: DomainService, user: User) -> None:
    from sqlalchemy import delete, update

    from bod_core.security import generate_password, get_password_hash

    repo = current.repo
    now = utcnow()
    user.hashed_password = get_password_hash(generate_password())
    user.is_active = False
    user.activation_pending = True
    user.must_change_password = True
    user.email = None
    user.email_verified_at = None
    user.phone = None
    user.updated_at = now
    mfa = repo.table("mfa_credentials")
    devices = repo.table("notification_push_devices")
    repo.db.execute(delete(mfa).where(mfa.c.user_id == user.id))
    repo.db.execute(
        update(devices)
        .where(devices.c.user_id == user.id, devices.c.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    current.access.repo.revoke_sessions(user.id)
    repo.add(user)
    repo.flush()
