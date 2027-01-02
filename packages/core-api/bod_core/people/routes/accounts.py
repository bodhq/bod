import json
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Literal
from uuid import UUID, uuid4

from fastapi import Query, Response
from sqlalchemy import case, func, or_, select
from sqlmodel import col

from bod_core.access.models import UserRole
from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.auth.identity import (
    MAX_TOKEN_FAILURES,
    issue_activation,
    mail_available,
    store_issued,
)
from bod_core.auth.mfa import cipher
from bod_core.auth.models import IdentityToken
from bod_core.domain.router import domain_router
from bod_core.domain.service import DomainService, require
from bod_core.domain.workflows import check_revision, service
from bod_core.modules import run_pair_hooks
from bod_core.operations.schemas import RevisionCommand
from bod_core.operations.service import execute, reject
from bod_core.security import generate_password, get_password_hash
from bod_core.users.generated_avatar import GENERATOR_VERSION, generated_url
from bod_core.users.models import User, utcnow

from ..accounts import (
    AccountIssueCommand,
    AccountIssued,
    AccountIssuePreview,
    AccountIssuePreviewRequest,
    AccountIssueResult,
    AccountRoleRead,
    AccountRoleWrite,
    InvitationHandoff,
    InvitationRead,
    IssuedBatch,
    apply_assign_account_roles,
    authorize_handoff,
    calculate,
    delivery_address,
    invitation_access,
    invitation_view,
    role_view,
)

router = domain_router("/accounts", "account issuance")


@router.post("/issue-preview", response_model=AccountIssuePreview)
def preview(
    payload: AccountIssuePreviewRequest, actor: CurrentContextDep, session: SessionDep
) -> object:
    return preview_issuance(payload, actor, session, administration=False)


def preview_issuance(
    payload: AccountIssuePreviewRequest,
    actor: AccessContext,
    session: SessionDep,
    *,
    administration: bool,
) -> object:
    current = service(session, "users", User, "accounts.issue")

    def read(fresh: AccessContext) -> AccountIssuePreview:
        if administration:
            current.access.require(fresh, "users.manage")
        return calculate(current, fresh, payload)[0]

    return current.transaction(actor, "accounts.issue", read)


@router.post("/issue", response_model=AccountIssueResult)
def confirm(
    payload: AccountIssueCommand, actor: CurrentContextDep, session: SessionDep
) -> object:
    return confirm_issuance(payload, actor, session, administration=False)


def _initial_hash(_: UUID) -> str:
    return get_password_hash(generate_password())


def _prepare_accounts(
    current: DomainService,
    request: AccountIssuePreviewRequest,
    snapshot: AccountIssuePreview,
    people: dict[UUID, dict[str, Any]],
) -> dict[UUID, User]:
    repo = current.repo
    existing = [row.account_id for row in snapshot.rows if row.account_id]
    users = (
        {
            user.person_id: user
            for user in repo.db.scalars(select(User).where(col(User.id).in_(existing)))
            if user.person_id is not None
        }
        if existing
        else {}
    )
    new = [
        item
        for item, planned in zip(request.people, snapshot.rows, strict=True)
        if planned.account_id is None
    ]
    if not new:
        return users

    # Only CPU work is concurrent. Never share a Session with a worker.
    hashes: list[str]
    if len(new) == 1:
        hashes = [_initial_hash(new[0].person_id)]
    else:
        with ThreadPoolExecutor(max_workers=2) as pool:
            hashes = list(pool.map(_initial_hash, (item.person_id for item in new)))
    created = {}
    roles: list[UserRole] = []
    for item, password in zip(new, hashes, strict=True):
        person = people[item.person_id]
        user = User(
            id=uuid4(),
            person_id=item.person_id,
            username=item.username,
            first_name=person["first_name"],
            last_name=person["last_name"],
            display_name=person["display_name"],
            email=delivery_address(item, person),
            hashed_password=password,
            is_active=False,
            activation_pending=True,
            avatar_style_version=GENERATOR_VERSION,
        )
        user.avatar_url = generated_url(user.id, name=user.avatar_name)
        created[item.person_id] = user
        roles.extend(
            UserRole(user_id=user.id, role_code=code) for code in item.role_codes
        )
    # This path always references existing people checked under the write lock.
    # No implicit person creation from the ORM's legacy before_insert listener.
    repo.db.execute(
        repo.table("users").insert(), [user.model_dump() for user in created.values()]
    )
    if roles:
        repo.db.execute(
            repo.table("user_roles").insert(), [role.model_dump() for role in roles]
        )
        run_pair_hooks(
            "access.role_added",
            repo.db.connection(),
            [(role.user_id, role.role_code) for role in roles],
        )
    run_pair_hooks(
        "people.account_issued",
        repo,
        [(person, user.id) for person, user in created.items()],
    )
    return users | created


