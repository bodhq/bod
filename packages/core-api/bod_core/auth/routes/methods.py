import secrets
from datetime import timedelta
from uuid import UUID, uuid4

from fastapi import Request, Response
from pydantic import Field
from sqlalchemy import func, select
from sqlmodel import col

from bod_core.access.dependencies import AccessServiceDep, RolesManager, UsersManager
from bod_core.access.repository import AccessError
from bod_core.access.schemas import IssuedAccount
from bod_core.auth.dependencies import (
    AuthServiceDep,
    CurrentContextDep,
    set_session_cookie,
)
from bod_core.config import settings
from bod_core.domain.repository import DomainRepository
from bod_core.domain.router import domain_router
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.exceptions import (
    AccountLockedException,
    AppException,
    ErrorResponse,
    InvalidCredentialsException,
    LoginUnavailableException,
)
from bod_core.users.models import User, utcnow
from bod_core.users.schemas import UserPublic
from bod_core.validation import RoleCode, Username

from .. import passkeys, school_login
from ..history import (
    DEVICE_COOKIE,
    HISTORY_DAYS,
    HISTORY_LIMIT,
    LoginEntry,
    record_login,
    set_browser,
)
from ..identity import (
    CODE_VALIDITY_MINUTES,
    Accepted,
    MfaProof,
    RequestReset,
    TokenInput,
    consume,
    issue,
    mail_available,
)
from ..methods import (
    FinishLogin,
    LoginGrant,
    LoginTicket,
    account_stamp,
    available,
    device_approved,
    digest,
    eligible,
    grant,
    ip,
    proof,
    public_origin,
    remember,
    take,
    throttle,
)
from ..mfa import verify_factor
from ..models import LoginHistory, LoginPolicy, MfaCredential, Passkey, SchoolLogin
from ..passkeys import KeyChallenge, KeyResponse, KeySetup, KeySummary
from ..policy import MethodPolicy, RolePolicy, check_method, effective, role_policy
from ..recovery import recover
from ..school_login import SchoolCallback, SchoolRedirect

router = domain_router(
    "/auth/methods", "login methods", responses={429: {"model": ErrorResponse}}
)
MAIL_COOKIE = "bod_email_login"
DEVICE_TTL = 180


class LoginMethods(DomainRead):
    origin: str | None
    email: bool
    school: bool


class LinkedMethods(DomainRead):
    policy: MethodPolicy
    passkeys: list[KeySummary]
    school: bool


@router.get("", response_model=LoginMethods)
def login_methods() -> LoginMethods:
    try:
        origin = public_origin()
    except LoginUnavailableException:
        origin = None
    try:
        mail_available()
        mail = True
    except AppException:
        mail = False
    return LoginMethods(
        origin=origin,
        email=bool(origin and mail),
        school=bool(origin and school_login.enabled()),
    )


@router.get("/linked", response_model=LinkedMethods)
def linked_methods(
    actor: CurrentContextDep, service: AccessServiceDep
) -> LinkedMethods:
    service.require(actor, "profile.self.read")
    return LinkedMethods(
        policy=effective(service.repo, actor.roles),
        passkeys=[
            KeySummary.model_validate(key) for key in passkeys.keys(service, actor.user)
        ],
        school=service.repo.db.scalar(
            select(SchoolLogin).where(col(SchoolLogin.user_id) == actor.user.id)
        )
        is not None,
    )


@router.post("/passkeys/setup", response_model=KeyChallenge)
def setup_key(
    payload: KeySetup, actor: CurrentContextDep, service: AccessServiceDep
) -> KeyChallenge:
    return passkeys.registration(service, actor, payload)


@router.post("/passkeys/register", response_model=KeySummary)
def register_key(
    payload: KeyResponse, actor: CurrentContextDep, service: AccessServiceDep
) -> KeySummary:
    return passkeys.register_key(service, actor, payload)


