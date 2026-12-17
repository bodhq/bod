import hashlib
import hmac
from uuid import UUID

import pyotp
from cryptography.fernet import Fernet, InvalidToken
from sqlalchemy import select
from sqlmodel import Session, col

from bod_core.config import settings
from bod_core.exceptions import AppException, ErrorCode
from bod_core.users.models import utcnow

from .models import MfaCredential


def cipher() -> Fernet:
    if settings.credential_encryption_key is None:
        raise AppException(
            503,
            ErrorCode.AUTH_LOGIN_UNAVAILABLE,
            "Šifrovací klíč identity není nakonfigurovaný.",
        )
    try:
        return Fernet(settings.credential_encryption_key.get_secret_value().encode())
    except (ValueError, TypeError) as error:
        raise AppException(
            503, ErrorCode.AUTH_LOGIN_UNAVAILABLE, "Šifrování identity není dostupné."
        ) from error


def verify_factor(
    session: Session, user_id: UUID, otp: str | None, recovery_code: str | None
) -> bool:
    credential = session.scalars(
        select(MfaCredential)
        .where(col(MfaCredential.user_id) == user_id)
        .with_for_update()
    ).first()
    if credential is None or not credential.enabled:
        return True
    if recovery_code:
        fingerprint = hashlib.sha256(recovery_code.encode()).hexdigest()
        found = next(
            (
                v
                for v in credential.recovery_hashes
                if hmac.compare_digest(v, fingerprint)
            ),
            None,
        )
        if found:
            credential.recovery_hashes = [
                v for v in credential.recovery_hashes if v != found
            ]
            session.add(credential)
            return True
        return False
    if otp is None:
        return False
    try:
        secret = cipher().decrypt(credential.encrypted_secret.encode()).decode()
    except InvalidToken as error:
        raise AppException(
            503, ErrorCode.AUTH_LOGIN_UNAVAILABLE, "Nelze načíst druhý faktor identity."
        ) from error
    totp = pyotp.TOTP(secret)
    counter = int(utcnow().timestamp()) // totp.interval
    for candidate in (counter - 1, counter, counter + 1):
        if candidate > credential.last_counter and hmac.compare_digest(
            totp.at(candidate * totp.interval), otp
        ):
            credential.last_counter = candidate
            session.add(credential)
            return True
    return False