def confirm_issuance(
    payload: AccountIssueCommand,
    actor: AccessContext,
    session: SessionDep,
    *,
    administration: bool,
) -> object:
    current = service(session, "users", User, "accounts.issue")

    def action(fresh: AccessContext) -> dict[str, Any]:
        if administration:
            current.access.require(fresh, "users.manage")

        def apply() -> dict[str, Any]:
            request = AccountIssuePreviewRequest(people=payload.people)
            snapshot, people = calculate(current, fresh, request)
            if snapshot.revision != payload.expected_revision:
                reject(
                    "stale_account_preview",
                    "Podklady vydání přístupů se změnily.",
                    current_revision=snapshot.revision,
                )
            if not snapshot.confirmation_available:
                reject(
                    "account_issuance_conflict",
                    "Vydání přístupů obsahuje konflikty.",
                    rows=[row.model_dump(mode="json") for row in snapshot.rows],
                )
            users = _prepare_accounts(current, request, snapshot, people)
            results = []
            issued = []
            for item, planned in zip(payload.people, snapshot.rows, strict=True):
                created = planned.account_id is None
                user = users[item.person_id]
                address = delivery_address(item, people[item.person_id])
                invitation_id = None
                expires_at = None
                status: Literal["invited", "already_issued"] = "already_issued"
                if not user.is_active and user.activation_pending:
                    require(
                        item.delivery_method == "handoff" or user.email == address,
                        "Kontakt pozvánky se liší od účtu.",
                        reason="account_invitation_contact_changed",
                    )
                    if item.delivery_method == "email":
                        mail_available()
                    token, delivery = issue_activation(
                        user,
                        delivery_method=item.delivery_method,
                        issued_by=fresh.user.id,
                    )
                    issued.append((token, delivery))
                    invitation_id = token.id
                    expires_at = token.expires_at
                    status = "invited"
                current.access.repo.audit(
                    fresh,
                    "people.account_issued"
                    if created
                    else "people.account_issuance_repeated",
                    "users",
                    str(user.id),
                    after={
                        "person_id": str(item.person_id),
                        "invitation_id": str(invitation_id) if invitation_id else None,
                    },
                )
                results.append(
                    AccountIssued(
                        person_id=item.person_id,
                        account_id=user.id,
                        username=user.username,
                        invitation_id=invitation_id,
                        delivery_method=planned.delivery_method,
                        expires_at=expires_at,
                        created_account=created,
                        status=status,
                    )
                )
            store_issued(current.repo, issued)
            return AccountIssueResult(people=results).model_dump(mode="json")

        return execute(current.repo, fresh, payload, "accounts.issue", None, apply)

    return current.transaction(actor, "accounts.issue", action)


@router.get("/issued-batches", response_model=list[IssuedBatch])
def issued_batches(
    actor: CurrentContextDep,
    session: SessionDep,
    status: Literal["invited", "already_issued"] | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, "users", User, "accounts.issue")

    def read(fresh: AccessContext) -> list[IssuedBatch]:
        commands = current.repo.table("core_commands")
        query = select(commands).where(
            commands.c.actor_id == fresh.user.id,
            commands.c.operation == "accounts.issue",
            commands.c.response.is_not(None),
        )
        if status is not None:
            if session.get_bind().dialect.name == "sqlite":
                entries = func.json_each(commands.c.response, "$.people").table_valued(
                    "value"
                )
                matching = (
                    select(1)
                    .select_from(entries)
                    .where(func.json_extract(entries.c.value, "$.status") == status)
                )
                query = query.where(matching.exists())
            else:
                query = query.where(
                    commands.c.response.contains({"people": [{"status": status}]})
                )
        rows = current.repo.db.execute(
            query.order_by(commands.c.created_at.desc(), commands.c.command_id)
            .offset(offset)
            .limit(limit)
        ).mappings()
        result = []
        for row in rows:
            people = AccountIssueResult.model_validate(row["response"]).people
            result.append(
                IssuedBatch(
                    command_id=row["command_id"],
                    created_at=row["created_at"],
                    account_ids=[person.account_id for person in people],
                    created_count=sum(person.created_account for person in people),
                    invited_count=sum(person.status == "invited" for person in people),
                )
            )
        return result

    return current.transaction(actor, "accounts.issue", read)


