import hashlib
import json
import secrets
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Annotated
from urllib.parse import urlsplit

from fastapi import Request
from pydantic import Field
from redis.exceptions import RedisError

from bod_core.access.service import AccessContext, AccessService
from bod_core.config import settings
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.exceptions import (
    AccountLockedException,
    InvalidCredentialsException,
    LoginUnavailableException,
)
from bod_core.redis import get_redis_client
from bod_core.security import verify_password
from bod_core.users.models import User

from .identity import MfaProof
from .mfa import verify_factor
from .models import MfaCredential
from .policy import check_method
from .rate_limit import LoginRateLimitExceeded, LoginRateLimitUnavailable

Ticket = Annotated[str, Field(pattern=r"^[a-zA-Z0-9_-]{43}$", repr=False)]


class LoginGrant(DomainRead):
    ticket: str
    factor_required: bool


class LoginTicket(DomainInput):
    ticket: Ticket


class FinishLogin(LoginTicket):
    otp: str | None = Field(default=None, pattern=r"^[0-9]{6}$", repr=False)
    recovery_code: str | None = Field(
        default=None, min_length=16, max_length=100, repr=False
    )


def public_origin() -> str:
    origin = next(iter(settings.allowed_origins), "")
    parsed = urlsplit(origin)
    if (
        not parsed.hostname
        or origin != f"{parsed.scheme}://{parsed.netloc}"
        or parsed.username is not None
        or not (
            parsed.scheme == "https"
            or (parsed.scheme == "http" and parsed.hostname == "localhost")
        )
    ):
        raise LoginUnavailableException()
    return origin


def ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


@contextmanager
def available() -> Iterator[None]:
    try:
        yield
    except (RedisError, LoginRateLimitUnavailable) as error:
        raise LoginUnavailableException() from error
    except LoginRateLimitExceeded as error:
        raise AccountLockedException() from error


def throttle(action: str, identity: str, limit: int, ttl: int = 300) -> None:
    key = f"auth:methods:rate:{action}:{digest(identity)}"
    with available(), get_redis_client().pipeline() as pipeline:
        pipeline.incr(key)
        pipeline.expire(key, ttl, nx=True)
        if int(pipeline.execute()[0]) > limit:
            raise AccountLockedException()


def _state_key(purpose: str, ticket: str) -> str:
    return f"auth:methods:{purpose}:{digest(ticket)}"


# stav ma oddeleny prostor podle ucelu. GETDEL nepripusti dve pouziti
# ani pri soubehu vice procesu api.
def remember(
    purpose: str, data: dict[str, str], ttl: int = 180, key: str | None = None
) -> str:
    ticket = key or secrets.token_urlsafe(32)
    with available():
        if not get_redis_client().set(
            _state_key(purpose, ticket),
            json.dumps(data),
            ex=ttl,
            nx=True,
        ):
            raise LoginUnavailableException()
    return ticket


def device_approved(ticket: str) -> bool:
    # pouze puvodni prohlizec ma ticket. kontrola stavu nesmi spotrebovat schvaleni.
    key = _state_key("approved", digest(ticket))
    with available():
        return get_redis_client().get(key) is not None


def take(purpose: str, ticket: str) -> dict[str, str]:
    with available():
        value = get_redis_client().getdel(_state_key(purpose, ticket))
    if not isinstance(value, str):
        raise InvalidCredentialsException()
    result: dict[str, str] = json.loads(value)
    return result


def eligible(user: User) -> bool:
    return (
        user.is_active and not user.activation_pending and not user.must_change_password
    )


def account_stamp(user: User) -> str:
    return digest(
        f"{user.id}:{user.person_id}:{user.hashed_password}:{user.updated_at.isoformat()}"
    )


def proof(
    service: AccessService, actor: AccessContext, payload: MfaProof
) -> AccessContext:
    throttle("proof", str(actor.user.id), 10)
    fresh = service.manage(actor, "profile.self.update")
    user = service.repo.user(fresh.user.id, lock=True)
    if (
        not eligible(user)
        or not verify_password(payload.password, user.hashed_password)
        or not verify_factor(
            service.repo.db, user.id, payload.otp, payload.recovery_code
        )
    ):
        raise InvalidCredentialsException()
    return fresh


def grant(
    service: AccessService, user: User, method: str, reference: str
) -> LoginGrant:
    if not eligible(user):
        raise InvalidCredentialsException()
    policy = check_method(service.repo, user.id, method)
    factor = service.repo.db.get(MfaCredential, user.id)
    data = {
        "user": str(user.id),
        "stamp": account_stamp(user),
        "method": method,
        "reference": reference,
    }
    ticket = remember("login", data)
    service.repo.commit()
    return LoginGrant(
        ticket=ticket,
        factor_required=method != "device"
        and not (method == "passkey" and policy.passkey_alone)
        and bool(factor and factor.enabled),
    )


def bound_session(
    service: AccessService, actor: AccessContext, data: dict[str, str]
) -> AccessContext:
    fresh = service.manage(actor, "profile.self.update")
    if data["session"] != str(fresh.session.id) or data["stamp"] != account_stamp(
        fresh.user
    ):
        raise InvalidCredentialsException()
    return fresh
