import hashlib
import hmac
import secrets
from datetime import timedelta

import pyotp
from fastapi import Request
from sqlalchemy import func, select
from sqlmodel import col

from bod_core.access.dependencies import AccessServiceDep
from bod_core.access.repository import AccessRepository
from bod_core.access.service import AccessContext, AccessService
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.repository import DomainRepository
from bod_core.domain.router import domain_router
from bod_core.domain.service import authorize, instant, require
from bod_core.exceptions import ErrorResponse, InvalidCredentialsException
from bod_core.security import get_password_hash, verify_password
from bod_core.users.models import User, utcnow

from ..identity import (
    Accepted,
    CompleteReset,
    MfaEnrollment,
    MfaProof,
    MfaStatus,
    RecoveryCodes,
    RequestReset,
    TokenInput,
    consume,
    issue,
    mail_available,
    rate_limit,
)
from ..mfa import cipher, verify_factor
from ..models import MfaCredential

router = domain_router("/auth", "identity lifecycle")


@router.post(
    "/password-reset/requests",
    response_model=Accepted,
    status_code=202,
    responses={429: {"model": ErrorResponse}},
)
def request_reset(
    payload: RequestReset, request: Request, session: SessionDep
) -> Accepted:
    mail_available()
    access = AccessRepository(session)
    access.lock_management()
    repo = DomainRepository(session)
    rate_limit(
        repo, "reset-ip:" + (request.client.host if request.client else "unknown"), 20
    )
    rate_limit(repo, "reset-email:" + str(payload.email).casefold(), 3)
    users = session.scalars(
        select(User).where(
            func.lower(col(User.email)) == str(payload.email).casefold(),
            col(User.is_active).is_(True),
        )
    ).all()
    user = (
        users[0] if len(users) == 1 and users[0].email_verified_at is not None else None
    )
    if user:
        issue(repo, user, "password_reset")
        access.audit(None, "identity.password_reset_requested", "users", str(user.id))
    repo.commit()
    return Accepted()


@router.post("/password-reset/complete", status_code=204)
def complete_reset(
    payload: CompleteReset, request: Request, session: SessionDep
) -> None:
    access = AccessRepository(session)
    access.lock_management()
    repo = DomainRepository(session)
    rate_limit(
        repo,
        "reset-complete-ip:" + (request.client.host if request.client else "unknown"),
        30,
    )
    try:
        token = consume(repo, payload.token, "password_reset")
    except InvalidCredentialsException:
        repo.commit()
        raise
    user = access.user(token.user_id, lock=True)
    if (
        not user.is_active
        or user.email != token.address
        or user.email_verified_at is None
        or not verify_factor(session, user.id, payload.otp, payload.recovery_code)
    ):
        repo.commit()
        raise InvalidCredentialsException()
    user.hashed_password = get_password_hash(payload.new_password)
    user.must_change_password = False
    user.updated_at = utcnow()
    access.revoke_sessions(user.id)
    access.audit(None, "identity.password_recovered", "users", str(user.id))
    repo.commit()


@router.post("/contact-verification/requests", response_model=Accepted, status_code=202)
def request_verification(
    actor: CurrentContextDep, service: AccessServiceDep
) -> Accepted:
    mail_available()
    fresh = service.manage(actor, "profile.self.update")
    user = service.repo.user(fresh.user.id, lock=True)
    require(user.email is not None, "Nejdřív ulož e-mail v profilu.")
    repo = DomainRepository(service.repo.db)
    rate_limit(repo, "verify-user:" + str(user.id), 3)
    issue(repo, user, "email_verification")
    service.repo.audit(
        fresh, "identity.contact_verification_requested", "users", str(user.id)
    )
    service.repo.commit()
    return Accepted()


