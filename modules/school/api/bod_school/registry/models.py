from datetime import date, datetime
from typing import Any, ClassVar
from uuid import NAMESPACE_URL, UUID, uuid4, uuid5

from bod_core.users.models import utcnow
from sqlalchemy import (
    CheckConstraint,
    Column,
    DateTime,
    ForeignKeyConstraint,
    Index,
    UniqueConstraint,
    Uuid,
    event,
    insert,
    select,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Session
from sqlmodel import Field, SQLModel


class RegistryStudent(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "registry_students"
    audit_fields: ClassVar[frozenset[str]] = frozenset({"person_id", "linked_user_id"})
    __table_args__ = (
        ForeignKeyConstraint(["person_id"], ["persons.id"], ondelete="RESTRICT"),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        ForeignKeyConstraint(["linked_user_id"], ["users.id"], ondelete="SET NULL"),
        Index("uq_registry_students_linked_user_id", "linked_user_id", unique=True),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    person_id: UUID | None = Field(
        default=None, sa_column=Column(Uuid, nullable=False, unique=True)
    )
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
    audit_fields: ClassVar[frozenset[str]] = frozenset(
        {"institution_id", "event_type", "effective_on", "corrects_event_id"}
    )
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
    audit_fields: ClassVar[frozenset[str]] = frozenset(
        {
            "institution_id",
            "collection_code",
            "reference_date",
            "profile_id",
            "school_part",
            "code_list_version_ids",
        }
    )
    __table_args__ = (
        ForeignKeyConstraint(["institution_id"], ["registry_institutions.id"]),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    institution_id: UUID
    collection_code: str = Field(max_length=100)
    reference_date: date
    code_list_version_ids: list[str] = Field(sa_column=Column(JSONB, nullable=False))
    profile_id: str | None = None
    school_part: str | None = None
    contact_name: str | None = None
    contact_email: str | None = None
    contact_phone: str | None = None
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
    audit_fields: ClassVar[frozenset[str]] = frozenset(
        {"collection_id", "file_sha256", "reported_outcome", "tested_at"}
    )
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
    collection_revision: str | None = Field(default=None, max_length=64)
    snapshot_revision: str | None = Field(default=None, max_length=64)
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


@event.listens_for(RegistryStudent, "before_insert")
def ensure_registry_person(
    mapper: Any, connection: Any, student: RegistryStudent
) -> None:
    from bod_core.people.models import Person

    persons = SQLModel.metadata.tables["persons"]
    users = SQLModel.metadata.tables["users"]
    if student.person_id is None:
        student.person_id = (
            connection.execute(
                select(users.c.person_id).where(users.c.id == student.linked_user_id)
            ).scalar_one()
            if student.linked_user_id is not None
            else uuid5(NAMESPACE_URL, "bod:registry-student:" + str(student.id))
        )
    if (
        connection.execute(
            select(persons.c.id).where(persons.c.id == student.person_id)
        ).first()
        is None
    ):
        person = Person(
            id=student.person_id,
            record_code="P-" + student.person_id.hex,
            first_name=student.first_name,
            last_name=student.last_name,
        )
        connection.execute(insert(persons).values(**person.model_dump()))
    roles = SQLModel.metadata.tables["school_person_roles"]
    if (
        connection.execute(
            select(roles).where(
                roles.c.person_id == student.person_id, roles.c.role == "student"
            )
        ).first()
        is None
    ):
        connection.execute(
            insert(roles).values(
                person_id=student.person_id,
                role="student",
                created_by=student.created_by,
            )
        )


@event.listens_for(RegistryStudent, "after_insert")
def bind_existing_memberships(
    mapper: Any, connection: Any, student: RegistryStudent
) -> None:
    from sqlalchemy import update

    if connection.dialect.name != "sqlite":
        return
    for name in ("class_enrollments", "teaching_group_memberships"):
        table = SQLModel.metadata.tables[name]
        connection.execute(
            update(table)
            .where(
                table.c.student_id == student.person_id,
                table.c.registry_student_id.is_(None),
            )
            .values(registry_student_id=student.id)
        )


@event.listens_for(RegistryStudent, "before_update")
def update_registry_person(
    mapper: Any, connection: Any, student: RegistryStudent
) -> None:
    from sqlalchemy import inspect, update

    state = inspect(student)
    assert state is not None
    if any(
        state.attrs[key].history.has_changes()
        for key in ("first_name", "last_name", "person_id")
    ):
        persons = SQLModel.metadata.tables["persons"]
        connection.execute(
            update(persons)
            .where(persons.c.id == student.person_id)
            .values(
                first_name=student.first_name,
                last_name=student.last_name,
                updated_at=utcnow(),
            )
        )


class RegistryReportingRecord(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "registry_reporting_records"
    __table_args__ = (
        ForeignKeyConstraint(["student_id"], ["registry_students.id"]),
        ForeignKeyConstraint(["institution_id"], ["registry_institutions.id"]),
        ForeignKeyConstraint(["previous_id"], ["registry_reporting_records.id"]),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        UniqueConstraint("record_id", "version"),
        CheckConstraint("version > 0", name="registry_reporting_version_positive"),
        CheckConstraint(
            "effective_to IS NULL OR effective_from <= effective_to",
            name="registry_reporting_interval",
        ),
        UniqueConstraint("previous_id"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    record_id: UUID
    version: int
    previous_id: UUID | None = None
    student_id: UUID = Field(index=True)
    institution_id: UUID = Field(index=True)
    profile_id: str
    school_part: str
    effective_from: date
    effective_to: date | None = None
    encrypted_attributes: str
    source_reference: str
    correction_reason: str | None = None
    created_by: UUID
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class RegistryOfficialCodeList(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "registry_official_code_lists"
    __table_args__ = (
        ForeignKeyConstraint(["version_id"], ["registry_code_list_versions.id"]),
        ForeignKeyConstraint(["imported_by"], ["users.id"]),
        UniqueConstraint("version_id"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    version_id: UUID
    profile_id: str
    bundle_revision: str
    source_sha256: str
    imported_by: UUID
    imported_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class RegistryProfileConfirmation(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "registry_profile_confirmations"
    __table_args__ = (
        CheckConstraint(
            "role IN ('school', 'expert')", name="registry_confirmation_role"
        ),
        CheckConstraint(
            "(role = 'school' AND primary_file_only_applicable IS NOT NULL) "
            "OR (role = 'expert' AND primary_file_only_applicable IS NULL)",
            name="registry_confirmation_scope",
        ),
        ForeignKeyConstraint(["institution_id"], ["registry_institutions.id"]),
        ForeignKeyConstraint(["confirmed_by"], ["users.id"]),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    institution_id: UUID
    profile_id: str
    profile_revision: str
    role: str
    primary_file_only_applicable: bool | None = None
    supplementary_files: dict[str, Any] | None = Field(
        default=None, sa_column=Column(JSONB(none_as_null=True), nullable=True)
    )
    evidence_reference: str
    confirmed_by: UUID
    confirmed_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class RegistryCollectionSnapshot(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "registry_collection_snapshots"
    __table_args__ = (
        ForeignKeyConstraint(
            ["collection_id"], ["registry_collection_preparations.id"]
        ),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        UniqueConstraint("collection_id", "number"),
        CheckConstraint("number > 0", name="registry_snapshot_number_positive"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    collection_id: UUID = Field(index=True)
    number: int
    profile_id: str
    profile_revision: str
    source_revision: str
    encrypted_payload: str
    issues: list[dict[str, Any]] = Field(sa_column=Column(JSONB, nullable=False))
    encrypted_export: str | None = None
    export_sha256: str | None = None
    filename: str | None = None
    created_by: UUID
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class MinistryReceipt(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "registry_ministry_receipts"
    corrects_id: UUID | None = Field(
        default=None, foreign_key="registry_ministry_receipts.id", unique=True
    )
    correction_reason: str | None = Field(default=None, max_length=500)
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    snapshot_id: UUID = Field(
        foreign_key="registry_collection_snapshots.id", index=True
    )
    file_sha256: str = Field(max_length=64)
    reported_outcome: str = Field(max_length=20)
    evidence_reference: str = Field(max_length=1000)
    recorded_by: UUID = Field(foreign_key="users.id")
    recorded_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


@event.listens_for(Session, "before_flush")
def guard_registry_evidence(session: Any, flush_context: Any, instances: Any) -> None:
    from bod_core.domain.service import require

    immutable = (
        RegistryStudyEvent,
        RegistryCodeListVersion,
        RegistryReportingRecord,
        RegistryOfficialCodeList,
        RegistryProfileConfirmation,
        RegistryCollectionSnapshot,
        RegistryExternalTestResult,
        MinistryReceipt,
    )
    for entity in session.dirty | session.deleted:
        if isinstance(entity, immutable):
            require(
                entity not in session.deleted and not session.is_modified(entity),
                "Podklady výkazu jsou neměnné; vytvoř novou verzi.",
                reason="registry_report_evidence_immutable",
            )


class RegistryExpertAssignment(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "registry_expert_assignments"
    institution_id: UUID = Field(
        primary_key=True, foreign_key="registry_institutions.id"
    )
    user_id: UUID = Field(primary_key=True, foreign_key="users.id", index=True)
    active: bool
    version: int = 1
