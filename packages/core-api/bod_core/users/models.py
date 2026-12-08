from datetime import UTC, datetime
from typing import Any, ClassVar
from uuid import UUID, uuid4

from sqlalchemy import CheckConstraint, Column, DateTime, event
from sqlmodel import Field, SQLModel


def utcnow() -> datetime:
    return datetime.now(UTC)


class User(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "users"
    __table_args__ = (
        CheckConstraint("locale IN ('cs', 'en')", name="ck_users_locale"),
        CheckConstraint(
            "gender IS NULL OR gender IN ('female', 'male', 'other')",
            name="ck_users_gender",
        ),
        CheckConstraint(
            "username = lower(btrim(username)) AND length(username) BETWEEN 3 AND 64"
        ),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    username: str = Field(unique=True, index=True, max_length=64)
    hashed_password: str
    is_active: bool = True
    must_change_password: bool = True
    first_name: str | None = Field(default=None, max_length=100)
    last_name: str | None = Field(default=None, max_length=100)
    display_name: str | None = Field(default=None, max_length=100)
    locale: str = Field(
        default="cs", max_length=2, sa_column_kwargs={"server_default": "cs"}
    )
    gender: str | None = Field(default=None, max_length=16)
    email: str | None = Field(default=None, max_length=254)
    email_verified_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )
    phone: str | None = Field(default=None, max_length=32)
    # Relativní URL autorizovaného API; samotný obrázek je na disku školy.
    avatar_url: str | None = Field(default=None, max_length=512)
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
    updated_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


@event.listens_for(User, "before_insert")
def assign_generated_avatar(mapper: Any, connection: Any, user: User) -> None:
    from .generated_avatar import generated_url

    if user.avatar_url is None:
        user.avatar_url = generated_url(user.id)


@event.listens_for(User, "before_update")
def invalidate_changed_contact(mapper: Any, connection: Any, user: User) -> None:
    from sqlalchemy import inspect

    state = inspect(user)
    if state is None:
        return
    email_changed = state.attrs.email.history.has_changes()
    if email_changed:
        user.email_verified_at = None
    if (
        email_changed
        or state.attrs.hashed_password.history.has_changes()
        or state.attrs.is_active.history.has_changes()
        and not user.is_active
    ):
        from sqlalchemy import update

        table = SQLModel.metadata.tables.get("identity_tokens")
        if table is not None:
            connection.execute(
                update(table)
                .where(table.c.user_id == user.id, table.c.consumed_at.is_(None))
                .values(consumed_at=utcnow())
            )
