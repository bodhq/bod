import json
from datetime import datetime
from urllib.parse import urlsplit
from uuid import UUID

from pydantic import Field
from sqlalchemy import select
from sqlmodel import col
from webauthn import (
    base64url_to_bytes,
    generate_authentication_options,
    generate_registration_options,
    options_to_json,
    verify_authentication_response,
    verify_registration_response,
)
from webauthn.helpers import bytes_to_base64url
from webauthn.helpers.exceptions import WebAuthnException
from webauthn.helpers.structs import (
    AuthenticatorSelectionCriteria,
    PublicKeyCredentialDescriptor,
    ResidentKeyRequirement,
    UserVerificationRequirement,
)

from bod_core.access.service import AccessContext, AccessService
from bod_core.domain.schemas import DomainRead
from bod_core.domain.service import require
from bod_core.exceptions import InvalidCredentialsException
from bod_core.users.models import User

from .identity import MfaProof
from .methods import (
    LoginGrant,
    LoginTicket,
    account_stamp,
    bound_session,
    grant,
    proof,
    public_origin,
    remember,
    take,
)
from .models import Passkey
from .policy import check_method


class KeySummary(DomainRead):
    id: UUID
    name: str
    created_at: datetime
    last_used_at: datetime | None


class KeySetup(MfaProof):
    name: str = Field(min_length=1, max_length=80, pattern=r"^[^\r\n]+$")


class KeyChallenge(DomainRead):
    ticket: str
    options: str


class KeyResponse(LoginTicket):
    credential: str = Field(min_length=1, max_length=65536, repr=False)


def rp_id() -> str:
    return urlsplit(public_origin()).hostname or ""


def keys(service: AccessService, user: User) -> list[Passkey]:
    return list(
        service.repo.db.scalars(
            select(Passkey)
            .where(col(Passkey.user_id) == user.id)
            .order_by(col(Passkey.created_at))
        )
    )


def registration(
    service: AccessService, actor: AccessContext, payload: KeySetup
) -> KeyChallenge:
    fresh = proof(service, actor, payload)
    check_method(service.repo, fresh.user.id, "passkey")
    existing = keys(service, fresh.user)
    options = generate_registration_options(
        rp_id=rp_id(),
        rp_name="bod",
        user_id=fresh.user.id.bytes,
        user_name=fresh.user.username,
        authenticator_selection=AuthenticatorSelectionCriteria(
            resident_key=ResidentKeyRequirement.REQUIRED,
            require_resident_key=True,
            user_verification=UserVerificationRequirement.REQUIRED,
        ),
        exclude_credentials=[
            PublicKeyCredentialDescriptor(id=base64url_to_bytes(key.credential_id))
            for key in existing
            if key.rp_id == rp_id()
        ],
    )
    ticket = remember(
        "register",
        {
            "session": str(fresh.session.id),
            "stamp": account_stamp(fresh.user),
            "challenge": bytes_to_base64url(options.challenge),
            "name": payload.name.strip(),
        },
    )
    service.repo.commit()
    return KeyChallenge(ticket=ticket, options=options_to_json(options))


def register_key(
    service: AccessService, actor: AccessContext, payload: KeyResponse
) -> KeySummary:
    data = take("register", payload.ticket)
    fresh = bound_session(service, actor, data)
    check_method(service.repo, fresh.user.id, "passkey")
    try:
        verified = verify_registration_response(
            credential=payload.credential,
            expected_challenge=base64url_to_bytes(data["challenge"]),
            expected_rp_id=rp_id(),
            expected_origin=public_origin(),
            require_user_verification=True,
        )
    except (
        WebAuthnException,
        ValueError,
        TypeError,
        KeyError,
        AttributeError,
        IndexError,
        OverflowError,
    ) as error:
        raise InvalidCredentialsException() from error
    identity = bytes_to_base64url(verified.credential_id)
    require(
        not service.repo.db.scalar(
            select(Passkey).where(col(Passkey.credential_id) == identity)
        ),
        "Přístupový klíč je již zaregistrovaný.",
    )
    key = Passkey(
        user_id=fresh.user.id,
        credential_id=identity,
        name=data["name"],
        rp_id=rp_id(),
        public_key=verified.credential_public_key,
        sign_count=verified.sign_count,
    )
    service.repo.add(key)
    service.repo.audit(fresh, "identity.passkey_added", "users", str(fresh.user.id))
    result = KeySummary.model_validate(key)
    service.repo.commit()
    return result


def authentication() -> KeyChallenge:
    options = generate_authentication_options(
        rp_id=rp_id(), user_verification=UserVerificationRequirement.REQUIRED
    )
    ticket = remember("passkey", {"challenge": bytes_to_base64url(options.challenge)})
    return KeyChallenge(ticket=ticket, options=options_to_json(options))


def authenticate_key(service: AccessService, payload: KeyResponse) -> LoginGrant:
    data = take("passkey", payload.ticket)
    try:
        credential = json.loads(payload.credential)
        identity = credential["id"]
        handle = credential["response"]["userHandle"]
        if not isinstance(identity, str) or not isinstance(handle, str):
            raise InvalidCredentialsException()
        db = service.repo.db
        owner = db.scalar(
            select(col(Passkey.user_id)).where(col(Passkey.credential_id) == identity)
        )
        if not owner:
            raise InvalidCredentialsException()
        user = service.repo.user(owner, lock=True)
        key = db.scalar(
            select(Passkey)
            .where(
                col(Passkey.credential_id) == identity,
                col(Passkey.user_id) == owner,
                col(Passkey.rp_id) == rp_id(),
            )
            .with_for_update()
        )
        if not key or handle != bytes_to_base64url(user.id.bytes):
            raise InvalidCredentialsException()
        verified = verify_authentication_response(
            credential=credential,
            expected_challenge=base64url_to_bytes(data["challenge"]),
            expected_rp_id=rp_id(),
            expected_origin=public_origin(),
            require_user_verification=True,
            credential_public_key=key.public_key,
            credential_current_sign_count=key.sign_count,
        )
    except (
        WebAuthnException,
        ValueError,
        TypeError,
        KeyError,
        AttributeError,
        IndexError,
        OverflowError,
    ) as error:
        raise InvalidCredentialsException() from error
    if bytes_to_base64url(verified.credential_id) != key.credential_id:
        raise InvalidCredentialsException()
    key.sign_count = verified.new_sign_count
    return grant(service, user, "passkey", str(key.id))
