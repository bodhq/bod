import hashlib
import hmac
import json
import secrets
import smtplib
import ssl
from datetime import timedelta
from email.message import EmailMessage
from uuid import UUID

from pydantic import EmailStr, Field
from sqlalchemy import update

from bod_core.access.repository import AccessError
from bod_core.config import settings
from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import instant
from bod_core.exceptions import AppException, ErrorCode, InvalidCredentialsException
from bod_core.modules import batch_hook_results
from bod_core.users.models import User, utcnow

from .mfa import cipher
from .models import IdentityDelivery, IdentityRateBucket, IdentityToken
from .reset_email import compose_reset_email

CODE_VALIDITY_MINUTES = 15
MAX_TOKEN_FAILURES = 5


def rate_limit(repo: DomainRepository, key: str, maximum: int) -> IdentityRateBucket:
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
    return bucket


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
    if purpose == "email_login":
        from .methods import public_origin

        message["Subject"] = "bod: přihlášení ke školnímu účtu"
        message.set_content(
            "Otevřete odkaz v prohlížeči, ve kterém jste o přihlášení požádali.\n\n"
            f"{public_origin()}/login#email-login={raw_token}\n\n"
            f"Odkaz platí {CODE_VALIDITY_MINUTES} minut a lze ho použít jen jednou. "
            "Pokud jste o přihlášení nežádali, zprávu ignorujte."
        )
    elif purpose == "password_reset":
        compose_reset_email(message, raw_token, CODE_VALIDITY_MINUTES)
    else:
        message["Subject"] = (
            "bod: aktivace účtu"
            if purpose == "account_activation"
            else "bod: ověření e-mailu"
        )
        message.set_content(
            f"Jednorázový ověřovací token pro bod:\n\n{raw_token}\n\n"
            f"Platnost je {CODE_VALIDITY_MINUTES} minut. "
            "Pokud jsi o token nežádal/a, zprávu ignoruj."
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


def issue(
    repo: DomainRepository,
    user: User,
    purpose: str,
    *,
    delivery_method: str = "email",
    issued_by: UUID | None = None,
) -> str:
    token, delivery, raw = _prepare(user, purpose, delivery_method, issued_by)
    store_issued(repo, [(token, delivery)])
    return raw


def issue_activation(
    user: User, *, delivery_method: str, issued_by: UUID
) -> tuple[IdentityToken, IdentityDelivery]:
    """Only the delivery service needs the plaintext activation code."""
    token, delivery, _ = _prepare(
        user, "account_activation", delivery_method, issued_by
    )
    return token, delivery


def store_issued(
    repo: DomainRepository, issued: list[tuple[IdentityToken, IdentityDelivery]]
) -> None:
    """Replace codes of one purpose for distinct users in a single transaction."""
    if not issued:
        return
    purpose = issued[0][0].purpose
    users = {token.user_id for token, _ in issued}
    if len(users) != len(issued) or any(t.purpose != purpose for t, _ in issued):
        raise ValueError("Invalid token batch")
    now = utcnow()
    tokens = repo.table("identity_tokens")
    repo.db.execute(
        update(tokens)
        .where(
            tokens.c.user_id.in_(users),
            tokens.c.purpose == purpose,
            tokens.c.consumed_at.is_(None),
        )
        .values(
            consumed_at=now,
            **({"revoked_at": now} if purpose == "account_activation" else {}),
        )
    )
    repo.db.add_all([token for token, _ in issued])
    repo.flush()
    repo.db.add_all([delivery for _, delivery in issued])
    repo.flush()


def _prepare(
    user: User, purpose: str, delivery_method: str, issued_by: UUID | None
) -> tuple[IdentityToken, IdentityDelivery, str]:
    now = utcnow()
    token = secrets.token_urlsafe(32)
    entity = IdentityToken(
        user_id=user.id,
        purpose=purpose,
        issued_by=issued_by,
        delivery_method=delivery_method,
        address=user.email or "",
        token_hash=hashlib.sha256(token.encode()).hexdigest(),
        expires_at=now + timedelta(minutes=CODE_VALIDITY_MINUTES),
    )
    raw_token = str(entity.id) + "." + token
    delivery = IdentityDelivery(
        token_id=entity.id,
        status="handoff" if delivery_method == "handoff" else "pending",
        encrypted_payload=cipher()
        .encrypt(
            json.dumps(
                {"address": entity.address, "purpose": purpose, "token": raw_token}
            ).encode()
        )
        .decode(),
    )
    return entity, delivery, raw_token


class RequestReset(DomainInput):
    email: EmailStr


class Accepted(DomainRead):
    status: str = "accepted"


class TokenInput(DomainInput):
    token: str = Field(
        min_length=50, max_length=200, repr=False, json_schema_extra={"writeOnly": True}
    )


def activation_allowed(repo: DomainRepository, user: User, address: str) -> bool:
    """Check current identity links before disclosing or accepting a code."""
    identity = user.person_id
    if (
        identity is None
        or user.is_active
        or not user.must_change_password
        or not user.activation_pending
        or user.email != (address or None)
    ):
        return False
    people = repo.rows("persons", id=identity)
    if (
        not people
        or not people[0]["is_active"]
        or people[0]["redirected_to_id"] is not None
    ):
        return False
    conflicts = batch_hook_results("people.identity_conflict", repo, {identity})
    return not any(conflicts[identity])


def token_available(token: IdentityToken) -> bool:
    return (
        token.revoked_at is None
        and token.consumed_at is None
        and token.failed_attempts < MAX_TOKEN_FAILURES
        and instant(token.expires_at) > utcnow()
    )


def consume(repo: DomainRepository, raw: str, purpose: str) -> IdentityToken:
    try:
        identity, secret = raw.split(".", 1)
        token = repo.entity(IdentityToken, {"id": UUID(identity)})
    except (ValueError, AccessError) as error:
        raise InvalidCredentialsException() from error
    if token.purpose != purpose or not token_available(token):
        raise InvalidCredentialsException()
    if not hmac.compare_digest(
        hashlib.sha256(secret.encode()).hexdigest(), token.token_hash
    ):
        token.failed_attempts += 1
        if (
            purpose == "account_activation"
            and token.failed_attempts >= MAX_TOKEN_FAILURES
        ):
            token.revoked_at = token.consumed_at = utcnow()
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


class RecoveryCodes(DomainRead):
    codes: list[str]


class MfaStatus(DomainRead):
    enabled: bool
    remaining_recovery_codes: int