@router.get(
    "/invitations",
    response_model=list[InvitationRead],
    responses={200: {"headers": {"X-Total-Count": {"schema": {"type": "integer"}}}}},
)
def invitations(
    response: Response,
    actor: CurrentContextDep,
    session: SessionDep,
    account_id: UUID | None = None,
    person_id: UUID | None = None,
    pending_only: bool = True,
    status: Literal["pending", "expired", "used", "revoked"] | None = None,
    q: str = Query("", max_length=150),
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, "identity_tokens", IdentityToken, "accounts.issue")

    def read(fresh: AccessContext) -> list[InvitationRead]:
        tokens = current.repo.table("identity_tokens")
        users = current.repo.table("users")
        query = (
            select(tokens)
            .join(users, users.c.id == tokens.c.user_id)
            .where(tokens.c.purpose == "account_activation")
        )
        if "users.manage" not in fresh.permissions:
            query = query.where(tokens.c.issued_by == fresh.user.id)
        if account_id:
            query = query.where(users.c.id == account_id)
        if person_id:
            query = query.where(users.c.person_id == person_id)
        if q.strip():
            persons = current.repo.table("persons")
            term = q.strip()
            query = query.join(persons, persons.c.id == users.c.person_id).where(
                or_(
                    users.c.username.icontains(term, autoescape=True),
                    persons.c.record_code.icontains(term, autoescape=True),
                    (
                        func.coalesce(persons.c.first_name, "")
                        + " "
                        + func.coalesce(persons.c.last_name, "")
                    ).icontains(term, autoescape=True),
                )
            )
        selected = status or ("pending" if pending_only else None)
        now = utcnow()
        if selected:
            query = query.where(
                case(
                    (tokens.c.revoked_at.is_not(None), "revoked"),
                    (tokens.c.failed_attempts >= MAX_TOKEN_FAILURES, "revoked"),
                    (tokens.c.consumed_at.is_not(None), "used"),
                    (tokens.c.expires_at <= now, "expired"),
                    else_="pending",
                )
                == selected
            )
        if selected == "pending":
            query = query.where(
                users.c.activation_pending.is_(True),
                users.c.is_active.is_(False),
            )
        response.headers["X-Total-Count"] = str(
            current.repo.db.scalar(select(func.count()).select_from(query.subquery()))
        )
        rows = current.repo.db.execute(
            query.order_by(tokens.c.created_at.desc(), tokens.c.id)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [
            InvitationRead.model_validate(invitation_view(dict(row), now))
            for row in rows
        ]

    return current.transaction(actor, "accounts.issue", read)


@router.get("/invitations/{invitation_id}", response_model=InvitationRead)
def read_invitation(
    invitation_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "identity_tokens", IdentityToken, "accounts.issue")

    def read(fresh: AccessContext) -> object:
        row = current.repo.one("identity_tokens", id=invitation_id)
        invitation_access(fresh, row)
        return invitation_view(row)

    return current.transaction(actor, "accounts.issue", read)


@router.get("/invitations/{invitation_id}/handoff", response_model=InvitationHandoff)
def handoff(
    invitation_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "identity_tokens", IdentityToken, "accounts.issue")

    def read(fresh: AccessContext) -> object:
        row = current.repo.one("identity_tokens", id=invitation_id)
        invitation_access(fresh, row)
        require(
            row["delivery_method"] == "handoff"
            and invitation_view(row)["status"] == "pending",
            "Pozvánku nelze předat.",
            reason="account_invitation_unavailable",
        )
        authorize_handoff(current, fresh, row)
        deliveries = current.repo.rows("identity_deliveries", token_id=invitation_id)
        decoded = json.loads(
            cipher().decrypt(deliveries[0]["encrypted_payload"].encode()).decode()
        )
        current.access.repo.audit(
            fresh,
            "identity.invitation_handoff_read",
            "identity_tokens",
            str(invitation_id),
        )
        return {"token": decoded["token"], "expires_at": row["expires_at"]}

    return current.transaction(actor, "accounts.issue", read)


@router.post("/invitations/{invitation_id}/revoke", response_model=InvitationRead)
def revoke_invitation(
    invitation_id: UUID,
    payload: RevisionCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "identity_tokens", IdentityToken, "accounts.issue")

    def action(fresh: AccessContext) -> dict[str, Any]:
        invitation_access(fresh, current.repo.one("identity_tokens", id=invitation_id))

        def apply() -> dict[str, Any]:
            token = current.repo.entity(IdentityToken, {"id": invitation_id})
            check_revision(payload, token.model_dump())
            require(
                token.consumed_at is None,
                "Pozvánka již není platná.",
                reason="account_invitation_unavailable",
            )
            token.revoked_at, token.consumed_at = utcnow(), utcnow()
            current.repo.add(token)
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "identity.invitation_revoked",
                "identity_tokens",
                str(invitation_id),
            )
            return InvitationRead.model_validate(
                invitation_view(token.model_dump())
            ).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "accounts.invitation_revoke",
            invitation_id,
            apply,
        )

    return current.transaction(actor, "accounts.issue", action)


@router.get("/{account_id}/roles", response_model=AccountRoleRead)
def read_account_roles(
    account_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "users", User, "accounts.roles.assign")
    return current.transaction(
        actor,
        "accounts.roles.assign",
        lambda _fresh: role_view(
            current, current.repo.entity(User, {"id": account_id})
        ),
    )


@router.put("/{account_id}/roles", response_model=AccountRoleRead)
def assign_account_roles(
    account_id: UUID,
    payload: AccountRoleWrite,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "users", User, "accounts.roles.assign")

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            return apply_assign_account_roles(current, fresh, account_id, payload)

        return execute(
            current.repo, fresh, payload, "accounts.roles_assign", account_id, apply
        )

    return current.transaction(actor, "accounts.roles.assign", action)
