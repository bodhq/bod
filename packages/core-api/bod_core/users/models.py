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
        CheckConstraint(
            "(avatar_kind = 'generated' AND avatar_style_version IS NOT NULL "
            "AND avatar_style_version > 0) OR "
            "(avatar_kind = 'uploaded' AND avatar_style_version IS NULL)",
            name="ck_users_avatar_source",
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
    avatar_kind: str = Field(default="generated", max_length=16)
    avatar_style_version: int | None = 1
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
    updated_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )

    @property
    def avatar_name(self) -> str:
        from .generated_avatar import avatar_name

        return avatar_name(
            self.first_name, self.last_name, self.display_name, self.username
        )


@event.listens_for(User, "before_insert")
def assign_generated_avatar(mapper: Any, connection: Any, user: User) -> None:
    from .generated_avatar import GENERATOR_VERSION, generated_url, materialize_avatar

    version = user.avatar_style_version or GENERATOR_VERSION
    if user.avatar_url is None:
        version = GENERATOR_VERSION
    if user.avatar_url is None or user.avatar_url == generated_url(
        user.id, version, name=user.avatar_name
    ):
        user.avatar_url = materialize_avatar(user.id, version, name=user.avatar_name)
        user.avatar_kind = "generated"
        user.avatar_style_version = version
    else:
        user.avatar_kind = "uploaded"
        user.avatar_style_version = None


@event.listens_for(User, "before_update")
def refresh_generated_avatar(mapper: Any, connection: Any, user: User) -> None:
    from sqlalchemy import inspect

    from .generated_avatar import GENERATOR_VERSION, materialize_avatar

    state = inspect(user)
    if user.avatar_kind != "generated" or state is None:
        return
    if any(
        state.attrs[field].history.has_changes()
        for field in ("first_name", "last_name", "display_name", "username")
    ):
        # stary soubor po potvrzeni transakce odstrani bezny uklid sirotku
        user.avatar_url = materialize_avatar(user.id, name=user.avatar_name)
        user.avatar_style_version = GENERATOR_VERSION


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
