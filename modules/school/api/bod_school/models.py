"""ORM tables for the checked-in schema/bod.dbml."""

from datetime import date, datetime
from decimal import Decimal
from typing import Any, ClassVar
from uuid import UUID, uuid4

from bod_core.users.models import utcnow
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    Date,
    DateTime,
    ForeignKeyConstraint,
    Index,
    Integer,
    Numeric,
    PrimaryKeyConstraint,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    event,
    select,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlmodel import Field, SQLModel


class SchoolYears(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "school_years"
    __table_args__ = (
        CheckConstraint("starts_on < ends_on", name="school_years_interval_valid"),
    )
    id: UUID = Field(
        default_factory=uuid4,
        sa_column=Column(
            Uuid,
            nullable=False,
            primary_key=True,
            server_default=text("gen_random_uuid()"),
        ),
    )
    name: str = Field(sa_column=Column(String(20), nullable=False, unique=True))
    starts_on: date = Field(sa_column=Column(Date, nullable=False))
    ends_on: date = Field(sa_column=Column(Date, nullable=False))


class StudyFields(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "study_fields"
    id: UUID = Field(
        default_factory=uuid4,
        sa_column=Column(
            Uuid,
            nullable=False,
            primary_key=True,
            server_default=text("gen_random_uuid()"),
        ),
    )
    code: str = Field(sa_column=Column(String(30), nullable=False, unique=True))
    name: str = Field(sa_column=Column(String(100), nullable=False))
    is_active: bool = Field(
        default=True,
        sa_column=Column(Boolean, nullable=False, server_default=text("true")),
    )


class Specializations(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "specializations"
    __table_args__ = (
        ForeignKeyConstraint(["study_field_id"], ["study_fields.id"]),
        Index("ix_specializations_study_field_id", "study_field_id"),
    )
    id: UUID = Field(
        default_factory=uuid4,
        sa_column=Column(
            Uuid,
            nullable=False,
            primary_key=True,
            server_default=text("gen_random_uuid()"),
        ),
    )
    code: str = Field(sa_column=Column(String(30), nullable=False, unique=True))
    study_field_id: UUID | None = Field(
        default=None, sa_column=Column(Uuid, nullable=True)
    )
    name: str = Field(sa_column=Column(String(100), nullable=False))
    is_active: bool = Field(
        default=True,
        sa_column=Column(Boolean, nullable=False, server_default=text("true")),
    )


class Classes(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "classes"
    __table_args__ = (
        ForeignKeyConstraint(["school_year_id"], ["school_years.id"]),
        ForeignKeyConstraint(["class_teacher_id"], ["persons.id"]),
        UniqueConstraint("school_year_id", "name"),
        CheckConstraint("grade_level BETWEEN 1 AND 13", name="classes_grade_valid"),
    )
    id: UUID = Field(
        default_factory=uuid4,
        sa_column=Column(
            Uuid,
            nullable=False,
            primary_key=True,
            server_default=text("gen_random_uuid()"),
        ),
    )
    school_year_id: UUID = Field(sa_column=Column(Uuid, nullable=False))
    grade_level: int | None = Field(default=None, sa_column=Column(Integer))
    name: str = Field(sa_column=Column(String(30), nullable=False))
    class_teacher_id: UUID | None = Field(
        default=None, sa_column=Column(Uuid, nullable=True)
    )


class ClassEnrollments(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "class_enrollments"
    __table_args__ = (
        ForeignKeyConstraint(["student_id"], ["persons.id"]),
        ForeignKeyConstraint(
            ["registry_student_id"], ["registry_students.id"], ondelete="RESTRICT"
        ),
        ForeignKeyConstraint(["class_id"], ["classes.id"]),
        ForeignKeyConstraint(["study_field_id"], ["study_fields.id"]),
        ForeignKeyConstraint(["specialization_id"], ["specializations.id"]),
        UniqueConstraint("student_id", "class_id", "valid_from"),
        Index("ix_class_enrollments_class_id_valid_from", "class_id", "valid_from"),
        CheckConstraint(
            "valid_to IS NULL OR valid_from < valid_to",
            name="class_enrollments_interval_valid",
        ),
    )
    id: UUID = Field(
        default_factory=uuid4,
        sa_column=Column(
            Uuid,
            nullable=False,
            primary_key=True,
            server_default=text("gen_random_uuid()"),
        ),
    )
    student_id: UUID = Field(sa_column=Column(Uuid, nullable=False))
    registry_student_id: UUID | None = Field(
        default=None, sa_column=Column(Uuid, nullable=True)
    )
    class_id: UUID = Field(sa_column=Column(Uuid, nullable=False))
    study_field_id: UUID | None = Field(
        default=None, sa_column=Column(Uuid, nullable=True)
    )
    specialization_id: UUID | None = Field(
        default=None, sa_column=Column(Uuid, nullable=True)
    )
    valid_from: date = Field(sa_column=Column(Date, nullable=False))
    valid_to: date | None = Field(default=None, sa_column=Column(Date, nullable=True))


class RetiredClassEnrollment(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "retired_class_enrollments"
    __table_args__ = (
        ForeignKeyConstraint(["student_id"], ["persons.id"]),
        ForeignKeyConstraint(["class_id"], ["classes.id"]),
        ForeignKeyConstraint(["retired_by"], ["users.id"]),
        UniqueConstraint("enrollment_id"),
        Index("ix_retired_class_enrollments_student", "student_id", "retired_at"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    enrollment_id: UUID
    student_id: UUID
    class_id: UUID
    effective_on: date
    command_id: UUID
    retired_by: UUID
    original_data: dict[str, Any] = Field(sa_column=Column(JSONB, nullable=False))
    retired_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class ParentStudents(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "parent_students"
    __table_args__ = (
        ForeignKeyConstraint(["parent_id"], ["persons.id"]),
        ForeignKeyConstraint(["student_id"], ["persons.id"]),
        PrimaryKeyConstraint("parent_id", "student_id"),
        Index("ix_parent_students_student_id", "student_id"),
        CheckConstraint(
            "parent_id <> student_id", name="parent_students_distinct_users"
        ),
    )
    parent_id: UUID = Field(sa_column=Column(Uuid, nullable=False))
    student_id: UUID = Field(sa_column=Column(Uuid, nullable=False))


class Subjects(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "subjects"
    __table_args__ = ()
    id: UUID = Field(
        default_factory=uuid4,
        sa_column=Column(
            Uuid,
            nullable=False,
            primary_key=True,
            server_default=text("gen_random_uuid()"),
        ),
    )
    code: str = Field(sa_column=Column(String(20), nullable=False, unique=True))
    name: str = Field(sa_column=Column(String(100), nullable=False))
    is_vocational: bool = Field(
        default=False,
        sa_column=Column(Boolean, nullable=False, server_default=text("false")),
    )


class GroupDivisions(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "group_divisions"
    __table_args__ = (
        ForeignKeyConstraint(["class_id"], ["classes.id"]),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        UniqueConstraint("class_id", "name"),
        CheckConstraint(
            "method IN ('alphabetical', 'study_field', 'specialization', 'manual')",
            name="ck_group_divisions_method",
        ),
    )
    id: UUID = Field(
        default_factory=uuid4,
        sa_column=Column(
            Uuid,
            nullable=False,
            primary_key=True,
            server_default=text("gen_random_uuid()"),
        ),
    )
    class_id: UUID = Field(sa_column=Column(Uuid, nullable=False))
    name: str = Field(sa_column=Column(String(100), nullable=False))
    method: str = Field(sa_column=Column(String(32), nullable=False))
    effective_from: date = Field(sa_column=Column(Date, nullable=False))
    created_by: UUID = Field(sa_column=Column(Uuid, nullable=False))
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(
            DateTime(timezone=True), nullable=False, server_default=text("now()")
        ),
    )


class TeachingGroups(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "teaching_groups"
    __table_args__ = (
        ForeignKeyConstraint(["school_year_id"], ["school_years.id"]),
        ForeignKeyConstraint(["source_class_id"], ["classes.id"]),
        ForeignKeyConstraint(["division_id"], ["group_divisions.id"]),
        UniqueConstraint("school_year_id", "name"),
        UniqueConstraint("division_id", "position"),
        CheckConstraint(
            (
                "(membership_mode = 'class_enrollment' AND source_class_id IS NOT"
                " NULL AND division_id IS NULL) OR (membership_mode = 'explicit' "
                "AND source_class_id IS NULL)"
            ),
            name="teaching_groups_membership_source_valid",
        ),
        CheckConstraint(
            (
                "(division_id IS NULL AND position IS NULL) OR (division_id IS "
                "NOT NULL AND position IS NOT NULL AND position > 0)"
            ),
            name="teaching_groups_division_position_valid",
        ),
        CheckConstraint(
            "membership_mode IN ('class_enrollment', 'explicit')",
            name="ck_teaching_groups_membership_mode",
        ),
    )
    id: UUID = Field(
        default_factory=uuid4,
        sa_column=Column(
            Uuid,
            nullable=False,
            primary_key=True,
            server_default=text("gen_random_uuid()"),
        ),
    )
    school_year_id: UUID = Field(sa_column=Column(Uuid, nullable=False))
    name: str = Field(sa_column=Column(String(100), nullable=False))
    description: str | None = Field(default=None, sa_column=Column(Text, nullable=True))
    membership_mode: str = Field(sa_column=Column(String(32), nullable=False))
    source_class_id: UUID | None = Field(
        default=None, sa_column=Column(Uuid, nullable=True, unique=True)
    )
    division_id: UUID | None = Field(
        default=None, sa_column=Column(Uuid, nullable=True)
    )
    position: int | None = Field(default=None, sa_column=Column(Integer, nullable=True))


class TeachingGroupMemberships(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "teaching_group_memberships"
    __table_args__ = (
        ForeignKeyConstraint(["group_id"], ["teaching_groups.id"]),
        ForeignKeyConstraint(["student_id"], ["persons.id"]),
        ForeignKeyConstraint(
            ["registry_student_id"], ["registry_students.id"], ondelete="RESTRICT"
        ),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        UniqueConstraint("group_id", "student_id", "valid_from"),
        Index(
            "ix_teaching_group_memberships_student_id_valid_from",
            "student_id",
            "valid_from",
        ),
        CheckConstraint(
            "valid_to IS NULL OR valid_from < valid_to",
            name="group_memberships_interval_valid",
        ),
        CheckConstraint(
            "origin IN ('generated', 'manual')",
            name="ck_teaching_group_memberships_origin",
        ),
    )
    id: UUID = Field(
        default_factory=uuid4,
        sa_column=Column(
            Uuid,
            nullable=False,
            primary_key=True,
            server_default=text("gen_random_uuid()"),
        ),
    )
    group_id: UUID = Field(sa_column=Column(Uuid, nullable=False))
    student_id: UUID = Field(sa_column=Column(Uuid, nullable=False))
    registry_student_id: UUID | None = Field(
        default=None, sa_column=Column(Uuid, nullable=True)
    )
    valid_from: date = Field(sa_column=Column(Date, nullable=False))
    valid_to: date | None = Field(default=None, sa_column=Column(Date, nullable=True))
    origin: str = Field(sa_column=Column(String(32), nullable=False))
    created_by: UUID | None = Field(default=None, sa_column=Column(Uuid, nullable=True))
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(
            DateTime(timezone=True), nullable=False, server_default=text("now()")
        ),
    )


class RetiredGroupMembership(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "retired_group_memberships"
    __table_args__ = (
        ForeignKeyConstraint(["student_id"], ["persons.id"]),
        ForeignKeyConstraint(["group_id"], ["teaching_groups.id"]),
        ForeignKeyConstraint(["retired_by"], ["users.id"]),
        UniqueConstraint("membership_id"),
        Index("ix_retired_group_memberships_student", "student_id", "retired_at"),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    membership_id: UUID
    student_id: UUID
    group_id: UUID
    effective_on: date
    command_id: UUID
    retired_by: UUID
    original_data: dict[str, Any] = Field(sa_column=Column(JSONB, nullable=False))
    retired_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class GroupSpecializationRules(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "group_specialization_rules"
    __table_args__ = (
        ForeignKeyConstraint(["group_id"], ["teaching_groups.id"]),
        ForeignKeyConstraint(["specialization_id"], ["specializations.id"]),
        PrimaryKeyConstraint("group_id", "specialization_id"),
    )
    group_id: UUID = Field(sa_column=Column(Uuid, nullable=False))
    specialization_id: UUID = Field(sa_column=Column(Uuid, nullable=False))


class GroupStudyFieldRules(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "group_study_field_rules"
    __table_args__ = (
        ForeignKeyConstraint(["group_id"], ["teaching_groups.id"]),
        ForeignKeyConstraint(["study_field_id"], ["study_fields.id"]),
        PrimaryKeyConstraint("group_id", "study_field_id"),
    )
    group_id: UUID = Field(sa_column=Column(Uuid, nullable=False))
    study_field_id: UUID = Field(sa_column=Column(Uuid, nullable=False))


class RoleSchoolScope(SQLModel, table=True):
    """A custom role's school identity, independent of its permission grants."""

    __tablename__: ClassVar[Any] = "role_school_scopes"
    __table_args__ = (
        CheckConstraint(
            "school_role_code IN ('student','parent','teacher')",
            name="role_school_scope_valid",
        ),
    )
    role_code: str = Field(
        primary_key=True, foreign_key="roles.code", ondelete="CASCADE"
    )
    school_role_code: str = Field(max_length=16)


class SchoolImportIdentity(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "school_import_identities"
    __table_args__ = (
        ForeignKeyConstraint(["user_id"], ["users.id"]),
        ForeignKeyConstraint(["person_id"], ["persons.id"]),
    )
    source: str = Field(primary_key=True, max_length=100)
    external_id: str = Field(primary_key=True, max_length=200)
    user_id: UUID | None = None
    person_id: UUID | None = Field(default=None, sa_column=Column(Uuid, nullable=False))


class TeacherSubjectQualifications(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "teacher_subject_qualifications"
    __table_args__ = (
        ForeignKeyConstraint(["teacher_id"], ["persons.id"]),
        ForeignKeyConstraint(["subject_id"], ["subjects.id"]),
        ForeignKeyConstraint(["updated_by"], ["users.id"]),
        CheckConstraint(
            "valid_to IS NULL OR valid_from < valid_to", name="qualification_interval"
        ),
        CheckConstraint(
            "status IN ('qualified', 'not_qualified')", name="qualification_status"
        ),
    )
    teacher_id: UUID = Field(primary_key=True)
    subject_id: UUID = Field(primary_key=True)
    valid_from: date = Field(primary_key=True)
    valid_to: date | None = None
    status: str = Field(max_length=20)
    source: str = Field(max_length=1000)
    updated_by: UUID
    updated_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(
            DateTime(timezone=True), nullable=False, server_default=text("now()")
        ),
    )


class StudentAccessContexts(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "student_access_contexts"
    __table_args__ = (
        ForeignKeyConstraint(["student_id"], ["persons.id"]),
        ForeignKeyConstraint(["updated_by"], ["users.id"]),
    )
    student_id: UUID = Field(primary_key=True)
    adulthood_on: date | None = None
    source: str = Field(max_length=1000)
    updated_by: UUID
    updated_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(
            DateTime(timezone=True), nullable=False, server_default=text("now()")
        ),
    )


class ParentAccessGrants(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "parent_access_grants"
    __table_args__ = (
        ForeignKeyConstraint(["parent_id"], ["persons.id"]),
        ForeignKeyConstraint(["student_id"], ["persons.id"]),
        ForeignKeyConstraint(["school_year_id"], ["school_years.id"]),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        ForeignKeyConstraint(["revoked_by"], ["users.id"]),
        Index("ix_parent_access_pair", "parent_id", "student_id"),
        CheckConstraint("parent_id <> student_id", name="parent_access_distinct"),
        CheckConstraint(
            "access_until IS NULL OR access_from < access_until",
            name="parent_access_interval",
        ),
        CheckConstraint(
            "record_to IS NULL OR record_from IS NULL OR record_from < record_to",
            name="parent_record_interval",
        ),
        CheckConstraint(
            "relationship IN ('parent','legal_guardian',"
            "'authorized_contact','unspecified')",
            name="parent_relationship_valid",
        ),
    )
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    parent_id: UUID
    student_id: UUID
    school_year_id: UUID | None = None
    relationship: str = Field(max_length=24)
    access_from: date
    access_until: date | None = None
    record_from: date | None = None
    record_to: date | None = None
    can_read: bool = True
    can_request_excuse: bool = False
    adult_consent: bool = False
    source: str = Field(max_length=1000)
    legacy: bool = False
    created_by: UUID | None = None
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(
            DateTime(timezone=True), nullable=False, server_default=text("now()")
        ),
    )
    revoked_by: UUID | None = None
    revoked_at: datetime | None = Field(
        default=None, sa_column=Column(DateTime(timezone=True), nullable=True)
    )
    revocation_reason: str | None = Field(default=None, max_length=1000)


from .incidents import models as _incidents_models  # noqa: E402, F401
from .registry import models as _registry_models  # noqa: E402, F401


class SchoolPersonRole(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "school_person_roles"
    __table_args__ = (
        ForeignKeyConstraint(["person_id"], ["persons.id"], ondelete="RESTRICT"),
        ForeignKeyConstraint(["created_by"], ["users.id"]),
        CheckConstraint(
            "role IN ('student', 'teacher', 'parent', 'employee', 'contact')",
            name="school_person_role_valid",
        ),
    )
    person_id: UUID = Field(primary_key=True)
    role: str = Field(primary_key=True, max_length=32)
    created_by: UUID | None = None


@event.listens_for(SchoolImportIdentity, "before_insert")
def fill_import_person(
    mapper: Any, connection: Any, identity: SchoolImportIdentity
) -> None:
    if identity.person_id is None and identity.user_id is not None:
        users = SQLModel.metadata.tables["users"]
        identity.person_id = connection.execute(
            select(users.c.person_id).where(users.c.id == identity.user_id)
        ).scalar_one()


@event.listens_for(RoleSchoolScope, "after_insert")
@event.listens_for(RoleSchoolScope, "after_update")
def preserve_scoped_person_role(
    mapper: Any, connection: Any, scope: RoleSchoolScope
) -> None:
    from .people import account_role_added

    assignments = SQLModel.metadata.tables["user_roles"]
    for identity in connection.execute(
        select(assignments.c.user_id).where(assignments.c.role_code == scope.role_code)
    ).scalars():
        account_role_added(connection, identity, scope.role_code)


class IdentityField(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "school_identity_fields"
    student_id: UUID = Field(primary_key=True, foreign_key="registry_students.id")
    field: str = Field(primary_key=True)
    encrypted_value: str
    reviewed_reports: str
    source: str
    verified_by: UUID = Field(foreign_key="users.id")
    verified_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False)
    )
    valid_from: date
    valid_until: date | None = None
    version: UUID = Field(default_factory=uuid4)


class IdentityAuthority(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "school_identity_authorities"
    grant_id: UUID = Field(primary_key=True, foreign_key="parent_access_grants.id")
    field: str = Field(primary_key=True)
    verified_by: UUID = Field(foreign_key="users.id")
    verified_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False)
    )
    valid_until: date
    can_propose: bool
    version: UUID = Field(default_factory=uuid4)


class IdentityRequest(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "school_identity_requests"
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    student_id: UUID = Field(index=True, foreign_key="registry_students.id")
    field: str
    applicant_id: UUID = Field(index=True, foreign_key="users.id")
    applicant_person_id: UUID = Field(foreign_key="persons.id")
    authority_version: UUID | None = None
    record_revision: str
    encrypted_proposal: str | None = None
    status: str = Field(index=True)
    reason: str | None = None
    submitted_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False)
    )
    expires_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False, index=True)
    )
    version: UUID = Field(default_factory=uuid4)


class Workplace(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "school_workplaces"
    __table_args__ = (UniqueConstraint("institution_id", "code"),)
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    institution_id: UUID = Field(foreign_key="registry_institutions.id", index=True)
    code: str = Field(max_length=80)
    name: str = Field(max_length=200)
    created_by: UUID = Field(foreign_key="users.id")
    created_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class Employment(SQLModel, table=True):
    __tablename__: ClassVar[Any] = "school_employments"
    __table_args__ = (
        UniqueConstraint("organization_id", "source", "reference", "version"),
        UniqueConstraint("corrects_id"),
        CheckConstraint("valid_to IS NULL OR valid_from < valid_to"),
        CheckConstraint("amount > 0 AND teaching_periods >= 0"),
        CheckConstraint("unit IN ('fte','hours_per_week')"),
        CheckConstraint(
            "(version = 1 AND corrects_id IS NULL AND correction_reason IS NULL) "
            "OR (version > 1 AND corrects_id IS NOT NULL "
            "AND correction_reason IS NOT NULL)"
        ),
    )
    audit_fields: ClassVar[frozenset[str]] = frozenset({"version", "corrects_id"})
    id: UUID = Field(default_factory=uuid4, primary_key=True)
    organization_id: UUID = Field(foreign_key="registry_organizations.id", index=True)
    person_id: UUID = Field(foreign_key="persons.id", index=True)
    workplace_id: UUID = Field(foreign_key="school_workplaces.id", index=True)
    source: str = Field(max_length=80)
    reference: str = Field(max_length=160)
    position: str = Field(max_length=160)
    valid_from: date
    valid_to: date | None = None
    amount: Decimal = Field(sa_column=Column(Numeric(12, 4), nullable=False))
    unit: str = Field(max_length=20)
    teaching_periods: int = 0
    version: int = 1
    corrects_id: UUID | None = Field(default=None, foreign_key="school_employments.id")
    correction_reason: str | None = Field(default=None, max_length=500)
    recorded_by: UUID = Field(foreign_key="users.id")
    recorded_at: datetime = Field(
        default_factory=utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
