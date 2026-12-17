from datetime import datetime
from typing import Any, ClassVar
from uuid import UUID, uuid4

from bod_core.users.models import utcnow
from sqlalchemy import CheckConstraint, Column, DateTime, ForeignKeyConstraint
from sqlmodel import Field, SQLModel


class IncidentRecord(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "incident_records"
    __table_args__ = (
        ForeignKeyConstraint(["person_id"], ["persons.id"]),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        ForeignKeyConstraint(["assessed_by"], ["users.id"]),
        CheckConstraint(
            "person_kind IN ('student', 'employee')", name="incident_person_kind"
        ),
        CheckConstraint(
            "report_assessment IN ('undetermined', 'not_required', 'required')",
            name="incident_report_assessment",
        ),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    person_id: UUID
    person_kind: str
    occurred_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False)
    )
    location: str = Field(max_length=500)
    report_assessment: str = "undetermined"
    assessment_reason: str | None = None
    assessed_by: UUID | None = None
    assessed_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )
    created_by: UUID
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
