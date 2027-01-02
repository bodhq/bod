from typing import TYPE_CHECKING
from uuid import UUID

from sqlalchemy import select
from sqlmodel import col

from bod_core.access.catalog import ADMIN_PERMISSIONS
from bod_core.config import settings
from bod_core.domain.schemas import DomainInput
from bod_core.exceptions import InvalidCredentialsException

from .models import LoginPolicy

if TYPE_CHECKING:
    from bod_core.access.repository import AccessRepository


class MethodPolicy(DomainInput):
    passkey: bool
    passkey_alone: bool
    email: bool
    school: bool
    device: bool

    def allows(self, method: str) -> bool:
        return {
            "passkey": self.passkey,
            "school": self.school,
            "email": self.email,
            "device": self.device,
        }.get(method, False)


class RolePolicy(MethodPolicy):
    revision: UUID | None


def role_policy(repo: "AccessRepository", code: str) -> RolePolicy:
    repo.role(code)
    row = repo.db.get(LoginPolicy, code, populate_existing=True)
    default = LoginPolicy(role_code=code)
    return RolePolicy.model_validate(
        row or default.model_copy(update={"revision": None}), from_attributes=True
    )


def effective(repo: "AccessRepository", roles: list[str]) -> MethodPolicy:
    # ucet s vice rolemi nesmi prechodem na jinou roli obejit prisnejsi pravidla
    rows = list(
        repo.db.scalars(
            select(LoginPolicy).where(col(LoginPolicy.role_code).in_(roles))
        )
    )
    policy = MethodPolicy(
        **{
            key: all(getattr(row, key) for row in rows)
            for key in MethodPolicy.model_fields
        }
    )
    if (
        not policy.passkey
        or settings.require_privileged_mfa
        and any(
            repo.permission_codes(role)
            & (ADMIN_PERMISSIONS | {"accounts.issue", "accounts.roles.assign"})
            for role in roles
        )
    ):
        policy.passkey_alone = False
    return policy


def check_method(repo: "AccessRepository", user_id: UUID, method: str) -> MethodPolicy:
    policy = effective(repo, repo.role_codes(user_id))
    if not policy.allows(method):
        raise InvalidCredentialsException()
    return policy
