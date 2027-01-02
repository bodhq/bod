from datetime import datetime
from typing import Any, ClassVar
from uuid import UUID, uuid4

from sqlalchemy import (
    BigInteger,
    Column,
    DateTime,
    ForeignKeyConstraint,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlmodel import Field, SQLModel

from bod_core.users.models import utcnow


class AuthSession(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "auth_sessions"
    __table_args__ = (
        ForeignKeyConstraint(
            ["user_id", "active_role_code"],
            ["user_roles.user_id", "user_roles.role_code"],
            name="fk_auth_session_active_role",
        ),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    user_id: UUID = Field(foreign_key="users.id", ondelete="CASCADE", index=True)
    token_hash: str = Field(unique=True, max_length=64)
    login_method: str = Field(
        default="password",
        max_length=16,
        sa_column_kwargs={"server_default": "password"},
    )
    active_role_code: str | None = Field(default=None, max_length=64)
    ip_address: str | None = Field(default=None, max_length=45)
    user_agent: str | None = Field(default=None, max_length=512)
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
    last_seen_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
    expires_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False, index=True)
    )


class IdentityToken(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "identity_tokens"
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    user_id: UUID = Field(foreign_key="users.id", index=True)
    purpose: str = Field(max_length=32)
    issued_by: UUID | None = Field(default=None, foreign_key="users.id")
    delivery_method: str = Field(default="email", max_length=16)
    revoked_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )
    address: str = Field(max_length=254)
    token_hash: str = Field(max_length=64)
    expires_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False)
    )
    consumed_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )
    failed_attempts: int = 0
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class IdentityRateBucket(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "identity_rate_buckets"
    key: str = Field(primary_key=True, max_length=64)
    attempts: int = 0
    expires_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False)
    )


class MfaCredential(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "mfa_credentials"
    user_id: UUID = Field(primary_key=True, foreign_key="users.id")
    encrypted_secret: str
    enabled: bool = False
    last_counter: int = -1
    recovery_hashes: list[str] = Field(
        default_factory=list, sa_column=Column(JSONB, nullable=False)
    )
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
    enabled_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )


class IdentityDelivery(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "identity_deliveries"
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    token_id: UUID = Field(foreign_key="identity_tokens.id", unique=True)
    encrypted_payload: str
    status: str = "pending"
    attempts: int = 0
    available_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
    claimed_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True))
    )
    finished_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True))
    )


class Passkey(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "auth_passkeys"
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    user_id: UUID = Field(foreign_key="users.id", ondelete="CASCADE", index=True)
    name: str = Field(max_length=80)
    credential_id: str = Field(unique=True, max_length=1400)
    public_key: bytes
    sign_count: int = Field(sa_type=BigInteger)
    rp_id: str
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
    last_used_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True))
    )


class SchoolLogin(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "auth_school_logins"
    __table_args__ = (UniqueConstraint("issuer", "subject"),)
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    user_id: UUID = Field(foreign_key="users.id", ondelete="CASCADE", unique=True)
    issuer: str = Field(max_length=512)
    subject: str = Field(max_length=255)


class LoginPolicy(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "auth_login_policies"
    role_code: str = Field(
        primary_key=True, foreign_key="roles.code", ondelete="CASCADE"
    )
    revision: UUID = Field(default_factory=uuid4)
    passkey: bool = True
    passkey_alone: bool = True
    email: bool = True
    school: bool = True
    device: bool = True


class LoginHistory(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "auth_login_history"
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    user_id: UUID = Field(foreign_key="users.id", ondelete="CASCADE", index=True)
    method: str = Field(max_length=16)
    device_hash: str = Field(max_length=64)
    new_device: bool
    user_agent: str | None = Field(max_length=512)
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False, index=True),
    )