@router.post("/passkeys/{key_id}/remove", status_code=204)
def remove_key(
    key_id: UUID, payload: MfaProof, actor: CurrentContextDep, service: AccessServiceDep
) -> None:
    fresh = proof(service, actor, payload)
    key = service.repo.db.get(Passkey, key_id)
    if not key or key.user_id != fresh.user.id:
        raise InvalidCredentialsException()
    service.repo.db.delete(key)
    service.repo.audit(fresh, "identity.passkey_removed", "users", str(fresh.user.id))
    service.repo.commit()


@router.post("/passkeys/challenge", response_model=KeyChallenge)
def key_challenge(request: Request) -> KeyChallenge:
    throttle("passkey", ip(request), 300)
    return passkeys.authentication()


@router.post("/passkeys/verify", response_model=LoginGrant)
def verify_key(
    payload: KeyResponse, request: Request, service: AccessServiceDep
) -> LoginGrant:
    throttle("key-check", ip(request), 300)
    return passkeys.authenticate_key(service, payload)


@router.post("/school/start", response_model=SchoolRedirect)
def start_school(request: Request) -> SchoolRedirect:
    throttle("school", ip(request), 200)
    return school_login.begin()


@router.post("/school/verify", response_model=LoginGrant)
def verify_school(
    payload: SchoolCallback, request: Request, service: AccessServiceDep
) -> LoginGrant:
    throttle("school-check", ip(request), 200)
    return school_login.login(service, payload)


@router.post("/school/setup", response_model=SchoolRedirect)
def setup_school(
    payload: MfaProof, actor: CurrentContextDep, service: AccessServiceDep
) -> SchoolRedirect:
    fresh = proof(service, actor, payload)
    check_method(service.repo, fresh.user.id, "school")
    service.repo.commit()
    return school_login.begin(fresh)


@router.post("/school/link", status_code=204)
def link_school(
    payload: SchoolCallback, actor: CurrentContextDep, service: AccessServiceDep
) -> None:
    school_login.link(service, actor, payload)


@router.post("/school/unlink", status_code=204)
def unlink_school(
    payload: MfaProof, actor: CurrentContextDep, service: AccessServiceDep
) -> None:
    fresh = proof(service, actor, payload)
    login = service.repo.db.scalar(
        select(SchoolLogin).where(col(SchoolLogin.user_id) == fresh.user.id)
    )
    if not login:
        raise InvalidCredentialsException()
    service.repo.db.delete(login)
    service.repo.audit(fresh, "identity.school_unlinked", "users", str(fresh.user.id))
    service.repo.commit()


@router.post("/email/request", response_model=Accepted, status_code=202)
def email_link(
    payload: RequestReset,
    request: Request,
    response: Response,
    service: AccessServiceDep,
) -> Accepted:
    public_origin()
    mail_available()
    throttle("mail", ip(request), 60)
    address = str(payload.email).casefold()
    throttle("mail-address", address, 3, 3600)
    service.repo.lock_management()
    users = service.repo.db.scalars(
        select(User)
        .where(func.lower(col(User.email)) == address, col(User.is_active).is_(True))
        .limit(2)
    ).all()
    # vystavime stejnou cookie i pro neznamou adresu
    binding = secrets.token_urlsafe(32)
    ttl = CODE_VALIDITY_MINUTES * 60
    if (
        len(users) == 1
        and eligible(users[0])
        and users[0].email_verified_at
        and effective(service.repo, service.repo.role_codes(users[0].id)).email
    ):
        token = issue(DomainRepository(service.repo.db), users[0], "email_login")
        remember("email", {"token": digest(token)}, ttl=ttl, key=binding)
        service.repo.audit(
            None, "identity.login_link_requested", "users", str(users[0].id)
        )
    service.repo.commit()
    response.set_cookie(
        MAIL_COOKIE,
        binding,
        max_age=ttl,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="strict",
        path="/api/v1/auth/methods/email",
    )
    return Accepted()


