from datetime import date, datetime
from typing import Any, ClassVar
from uuid import UUID, uuid4

from bod_core.users.models import utcnow
from sqlalchemy import (
    CheckConstraint,
    Column,
    DateTime,
    ForeignKeyConstraint,
    Index,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlmodel import Field, SQLModel


class RegistryStudent(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "registry_students"
    __table_args__ = (
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        ForeignKeyConstraint(["linked_user_id"], ["users.id"], ondelete="SET NULL"),
        Index("uq_registry_students_linked_user_id", "linked_user_id", unique=True),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    first_name: str = Field(max_length=150)
    last_name: str = Field(max_length=150)
    linked_user_id: UUID | None = None
    created_by: UUID
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class RegistryOrganization(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "registry_organizations"
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    name: str = Field(max_length=250)
    red_izo: str = Field(max_length=9, unique=True)
    founder: str = Field(max_length=250)
    created_by: UUID = Field(foreign_key="users.id")
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class RegistryInstitution(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "registry_institutions"
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    organization_id: UUID = Field(foreign_key="registry_organizations.id", index=True)
    name: str = Field(max_length=250)
    izo: str = Field(max_length=9, unique=True)
    kind: str = Field(max_length=100)
    activity_codes: list[str] = Field(sa_column=Column(JSONB, nullable=False))
    created_by: UUID = Field(foreign_key="users.id")
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class RegistryObligation(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "registry_obligations"
    __table_args__ = (
        CheckConstraint("period_from < period_to", name="registry_obligation_period"),
        CheckConstraint(
            "status IN ('planned', 'in_progress', 'submitted', 'accepted', 'external')",
            name="registry_obligation_status",
        ),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    institution_id: UUID = Field(foreign_key="registry_institutions.id", index=True)
    code: str = Field(max_length=100)
    title: str = Field(max_length=250)
    source_reference: str = Field(max_length=1000)
    period_from: date
    period_to: date
    deadline: date | None = None
    owner_user_id: UUID | None = Field(default=None, foreign_key="users.id")
    status: str = "planned"
    evidence_reference: str | None = Field(default=None, max_length=1000)
    created_by: UUID = Field(foreign_key="users.id")
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class RegistryStudyEvent(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "registry_study_events"
    __table_args__ = (
        ForeignKeyConstraint(["student_id"], ["registry_students.id"]),
        ForeignKeyConstraint(["institution_id"], ["registry_institutions.id"]),
        ForeignKeyConstraint(["corrects_event_id"], ["registry_study_events.id"]),
        ForeignKeyConstraint(["recorded_by"], ["users.id"]),
        UniqueConstraint("corrects_event_id"),
        CheckConstraint(
            "event_type IN ('started', 'transfer_in', 'transfer_out', 'interrupted', "
            "'resumed', 'field_changed', 'form_changed', 'ended')",
            name="registry_study_event_type",
        ),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    student_id: UUID
    institution_id: UUID
    event_type: str
    effective_on: date
    reason_code: str | None = Field(default=None, max_length=100)
    field_code: str | None = Field(default=None, max_length=100)
    form_code: str | None = Field(default=None, max_length=100)
    source_reference: str | None = Field(default=None, max_length=1000)
    corrects_event_id: UUID | None = None
    correction_reason: str | None = Field(default=None, max_length=1000)
    recorded_by: UUID
    recorded_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class RegistryCodeListVersion(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "registry_code_list_versions"
    __table_args__ = (
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        UniqueConstraint("code_list", "version_label"),
        CheckConstraint("valid_from < valid_to", name="registry_code_list_interval"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    code_list: str = Field(max_length=100)
    version_label: str = Field(max_length=100)
    source_reference: str = Field(max_length=1000)
    valid_from: date
    valid_to: date
    entries: list[dict[str, str]] = Field(sa_column=Column(JSONB, nullable=False))
    created_by: UUID
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class RegistryCollectionPreparation(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "registry_collection_preparations"
    __table_args__ = (
        ForeignKeyConstraint(["institution_id"], ["registry_institutions.id"]),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    institution_id: UUID
    collection_code: str = Field(max_length=100)
    reference_date: date
    code_list_version_ids: list[str] = Field(sa_column=Column(JSONB, nullable=False))
    created_by: UUID
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class RegistryDocumentVersion(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "registry_document_versions"
    __table_args__ = (
        ForeignKeyConstraint(["institution_id"], ["registry_institutions.id"]),
        ForeignKeyConstraint(["owner_user_id"], ["users.id"]),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        UniqueConstraint("document_id", "version_label"),
        CheckConstraint(
            "valid_to IS NULL OR valid_from < valid_to",
            name="registry_document_interval",
        ),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    document_id: UUID
    institution_id: UUID
    document_type: str = Field(max_length=100)
    version_label: str = Field(max_length=100)
    title: str = Field(max_length=250)
    source_reference: str = Field(max_length=1000)
    owner_user_id: UUID
    valid_from: date
    valid_to: date | None = None
    created_by: UUID
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class RegistryDocumentApproval(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "registry_document_approvals"
    __table_args__ = (
        ForeignKeyConstraint(["version_id"], ["registry_document_versions.id"]),
        ForeignKeyConstraint(["approved_by"], ["users.id"]),
        UniqueConstraint("version_id"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    version_id: UUID
    approved_by: UUID
    note: str = Field(max_length=1000)
    approved_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class RegistryExternalTestResult(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "registry_external_test_results"
    __table_args__ = (
        ForeignKeyConstraint(
            ["collection_id"], ["registry_collection_preparations.id"]
        ),
        ForeignKeyConstraint(["recorded_by"], ["users.id"]),
        CheckConstraint(
            "reported_outcome IN ('passed', 'failed', 'inconclusive')",
            name="registry_test_outcome",
        ),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    collection_id: UUID
    file_sha256: str = Field(max_length=64)
    reported_outcome: str
    evidence_reference: str = Field(max_length=1000)
    tested_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False)
    )
    recorded_by: UUID
    recorded_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
