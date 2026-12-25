from datetime import UTC, datetime
from typing import Any, ClassVar
from uuid import UUID, uuid4

from sqlalchemy import (
    CheckConstraint,
    Column,
    DateTime,
    ForeignKeyConstraint,
    Uuid,
    event,
    text,
)
from sqlmodel import Field, SQLModel

from bod_core.people.models import Person


def utcnow() -> datetime:
    return datetime.now(UTC)


class User(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "users"
    __table_args__ = (
        ForeignKeyConstraint(["person_id"], ["persons.id"], ondelete="RESTRICT"),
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
    person_id: UUID | None = Field(
        default=None, sa_column=Column(Uuid, nullable=False, unique=True)
    )
    username: str = Field(unique=True, index=True, max_length=64)
    hashed_password: str
    is_active: bool = True
    must_change_password: bool = True
    activation_pending: bool = Field(
        default=False, sa_column_kwargs={"server_default": text("false")}
    )
    first_name: str | None = Field(default=None, max_length=150)
    last_name: str | None = Field(default=None, max_length=150)
    display_name: str | None = Field(default=None, max_length=150)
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
def ensure_person(mapper: Any, connection: Any, user: User) -> None:
    from sqlalchemy import insert, select

    if user.person_id is None:
        user.person_id = user.id
    table = SQLModel.metadata.tables["persons"]
    if (
        connection.execute(
            select(table.c.id).where(table.c.id == user.person_id)
        ).first()
        is None
    ):
        person = Person(
            id=user.person_id,
            record_code="P-" + user.person_id.hex,
            first_name=user.first_name,
            last_name=user.last_name,
            display_name=user.display_name,
            gender=user.gender,
            email=user.email,
            phone=user.phone,
        )
        connection.execute(insert(table).values(**person.model_dump()))


@event.listens_for(User, "before_insert")
def assign_generated_avatar(mapper: Any, connection: Any, user: User) -> None:
    from .generated_avatar import GENERATOR_VERSION, generated_url

    version = user.avatar_style_version or GENERATOR_VERSION
    if user.avatar_url is None:
        version = GENERATOR_VERSION
    if user.avatar_url is None or user.avatar_url == generated_url(
        user.id, version, name=user.avatar_name
    ):
        # obrazek vytvori az prvni povolene cteni po potvrzeni transakce
        user.avatar_url = generated_url(user.id, version, name=user.avatar_name)
        user.avatar_kind = "generated"
        user.avatar_style_version = version
    else:
        user.avatar_kind = "uploaded"
        user.avatar_style_version = None


@event.listens_for(User, "before_update")
def refresh_generated_avatar(mapper: Any, connection: Any, user: User) -> None:
    from sqlalchemy import inspect

    from .generated_avatar import GENERATOR_VERSION, generated_url

    state = inspect(user)
    if user.avatar_kind != "generated" or state is None:
        return
    if any(
        state.attrs[field].history.has_changes()
        for field in ("first_name", "last_name", "display_name", "username")
    ):
        user.avatar_url = generated_url(user.id, name=user.avatar_name)
        user.avatar_style_version = GENERATOR_VERSION


@event.listens_for(User, "before_update")
def invalidate_changed_contact(mapper: Any, connection: Any, user: User) -> None:
    from sqlalchemy import inspect

    state = inspect(user)
    if state is None:
        return
    person_changed = state.attrs.person_id.history.has_changes()
    if person_changed:
        from sqlalchemy import delete

        sessions = SQLModel.metadata.tables.get("auth_sessions")
        if sessions is not None:
            connection.execute(delete(sessions).where(sessions.c.user_id == user.id))
    if (
        person_changed
        or state.attrs.is_active.history.has_changes()
        and not user.is_active
        or (
            state.attrs.must_change_password.history.has_changes()
            and user.must_change_password
        )
    ):
        from sqlalchemy import delete

        for name in ("auth_passkeys", "auth_school_logins"):
            credential = SQLModel.metadata.tables.get(name)
            if credential is not None:
                connection.execute(
                    delete(credential).where(credential.c.user_id == user.id)
                )
    email_changed = state.attrs.email.history.has_changes()
    if email_changed:
        user.email_verified_at = None
    if (
        email_changed
        or person_changed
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
