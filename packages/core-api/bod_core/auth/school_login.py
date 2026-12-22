import base64
import hashlib
import secrets
from typing import Any
from urllib.parse import urlencode, urlsplit

import httpx
import jwt
from pydantic import Field
from sqlalchemy import select
from sqlmodel import col

from bod_core.access.service import AccessContext, AccessService
from bod_core.config import settings
from bod_core.domain.schemas import DomainRead
from bod_core.domain.service import require
from bod_core.exceptions import InvalidCredentialsException, LoginUnavailableException

from .methods import (
    LoginGrant,
    LoginTicket,
    account_stamp,
    bound_session,
    grant,
    public_origin,
    remember,
    take,
)
from .models import SchoolLogin
from .policy import check_method


class SchoolRedirect(DomainRead):
    url: str
    ticket: str


class SchoolCallback(LoginTicket):
    code: str = Field(min_length=1, max_length=8192, repr=False)
    state: str = Field(min_length=1, max_length=128, repr=False)


def enabled() -> bool:
    issuer = urlsplit(settings.oidc_issuer)
    return bool(
        issuer.scheme == "https"
        and issuer.hostname
        and not issuer.username
        and not issuer.query
        and not issuer.fragment
        and settings.oidc_client_id
    )


def endpoint(value: object) -> str:
    if isinstance(value, str):
        url = urlsplit(value)
        if (
            url.scheme == "https"
            and url.hostname
            and url.username is None
            and not url.fragment
        ):
            return value
    raise LoginUnavailableException()


def document(response: httpx.Response) -> dict[str, Any]:
    response.raise_for_status()
    data = response.json()
    if not isinstance(data, dict):
        raise LoginUnavailableException()
    return data


def begin(actor: AccessContext | None = None) -> SchoolRedirect:
    if not enabled():
        raise LoginUnavailableException()
    issuer = settings.oidc_issuer
    try:
        config = document(
            httpx.get(
                issuer.rstrip("/") + "/.well-known/openid-configuration", timeout=5
            )
        )
        if config["issuer"] != issuer:
            raise LoginUnavailableException()
        url = endpoint(config["authorization_endpoint"])
        token = endpoint(config["token_endpoint"])
        jwks = endpoint(config["jwks_uri"])
    except (ValueError, KeyError, httpx.HTTPError) as error:
        raise LoginUnavailableException() from error
    redirect = public_origin() + ("/app/settings/security" if actor else "/login")
    verifier = secrets.token_urlsafe(48)
    challenge = (
        base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
        .decode()
        .rstrip("=")
    )
    nonce = secrets.token_urlsafe(32)
    state = secrets.token_urlsafe(32)
    # state je ve verejne adrese, jednorazovy ticket zustane jen v puvodni zalozce
    ticket = remember(
        "oidc",
        {
            "issuer": issuer,
            "state": state,
            "nonce": nonce,
            "verifier": verifier,
            "redirect": redirect,
            "endpoint": token,
            "jwks": jwks,
            "session": str(actor.session.id) if actor else "",
            "stamp": account_stamp(actor.user) if actor else "",
        },
        ttl=300,
    )
    query = urlencode(
        {
            "client_id": settings.oidc_client_id,
            "redirect_uri": redirect,
            "response_type": "code",
            "scope": "openid",
            "state": state,
            "nonce": nonce,
            "code_challenge": challenge,
            "code_challenge_method": "S256",
            "prompt": "select_account",
        }
    )
    return SchoolRedirect(url=url + ("&" if "?" in url else "?") + query, ticket=ticket)


def subject(payload: SchoolCallback, linking: bool) -> tuple[str, dict[str, str]]:
    data = take("oidc", payload.ticket)
    if (
        not enabled()
        or data["issuer"] != settings.oidc_issuer
        or data["state"] != payload.state
        or bool(data["session"]) != linking
    ):
        raise InvalidCredentialsException()
    try:
        with httpx.Client(timeout=5) as client:
            token = document(
                client.post(
                    data["endpoint"],
                    data={
                        "grant_type": "authorization_code",
                        "code": payload.code,
                        "client_id": settings.oidc_client_id,
                        "redirect_uri": data["redirect"],
                        "code_verifier": data["verifier"],
                    },
                )
            )["id_token"]
            header = jwt.get_unverified_header(token)
            if header.get("alg") != "RS256":
                raise InvalidCredentialsException()
            keys = jwt.PyJWKSet.from_dict(document(client.get(data["jwks"])))
            candidates = [
                k
                for k in keys.keys
                if k.key_type == "RSA"
                and k.public_key_use in (None, "sig")
                and k.algorithm_name == "RS256"
                and (not header.get("kid") or k.key_id == header["kid"])
            ]
            if len(candidates) != 1:
                raise InvalidCredentialsException()
            claims = jwt.decode(
                token,
                candidates[0].key,
                algorithms=["RS256"],
                issuer=data["issuer"],
                audience=settings.oidc_client_id,
                options={"require": ["exp", "iat", "sub", "nonce"], "strict_aud": True},
            )
        if (
            claims["nonce"] != data["nonce"]
            or claims.get("azp", settings.oidc_client_id) != settings.oidc_client_id
        ):
            raise InvalidCredentialsException()
        sub = claims["sub"]
        if not isinstance(sub, str) or not 1 <= len(sub) <= 255:
            raise InvalidCredentialsException()
        return sub, data
    except (
        jwt.PyJWTError,
        ValueError,
        TypeError,
        KeyError,
        AttributeError,
        httpx.HTTPError,
        OverflowError,
    ) as error:
        raise InvalidCredentialsException() from error


def link(service: AccessService, actor: AccessContext, payload: SchoolCallback) -> None:
    sub, data = subject(payload, True)
    fresh = bound_session(service, actor, data)
    check_method(service.repo, fresh.user.id, "school")
    existing = service.repo.db.scalar(
        select(SchoolLogin).where(
            (col(SchoolLogin.user_id) == fresh.user.id)
            | (
                (col(SchoolLogin.issuer) == data["issuer"])
                & (col(SchoolLogin.subject) == sub)
            )
        )
    )
    require(not existing, "Tento účet je již propojený.")
    service.repo.add(
        SchoolLogin(user_id=fresh.user.id, issuer=data["issuer"], subject=sub)
    )
    service.repo.audit(fresh, "identity.school_linked", "users", str(fresh.user.id))
    service.repo.commit()


def login(service: AccessService, payload: SchoolCallback) -> LoginGrant:
    sub, data = subject(payload, False)
    record = service.repo.db.scalar(
        select(SchoolLogin).where(
            col(SchoolLogin.issuer) == data["issuer"], col(SchoolLogin.subject) == sub
        )
    )
    if not record:
        raise InvalidCredentialsException()
    return grant(
        service, service.repo.user(record.user_id, lock=True), "school", str(record.id)
    )
