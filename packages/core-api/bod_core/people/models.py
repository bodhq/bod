from datetime import datetime
from typing import Any, ClassVar
from uuid import UUID, uuid4

from sqlalchemy import Column, DateTime, ForeignKeyConstraint
from sqlmodel import Field, SQLModel


def now() -> datetime:
    from bod_core.users.models import utcnow

    return utcnow()


class Person(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "persons"
    __table_args__ = (
        ForeignKeyConstraint(["redirected_to_id"], ["persons.id"], ondelete="RESTRICT"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    record_code: str = Field(
        default_factory=lambda: "P-" + uuid4().hex, unique=True, max_length=64
    )
    first_name: str | None = Field(default=None, max_length=150)
    last_name: str | None = Field(default=None, max_length=150)
    display_name: str | None = Field(default=None, max_length=150)
    gender: str | None = Field(default=None, max_length=16)
    email: str | None = Field(default=None, max_length=254)
    phone: str | None = Field(default=None, max_length=32)
    is_active: bool = True
    redirected_to_id: UUID | None = None
    created_at: datetime = Field(
        default_factory=now, sa_column=Column(DateTime(timezone=True), nullable=False)
    )
    updated_at: datetime = Field(
        default_factory=now, sa_column=Column(DateTime(timezone=True), nullable=False)
    )
