from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import EmailStr, Field

from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.operations.schemas import IdempotentCommand, RevisionCommand


class PersonFields(DomainInput):
    first_name: str = Field(min_length=1, max_length=150)
    last_name: str = Field(min_length=1, max_length=150)
    display_name: str | None = Field(default=None, max_length=150)
    gender: Literal["female", "male", "other"] | None = None
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=32)


class PersonCreate(PersonFields, IdempotentCommand):
    record_code: str | None = Field(
        default=None, pattern=r"^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,63}$"
    )


class PersonUpdate(PersonFields, RevisionCommand):
    legacy_default_fields = frozenset({"reason"})
    reason: str | None = Field(default=None, min_length=1, max_length=1000)


class PersonRead(DomainRead):
    id: UUID
    record_code: str
    first_name: str | None
    last_name: str | None
    display_name: str | None
    gender: str | None
    email: str | None
    phone: str | None
    is_active: bool
    redirected_to_id: UUID | None
    created_at: datetime
    updated_at: datetime
    account_id: UUID | None = None
    revision: str
