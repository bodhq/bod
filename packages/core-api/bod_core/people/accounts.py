from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import EmailStr, Field
from sqlalchemy import select

from bod_core.access.catalog import ADMIN_PERMISSIONS, PERSON_PERMISSIONS
from bod_core.access.repository import AccessError
from bod_core.access.service import AccessContext
from bod_core.auth.identity import CODE_VALIDITY_MINUTES
from bod_core.auth.mfa import cipher
from bod_core.config import settings
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import DomainService, authorize, instant
from bod_core.domain.workflows import record_revision
from bod_core.exceptions import AppException
from bod_core.modules import batch_hook_results, role_scopes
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
    delivery_method: Literal["handoff", "email"] | None
    validity_minutes: int | None
    status: Literal["invite", "reissue", "already_issued", "conflict"]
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
    # Older committed responses predate delivery metadata.
    delivery_method: Literal["handoff", "email"] | None = None
    person_id: UUID
    account_id: UUID
    username: str
    invitation_id: UUID | None
    expires_at: datetime | None
    created_account: bool
    status: Literal["invited", "already_issued"]


class AccountIssueResult(DomainRead):
    people: list[AccountIssued]


def allowed_roles(
    current: DomainService,
    actor: AccessContext,
    identities: set[UUID],
    codes: set[str],
    permissions: list[dict[str, Any]],
) -> dict[UUID, set[str]]:
    if "roles.manage" in actor.permissions:
        return {key: codes for key in identities}
    if "accounts.roles.assign" not in actor.permissions:
        return {key: set() for key in identities}
    protected = {
        row["role_code"]
        for row in permissions
        if row["permission_code"] in ADMIN_PERMISSIONS | PERSON_PERMISSIONS
    }
    available = codes - protected
    results = batch_hook_results("people.account_roles", current.repo, identities)
    return {
        key: available & {code for result in grants for code in result}
        for key, grants in results.items()
    }


def delegable_roles(
    current: DomainService, actor: AccessContext, identity: UUID
) -> set[str]:
    codes = {row["code"] for row in current.repo.rows("roles")}
    return allowed_roles(
        current, actor, {identity}, codes, current.repo.rows("role_permissions")
    )[identity]


