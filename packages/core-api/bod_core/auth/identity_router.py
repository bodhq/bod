import hashlib
import hmac
import json
import secrets
import smtplib
import ssl
from datetime import timedelta
from email.message import EmailMessage
from uuid import UUID

import pyotp
from bod_core.access.dependencies import AccessServiceDep
from bod_core.access.repository import AccessError, AccessRepository
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.config import settings
from bod_core.domain.repository import DomainRepository
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.services import authorize, instant, require
from bod_core.exceptions import (
    AppException,
    ErrorCode,
    ErrorResponse,
    InvalidCredentialsException,
)
from bod_core.security import get_password_hash, verify_password
from bod_core.users.models import User, utcnow
from fastapi import APIRouter, Depends, Request
from pydantic import EmailStr, Field
from sqlalchemy import func, select
from sqlmodel import col

from .mfa import cipher, verify_factor
from .models import IdentityDelivery, IdentityRateBucket, IdentityToken, MfaCredential

router = APIRouter(
    prefix="/auth",
    tags=["identity lifecycle"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


def rate_limit(repo: DomainRepository, key: str, maximum: int) -> None:
    fingerprint = hashlib.sha256(key.encode()).hexdigest()
    rows = repo.rows("identity_rate_buckets", key=fingerprint)
    bucket = (
        repo.entity(IdentityRateBucket, {"key": fingerprint})
        if rows
        else IdentityRateBucket(
            key=fingerprint, expires_at=utcnow() + timedelta(hours=1)
        )
    )
    if instant(bucket.expires_at) <= utcnow():
        bucket.attempts = 0
        bucket.expires_at = utcnow() + timedelta(hours=1)
    if bucket.attempts >= maximum:
        repo.commit()
        raise AppException(
            429,
            ErrorCode.AUTH_ACCOUNT_LOCKED,
            "Počet pokusů byl překročen. Zkus to později.",
        )
    bucket.attempts += 1
    repo.add(bucket)
    repo.flush()


def mail_available() -> None:
    cipher()
    if not settings.smtp_host or not settings.smtp_sender:
        raise AppException(
            503,
            ErrorCode.AUTH_LOGIN_UNAVAILABLE,
            "Doručování ověřovacích zpráv není nakonfigurované.",
        )


def deliver(address: str, purpose: str, raw_token: str) -> None:
    mail_available()
    message = EmailMessage()
    message["From"] = settings.smtp_sender
    message["To"] = address
    message["Subject"] = (
        "bod: obnova přístupu"
        if purpose == "password_reset"
        else "bod: ověření e-mailu"
    )
    message.set_content(
        "Jednorázový ověřovací token pro bod:\n\n"
        + raw_token
        + "\n\nPlatnost je 15 minut. Pokud jsi o token nežádal/a, zprávu ignoruj."
    )
    try:
        with smtplib.SMTP(
            settings.smtp_host or "", settings.smtp_port, timeout=10
        ) as smtp:
            smtp.starttls(context=ssl.create_default_context())
            if settings.smtp_username:
                smtp.login(
                    settings.smtp_username,
                    settings.smtp_password.get_secret_value()
                    if settings.smtp_password
                    else "",
                )
            smtp.send_message(message)
    except (OSError, smtplib.SMTPException) as error:
        raise AppException(
            503,
            ErrorCode.AUTH_LOGIN_UNAVAILABLE,
            "Ověřovací zprávu se nepodařilo doručit.",
        ) from error


def issue(repo: DomainRepository, user: User, purpose: str) -> str:
    now = utcnow()
    for previous in repo.rows("identity_tokens", user_id=user.id, purpose=purpose):
        if previous["consumed_at"] is None:
            entity = repo.entity(IdentityToken, {"id": previous["id"]})
            entity.consumed_at = now
            repo.add(entity)
    token = secrets.token_urlsafe(32)
    entity = IdentityToken(
        user_id=user.id,
        purpose=purpose,
        address=user.email or "",
        token_hash=hashlib.sha256(token.encode()).hexdigest(),
        expires_at=now + timedelta(minutes=15),
    )
    repo.add(entity)
    repo.flush()
    raw_token = str(entity.id) + "." + token
    repo.add(
        IdentityDelivery(
            token_id=entity.id,
            encrypted_payload=cipher()
            .encrypt(
                json.dumps(
                    {"address": entity.address, "purpose": purpose, "token": raw_token}
                ).encode()
            )
            .decode(),
        )
    )
    repo.flush()
    return raw_token


class RequestReset(DomainInput):
    email: EmailStr


class Accepted(DomainRead):
    status: str = "accepted"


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


class TokenInput(DomainInput):
    token: str = Field(
        min_length=50, max_length=200, repr=False, json_schema_extra={"writeOnly": True}
    )


def consume(repo: DomainRepository, raw: str, purpose: str) -> IdentityToken:
    try:
        identity, secret = raw.split(".", 1)
        token = repo.entity(IdentityToken, {"id": UUID(identity)})
    except (ValueError, AccessError) as error:
        raise InvalidCredentialsException() from error
    if (
        token.purpose != purpose
        or token.consumed_at is not None
        or token.failed_attempts >= 5
        or instant(token.expires_at) <= utcnow()
    ):
        raise InvalidCredentialsException()
    if not hmac.compare_digest(
        hashlib.sha256(secret.encode()).hexdigest(), token.token_hash
    ):
        token.failed_attempts += 1
        repo.add(token)
        repo.commit()
        raise InvalidCredentialsException()
    token.consumed_at = utcnow()
    repo.add(token)
    return token


class CompleteReset(TokenInput):
    new_password: str = Field(
        min_length=12,
        max_length=128,
        pattern=r"\S",
        repr=False,
        json_schema_extra={"format": "password", "writeOnly": True},
    )
    otp: str | None = Field(default=None, pattern=r"^\d{6}$", repr=False)
    recovery_code: str | None = Field(
        default=None, min_length=16, max_length=100, repr=False
    )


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


class MfaProof(DomainInput):
    password: str = Field(
        min_length=1,
        max_length=1024,
        repr=False,
        json_schema_extra={"format": "password", "writeOnly": True},
    )
    otp: str | None = Field(default=None, pattern=r"^\d{6}$", repr=False)
    recovery_code: str | None = Field(
        default=None, min_length=16, max_length=100, repr=False
    )


class MfaEnrollment(DomainRead):
    provisioning_uri: str


@router.post("/mfa/enroll", response_model=MfaEnrollment)
def enroll(
    payload: MfaProof, actor: CurrentContextDep, service: AccessServiceDep
) -> MfaEnrollment:
    fresh = service.manage(actor, "profile.self.update")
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


class RecoveryCodes(DomainRead):
    codes: list[str]


@router.post("/mfa/confirm", response_model=RecoveryCodes)
def confirm_mfa(
    payload: MfaProof, actor: CurrentContextDep, service: AccessServiceDep
) -> RecoveryCodes:
    fresh = service.manage(actor, "profile.self.update")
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


class MfaStatus(DomainRead):
    enabled: bool
    remaining_recovery_codes: int


@router.get("/mfa", response_model=MfaStatus)
def mfa_status(actor: CurrentContextDep, service: AccessServiceDep) -> MfaStatus:
    fresh = service.manage(actor, "profile.self.read")
    rows = DomainRepository(service.repo.db).rows(
        "mfa_credentials", user_id=fresh.user.id
    )
    return MfaStatus(
        enabled=bool(rows and rows[0]["enabled"]),
        remaining_recovery_codes=len(rows[0]["recovery_hashes"]) if rows else 0,
    )