@router.post("/contact-verification/complete", status_code=204)
def verify_contact(
    payload: TokenInput, actor: CurrentContextDep, service: AccessServiceDep
) -> None:
    fresh = service.manage(actor, "profile.self.update")
    repo = DomainRepository(service.repo.db)
    token = consume(repo, payload.token, "email_verification")
    user = service.repo.user(fresh.user.id, lock=True)
    authorize(
        token.user_id == user.id and token.address == user.email,
        "Token patří jinému účtu nebo starší adrese.",
    )
    user.email_verified_at = utcnow()
    user.updated_at = utcnow()
    service.repo.audit(fresh, "identity.contact_verified", "users", str(user.id))
    service.repo.commit()


def setup_actor(
    service: AccessService, actor: AccessContext, *, read_only: bool = False
) -> AccessContext:
    # Výjimka platí jen při vynuceném zápisu, po kontrole aktuální relace pod zámkem.
    fresh = service.refresh_actor(actor)
    if fresh.user.must_change_password or not fresh.mfa_setup_required:
        service.require(
            fresh, "profile.self.read" if read_only else "profile.self.update"
        )
    return fresh


@router.post("/mfa/enroll", response_model=MfaEnrollment)
def enroll(
    payload: MfaProof, actor: CurrentContextDep, service: AccessServiceDep
) -> MfaEnrollment:
    fresh = setup_actor(service, actor)
    user = service.repo.user(fresh.user.id, lock=True)
    repo = DomainRepository(service.repo.db)
    rate_limit(repo, "mfa-proof:" + str(user.id), 10)
    if not verify_password(payload.password, user.hashed_password):
        repo.commit()
        raise InvalidCredentialsException()
    rows = repo.rows("mfa_credentials", user_id=user.id)
    require(not rows or not rows[0]["enabled"], "Druhý faktor je již aktivní.")
    secret = pyotp.random_base32()
    encrypted_secret = cipher().encrypt(secret.encode()).decode()
    credential = (
        repo.entity(MfaCredential, {"user_id": user.id})
        if rows
        else MfaCredential(user_id=user.id, encrypted_secret=encrypted_secret)
    )
    credential.encrypted_secret = encrypted_secret
    credential.last_counter = -1
    credential.created_at = utcnow()
    repo.add(credential)
    service.repo.audit(fresh, "identity.mfa_enrollment_started", "users", str(user.id))
    repo.commit()
    return MfaEnrollment(
        provisioning_uri=pyotp.TOTP(secret).provisioning_uri(
            name=user.username, issuer_name="bod"
        )
    )


@router.post("/mfa/confirm", response_model=RecoveryCodes)
def confirm_mfa(
    payload: MfaProof, actor: CurrentContextDep, service: AccessServiceDep
) -> RecoveryCodes:
    fresh = setup_actor(service, actor)
    user = service.repo.user(fresh.user.id, lock=True)
    repo = DomainRepository(service.repo.db)
    rate_limit(repo, "mfa-proof:" + str(user.id), 10)
    if not verify_password(payload.password, user.hashed_password):
        repo.commit()
        raise InvalidCredentialsException()
    rate_limit(repo, "mfa-confirm:" + str(user.id), 10)
    credential = repo.entity(MfaCredential, {"user_id": user.id})
    require(not credential.enabled, "Druhý faktor je již aktivní.")
    require(
        instant(credential.created_at) > utcnow() - timedelta(minutes=15),
        "Platnost nastavení druhého faktoru vypršela.",
    )
    secret = cipher().decrypt(credential.encrypted_secret.encode()).decode()
    if not payload.otp or not pyotp.TOTP(secret).verify(payload.otp, valid_window=1):
        repo.commit()
        raise InvalidCredentialsException()
    codes = [secrets.token_urlsafe(24) for _ in range(10)]
    credential.enabled = True
    credential.enabled_at = utcnow()
    counter = int(utcnow().timestamp()) // 30
    credential.last_counter = next(
        candidate
        for candidate in (counter - 1, counter, counter + 1)
        if hmac.compare_digest(pyotp.TOTP(secret).at(candidate * 30), payload.otp or "")
    )
    credential.recovery_hashes = [
        hashlib.sha256(code.encode()).hexdigest() for code in codes
    ]
    repo.add(credential)
    service.repo.revoke_sessions(user.id)
    service.repo.audit(fresh, "identity.mfa_enabled", "users", str(user.id))
    repo.commit()
    return RecoveryCodes(codes=codes)