@router.post("/email/verify", response_model=LoginGrant)
def verify_link(
    payload: TokenInput, request: Request, response: Response, service: AccessServiceDep
) -> LoginGrant:
    throttle("mail-check", ip(request), 80)
    mail_available()
    binding = request.cookies.get(MAIL_COOKIE, "")
    if not binding or take("email", binding)["token"] != digest(payload.token):
        raise InvalidCredentialsException()
    service.repo.lock_management()
    token = consume(DomainRepository(service.repo.db), payload.token, "email_login")
    user = service.repo.user(token.user_id, lock=True)
    if not user.email_verified_at or user.email != token.address:
        raise InvalidCredentialsException()
    response.delete_cookie(MAIL_COOKIE, path="/api/v1/auth/methods/email")
    return grant(service, user, "email", digest(token.address))


class DeviceRequest(DomainInput):
    username: Username


class DeviceCode(DomainRead):
    code: str
    ticket: str
    expires_in: int


class DeviceApproval(MfaProof):
    code: str = Field(pattern=r"^[A-Z2-9]{10}$", repr=False)


@router.post("/device/request", response_model=DeviceCode)
def device_request(payload: DeviceRequest, request: Request) -> DeviceCode:
    throttle("device", ip(request), 150)
    code = "".join(
        secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(10)
    )
    ticket = secrets.token_urlsafe(32)
    remember(
        "device",
        {"username": payload.username, "target": digest(ticket)},
        key=code,
        ttl=DEVICE_TTL,
    )
    return DeviceCode(code=code, ticket=ticket, expires_in=DEVICE_TTL)


@router.post("/device/approve", status_code=204)
def approve_device(
    payload: DeviceApproval, actor: CurrentContextDep, service: AccessServiceDep
) -> None:
    throttle("approval", str(actor.user.id), 10)
    fresh = proof(service, actor, payload)
    check_method(service.repo, fresh.user.id, "device")
    data = take("device", payload.code)
    if data["username"] != fresh.user.username:
        raise InvalidCredentialsException()
    approval = {
        "user": str(fresh.user.id),
        "session": str(fresh.session.id),
        "stamp": account_stamp(fresh.user),
    }
    service.repo.audit(fresh, "identity.device_approved", "users", str(fresh.user.id))
    service.repo.commit()
    remember("approved", approval, ttl=90, key=data["target"])


@router.post("/device/status", response_model=bool)
def device_status(payload: LoginTicket, request: Request) -> bool:
    """Zjistí stav potvrzení bez vydání přihlašovacího oprávnění."""
    throttle("device-status", ip(request), 150, ttl=5)
    return device_approved(payload.ticket)


@router.post("/device/verify", response_model=LoginGrant)
def verify_device(
    payload: LoginTicket, request: Request, service: AccessServiceDep
) -> LoginGrant:
    throttle("device-check", ip(request), 300)
    data = take("approved", digest(payload.ticket))
    user = service.repo.user(UUID(data["user"]), lock=True)
    if data["stamp"] != account_stamp(user):
        raise InvalidCredentialsException()
    return grant(service, user, "device", data["session"])


@router.post("/finish", response_model=UserPublic)
def finish_login(
    payload: FinishLogin, request: Request, response: Response, auth: AuthServiceDep
) -> UserPublic:
    data = take("login", payload.ticket)
    service = auth.access
    user = service.repo.user(UUID(data["user"]), lock=True)
    if not eligible(user) or data["stamp"] != account_stamp(user):
        raise InvalidCredentialsException()
    reference = data["reference"]
    method = data["method"]
    if method == "passkey":
        key = service.repo.db.get(Passkey, UUID(reference))
        if not key or key.user_id != user.id or key.rp_id != passkeys.rp_id():
            raise InvalidCredentialsException()
        key.last_used_at = utcnow()
    elif method == "school":
        login = service.repo.db.get(SchoolLogin, UUID(reference))
        if (
            not school_login.enabled()
            or not login
            or login.user_id != user.id
            or login.issuer != settings.oidc_issuer
        ):
            raise InvalidCredentialsException()
    elif method == "device":
        session = service.repo.session_id(UUID(reference))
        if not session or session.user_id != user.id or session.expires_at <= utcnow():
            raise InvalidCredentialsException()
    elif (
        method != "email"
        or not user.email_verified_at
        or digest(user.email or "") != reference
    ):
        raise InvalidCredentialsException()
    policy = check_method(service.repo, user.id, method)
    via_key = method == "passkey" and policy.passkey_alone
    with available():
        auth.login_limiter.assert_allowed(user.username, ip(request))
        # schvalujici zarizeni uz overilo heslo i pripadny druhy faktor
        if (
            method != "device"
            and not via_key
            and not verify_factor(
                service.repo.db, user.id, payload.otp, payload.recovery_code
            )
        ):
            if auth.login_limiter.record_failed_attempt(user.username, ip(request)):
                raise AccountLockedException()
            raise InvalidCredentialsException()
        auth.login_limiter.reset_failed_attempts(user.username, ip(request))
    token, context = service.new_session(
        user,
        ip(request),
        request.headers.get("user-agent"),
        method="passkey_uv" if via_key else method,
    )
    browser_token = record_login(
        service, context, method, request.cookies.get(DEVICE_COOKIE)
    )
    set_browser(response, browser_token)
    service.repo.audit(context, "identity.login_" + method, "users", str(user.id))
    result = UserPublic.model_validate(service.me(context))
    service.repo.commit()
    set_session_cookie(response, token)
    return result