def role_conflicts(
    actor: AccessContext, codes: list[str], known: set[str], allowed: set[str]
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
    for code in codes:
        if code not in known:
            conflicts.append("role_missing")
        elif code not in allowed:
            conflicts.append("role_not_delegable")
    return sorted(set(conflicts))


def calculate(
    current: Any, actor: AccessContext, payload: AccountIssuePreviewRequest
) -> tuple[AccountIssuePreview, dict[UUID, dict[str, Any]]]:
    repo = current.repo
    # Podklady revize se načtou znovu při potvrzení pod zámkem transakce.
    selected = {item.person_id for item in payload.people}
    names = {item.username for item in payload.people}
    persons = repo.table("persons")
    person_query = select(persons).where(persons.c.id.in_(selected))
    people = {row["id"]: dict(row) for row in repo.db.execute(person_query).mappings()}
    users = repo.table("users").c
    account_query = select(
        users.id,
        users.person_id,
        users.username,
        users.is_active,
        users.must_change_password,
        users.activation_pending,
        users.email,
    ).where(users.person_id.in_(selected) | users.username.in_(names))
    accounts = [dict(row) for row in repo.db.execute(account_query).mappings()]
    by_person = {row["person_id"]: row for row in accounts}
    by_name = {row["username"]: row["id"] for row in accounts}
    roles = repo.rows("roles")
    permissions = repo.rows("role_permissions")
    known = {row["code"] for row in roles}
    checks = batch_hook_results(
        "people.identity_conflict", repo, selected & people.keys()
    )
    assigned = current.access.repo.roles_for_users(
        [by_person[key]["id"] for key in selected if key in by_person]
    )
    allowed = allowed_roles(
        current,
        actor,
        {
            item.person_id
            for item in payload.people
            if item.role_codes
            or by_person.get(item.person_id, {}).get("activation_pending")
        },
        known,
        permissions,
    )
    rows = []
    try:
        cipher()
        encryption_available = True
    except AppException:
        encryption_available = False
    ids: set[UUID] = set()
    usernames: set[str] = set()
    for item in payload.people:
        person = people.get(item.person_id)
        existing = by_person.get(item.person_id)
        conflicts = []
        if (
            not person
            or person["redirected_to_id"] is not None
            or not person["is_active"]
        ):
            conflicts.append("person_unavailable")
        if person and any(checks[item.person_id]):
            conflicts.append("registry_identity_history_conflict")
        if item.person_id in ids or item.username in usernames:
            conflicts.append("duplicate_selection")
        ids.add(item.person_id)
        usernames.add(item.username)
        collision = by_name.get(item.username)
        if collision is not None and (existing is None or collision != existing["id"]):
            conflicts.append("username_taken")
        if existing and existing["username"] != item.username:
            conflicts.append("account_username_mismatch")
        invited = existing is None or (
            not existing["is_active"] and existing["activation_pending"]
        )
        address = delivery_address(item, person)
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
                role_conflicts(actor, item.role_codes, known, allowed[item.person_id])
            )
        if existing and invited:
            # Reissuing an invitation grants access to the actual roles even
            # when the caller supplied an empty role list.
            actual = assigned[existing["id"]]
            if actual:
                conflicts.extend(
                    role_conflicts(actor, actual, known, allowed[item.person_id])
                )
            if item.role_codes and set(item.role_codes) != set(actual):
                conflicts.append("account_role_mismatch")
        rows.append(
            IssueRow(
                status="conflict"
                if conflicts
                else "invite"
                if not existing
                else "reissue"
                if invited
                else "already_issued",
                delivery_method=item.delivery_method if invited else None,
                validity_minutes=CODE_VALIDITY_MINUTES if invited else None,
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
    # A pending invitation activates the roles already assigned to the account.
    # A custom role's school context can change without altering its permissions.
    requested = {code for item in payload.people for code in item.role_codes}
    requested.update(code for codes in assigned.values() for code in codes)
    role_codes = requested & known
    contexts = [
        adapter.get_scopes(repo.db, role_codes)
        if hasattr(adapter, "get_scopes")
        else {code: adapter.get_scope(repo.db, code) for code in role_codes}
        for adapter in role_scopes()
    ]
    tokens = repo.table("identity_tokens").c
    invitation_query = select(
        tokens.id,
        tokens.user_id,
        tokens.expires_at,
        tokens.consumed_at,
        tokens.revoked_at,
    ).where(
        tokens.purpose == "account_activation",
        tokens.user_id.in_(list(assigned)),
    )
    invitations = [dict(row) for row in repo.db.execute(invitation_query).mappings()]
    revision = digest(
        {
            "request": payload.model_dump(mode="json"),
            "assigned_roles": assigned,
            "role_contexts": contexts,
            "persons": sorted(people.values(), key=digest),
            "accounts": sorted(accounts, key=digest),
            "invitations": sorted(invitations, key=digest),
            "roles": sorted(roles, key=digest),
            "permissions": sorted(permissions, key=digest),
            "actor_id": actor.user.id,
            "capabilities": sorted(actor.permissions),
            "rows": [row.model_dump(mode="json") for row in rows],
        }
    )
    return AccountIssuePreview(
        revision=revision,
        confirmation_available=all(not row.conflicts for row in rows),
        rows=rows,
    ), people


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


def authorize_handoff(
    current: DomainService, actor: AccessContext, row: dict[str, Any]
) -> None:
    user = current.repo.entity(User, {"id": row["user_id"]})
    identity = user.person_id
    message = "Pozvánku nelze předat."
    if identity is None:
        raise AccessError("forbidden", message)
    person = current.repo.one("persons", id=identity)
    authorize(
        user.activation_pending
        and not user.is_active
        and user.must_change_password
        and user.email == (row["address"] or None)
        and person["is_active"]
        and person["redirected_to_id"] is None
        and not any(
            batch_hook_results("people.identity_conflict", current.repo, {identity})[
                identity
            ]
        ),
        message,
    )
    roles = set(current.access.repo.role_codes(user.id))
    if roles:
        authorize(roles <= delegable_roles(current, actor, identity), message)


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
        fresh,
        payload.role_codes,
        {row["code"] for row in current.repo.rows("roles")},
        delegable_roles(current, fresh, user.person_id or user.id),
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
    if user.activation_pending and set(before["role_codes"]) != set(payload.role_codes):
        current.access.repo.revoke_activation(user.id)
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