@router.post("/mfa/recovery-codes", response_model=RecoveryCodes)
def rotate_recovery_codes(
    payload: MfaProof, actor: CurrentContextDep, service: AccessServiceDep
) -> RecoveryCodes:
    fresh = service.manage(actor, "profile.self.update")
    user = service.repo.user(fresh.user.id, lock=True)
    repo = DomainRepository(service.repo.db)
    rate_limit(repo, "mfa-proof:" + str(user.id), 10)
    credential = repo.entity(MfaCredential, {"user_id": user.id})
    require(credential.enabled, "Nejdřív aktivuj druhý faktor.")
    if not verify_password(payload.password, user.hashed_password) or not verify_factor(
        service.repo.db, user.id, payload.otp, payload.recovery_code
    ):
        repo.commit()
        raise InvalidCredentialsException()
    codes = [secrets.token_urlsafe(24) for _ in range(10)]
    credential.recovery_hashes = [
        hashlib.sha256(code.encode()).hexdigest() for code in codes
    ]
    repo.add(credential)
    service.repo.audit(
        fresh, "identity.mfa_recovery_codes_rotated", "users", str(user.id)
    )
    repo.commit()
    return RecoveryCodes(codes=codes)


@router.post("/mfa/disable", status_code=204)
def disable(
    payload: MfaProof, actor: CurrentContextDep, service: AccessServiceDep
) -> None:
    fresh = service.manage(actor, "profile.self.update")
    user = service.repo.user(fresh.user.id, lock=True)
    repo = DomainRepository(service.repo.db)
    rate_limit(repo, "mfa-disable:" + str(user.id), 10)
    if not verify_password(payload.password, user.hashed_password) or not verify_factor(
        service.repo.db, user.id, payload.otp, payload.recovery_code
    ):
        repo.commit()
        raise InvalidCredentialsException()
    credential = repo.entity(MfaCredential, {"user_id": user.id})
    repo.remove(credential)
    service.repo.revoke_sessions(user.id)
    service.repo.audit(fresh, "identity.mfa_disabled", "users", str(user.id))
    repo.commit()


@router.get("/mfa", response_model=MfaStatus)
def mfa_status(actor: CurrentContextDep, service: AccessServiceDep) -> MfaStatus:
    fresh = setup_actor(service, actor, read_only=True)
    rows = DomainRepository(service.repo.db).rows(
        "mfa_credentials", user_id=fresh.user.id
    )
    return MfaStatus(
        enabled=bool(rows and rows[0]["enabled"]),
        remaining_recovery_codes=len(rows[0]["recovery_hashes"]) if rows else 0,
    )


@router.post("/activation/complete", status_code=204)
def activate_account(
    payload: CompleteReset, request: Request, session: SessionDep
) -> None:
    access = AccessRepository(session)
    access.lock_management()
    repo = DomainRepository(session)
    bucket = rate_limit(
        repo,
        "activation-ip:" + (request.client.host if request.client else "unknown"),
        30,
    )
    try:
        token = consume(repo, payload.token, "account_activation")
    except InvalidCredentialsException:
        repo.commit()
        raise
    user = access.user(token.user_id, lock=True)
    if (
        user.is_active
        or not user.must_change_password
        or not user.activation_pending
        or user.email != (token.address or None)
    ):
        repo.rollback()
        raise InvalidCredentialsException()
    user.hashed_password = get_password_hash(payload.new_password)
    user.must_change_password = False
    # Úspěšné aktivace celé třídy ze školní sítě nevyčerpají limit chyb.
    bucket.attempts -= 1
    user.activation_pending = False
    user.is_active = True
    user.updated_at = utcnow()
    if token.delivery_method == "email" and user.email:
        user.email_verified_at = utcnow()
    repo.add(user)
    repo.flush()
    access.audit(None, "identity.account_activated", "users", str(user.id))
    repo.commit()