@router.get("/history", response_model=list[LoginEntry])
def login_history(
    actor: CurrentContextDep, service: AccessServiceDep
) -> list[LoginEntry]:
    service.require(actor, "profile.self.read")
    rows = service.repo.db.scalars(
        select(LoginHistory)
        .where(
            col(LoginHistory.user_id) == actor.user.id,
            col(LoginHistory.created_at) > utcnow() - timedelta(days=HISTORY_DAYS),
        )
        .order_by(col(LoginHistory.created_at).desc())
        .limit(HISTORY_LIMIT)
    )
    return [LoginEntry.model_validate(row) for row in rows]


@router.get("/policy/{role_code}", response_model=RolePolicy)
def read_login_policy(
    role_code: RoleCode, actor: RolesManager, service: AccessServiceDep
) -> RolePolicy:
    return role_policy(service.repo, role_code)


class PolicyChange(MfaProof):
    policy: RolePolicy


@router.put("/policy/{role_code}", response_model=RolePolicy)
def change_login_policy(
    role_code: RoleCode,
    payload: PolicyChange,
    actor: RolesManager,
    service: AccessServiceDep,
) -> RolePolicy:
    fresh = proof(service, actor, payload)
    service.require(fresh, "roles.manage")
    before = role_policy(service.repo, role_code)
    if before.revision != payload.policy.revision:
        raise AccessError("conflict", "Pravidla se změnila. Načtěte je znovu.")
    row = service.repo.db.get(LoginPolicy, role_code) or LoginPolicy(
        role_code=role_code
    )
    for name in MethodPolicy.model_fields:
        setattr(row, name, getattr(payload.policy, name))
    if not row.passkey:
        row.passkey_alone = False
    row.revision = uuid4()
    service.repo.add(row)
    result = RolePolicy.model_validate(row, from_attributes=True)
    service.repo.audit(
        fresh,
        "identity.policy_changed",
        "roles",
        role_code,
        before=before.model_dump(),
        after=result.model_dump(),
    )
    service.repo.commit()
    return result


class AssistedRecovery(MfaProof):
    confirmed_username: Username


@router.post("/recovery/{user_id}", response_model=IssuedAccount)
def recover_account(
    user_id: UUID,
    payload: AssistedRecovery,
    actor: UsersManager,
    service: AccessServiceDep,
) -> IssuedAccount:
    fresh = proof(service, actor, payload)
    service.require(fresh, "users.manage")
    credential = service.repo.db.get(MfaCredential, fresh.user.id)
    if (
        fresh.active_role_code != "admin"
        or fresh.user.id == user_id
        or not credential
        or not credential.enabled
    ):
        raise AccessError(
            "forbidden", "Obnovu provádí jiný správce s dvoufázovým ověřením."
        )
    user = service.repo.user(user_id, lock=True)
    if user.username != payload.confirmed_username:
        raise InvalidCredentialsException()
    return recover(service, user.id, fresh)
