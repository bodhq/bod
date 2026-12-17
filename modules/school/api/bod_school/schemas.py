"""Explicit request/response DTOs; ORM tables never serve as inputs."""

from datetime import date, datetime
from typing import Literal
from uuid import UUID

from bod_core.domain.schemas import DomainInput, DomainRead
from pydantic import BaseModel, ConfigDict, Field, StrictBool, StrictInt


class SchoolYearsCreate(DomainInput):
    name: str = Field(default=..., max_length=20, min_length=1)
    starts_on: date = Field(default=...)
    ends_on: date = Field(default=...)


class SchoolYearsPatch(DomainInput):
    name: str | None = Field(default=None, max_length=20, min_length=1)
    starts_on: date | None = Field(default=None)
    ends_on: date | None = Field(default=None)


class SchoolYearsRead(DomainRead):
    id: UUID
    name: str
    starts_on: date
    ends_on: date


class StudyFieldsCreate(DomainInput):
    code: str = Field(default=..., max_length=30, min_length=1)
    name: str = Field(default=..., max_length=100, min_length=1)
    is_active: StrictBool = Field(default=True)


class StudyFieldsPatch(DomainInput):
    code: str | None = Field(default=None, max_length=30, min_length=1)
    name: str | None = Field(default=None, max_length=100, min_length=1)
    is_active: StrictBool | None = Field(default=None)


class StudyFieldsRead(DomainRead):
    id: UUID
    code: str
    name: str
    is_active: StrictBool


class SpecializationsCreate(StudyFieldsCreate):
    study_field_id: UUID | None = Field(default=None)


class SpecializationsPatch(StudyFieldsPatch):
    study_field_id: UUID | None = Field(default=None)


class SpecializationsRead(StudyFieldsRead):
    study_field_id: UUID | None


class ClassesCreate(DomainInput):
    grade_level: StrictInt | None = Field(default=None, ge=1, le=13)
    school_year_id: UUID = Field(default=...)
    name: str = Field(default=..., max_length=30, min_length=1)
    class_teacher_id: UUID | None = Field(default=None)


class ClassesPatch(DomainInput):
    grade_level: StrictInt | None = Field(default=None, ge=1, le=13)
    school_year_id: UUID | None = Field(default=None)
    name: str | None = Field(default=None, max_length=30, min_length=1)
    class_teacher_id: UUID | None = Field(default=None)


class ClassesRead(DomainRead):
    grade_level: int | None
    id: UUID
    school_year_id: UUID
    name: str
    class_teacher_id: UUID | None


class ClassEnrollmentsCreate(DomainInput):
    student_id: UUID = Field(default=...)
    class_id: UUID = Field(default=...)
    study_field_id: UUID | None = Field(default=None)
    specialization_id: UUID | None = Field(default=None)
    valid_from: date = Field(default=...)
    valid_to: date | None = Field(default=None)


class ClassEnrollmentsPatch(DomainInput):
    student_id: UUID | None = Field(default=None)
    class_id: UUID | None = Field(default=None)
    study_field_id: UUID | None = Field(default=None)
    specialization_id: UUID | None = Field(default=None)
    valid_from: date | None = Field(default=None)
    valid_to: date | None = Field(default=None)


class ClassEnrollmentsRead(DomainRead):
    registry_student_id: UUID | None = None
    id: UUID
    student_id: UUID
    class_id: UUID
    study_field_id: UUID | None
    specialization_id: UUID | None
    valid_from: date
    valid_to: date | None


class ParentStudentsCreate(DomainInput):
    parent_id: UUID = Field(default=...)
    student_id: UUID = Field(default=...)


class ParentStudentsPatch(DomainInput):
    pass


class ParentStudentsRead(DomainRead):
    parent_id: UUID
    student_id: UUID


class SubjectsCreate(DomainInput):
    is_vocational: StrictBool = False
    code: str = Field(default=..., max_length=20, min_length=1)
    name: str = Field(default=..., max_length=100, min_length=1)


class SubjectsPatch(DomainInput):
    is_vocational: StrictBool | None = None
    code: str | None = Field(default=None, max_length=20, min_length=1)
    name: str | None = Field(default=None, max_length=100, min_length=1)


class SubjectsRead(DomainRead):
    is_vocational: bool
    id: UUID
    code: str
    name: str


class GroupDivisionsCreate(DomainInput):
    class_id: UUID = Field(default=...)
    name: str = Field(default=..., max_length=100, min_length=1)
    method: Literal["alphabetical", "study_field", "specialization", "manual"] = Field(
        default=...
    )
    effective_from: date = Field(default=...)


class GroupDivisionsPatch(DomainInput):
    class_id: UUID | None = Field(default=None)
    name: str | None = Field(default=None, max_length=100, min_length=1)
    method: (
        Literal["alphabetical", "study_field", "specialization", "manual"] | None
    ) = Field(default=None)
    effective_from: date | None = Field(default=None)


class GroupDivisionsRead(DomainRead):
    id: UUID
    class_id: UUID
    name: str
    method: Literal["alphabetical", "study_field", "specialization", "manual"]
    effective_from: date
    created_by: UUID
    created_at: datetime


class TeachingGroupsCreate(DomainInput):
    school_year_id: UUID = Field(default=...)
    name: str = Field(default=..., max_length=100, min_length=1)
    description: str | None = Field(default=None)
    membership_mode: Literal["class_enrollment", "explicit"] = Field(default=...)
    source_class_id: UUID | None = Field(default=None)
    division_id: UUID | None = Field(default=None)
    position: StrictInt | None = Field(default=None)


class TeachingGroupsPatch(DomainInput):
    school_year_id: UUID | None = Field(default=None)
    name: str | None = Field(default=None, max_length=100, min_length=1)
    description: str | None = Field(default=None)
    membership_mode: Literal["class_enrollment", "explicit"] | None = Field(
        default=None
    )
    source_class_id: UUID | None = Field(default=None)
    division_id: UUID | None = Field(default=None)
    position: StrictInt | None = Field(default=None)


class TeachingGroupsRead(DomainRead):
    id: UUID
    school_year_id: UUID
    name: str
    description: str | None
    membership_mode: Literal["class_enrollment", "explicit"]
    source_class_id: UUID | None
    division_id: UUID | None
    position: StrictInt | None


class TeachingGroupMembershipsCreate(DomainInput):
    group_id: UUID = Field(default=...)
    student_id: UUID = Field(default=...)
    valid_from: date = Field(default=...)
    valid_to: date | None = Field(default=None)
    origin: Literal["generated", "manual"] = Field(default="manual")


class TeachingGroupMembershipsPatch(DomainInput):
    group_id: UUID | None = Field(default=None)
    student_id: UUID | None = Field(default=None)
    valid_from: date | None = Field(default=None)
    valid_to: date | None = Field(default=None)
    origin: Literal["generated", "manual"] | None = Field(default=None)


class TeachingGroupMembershipsRead(DomainRead):
    registry_student_id: UUID | None = None
    id: UUID
    group_id: UUID
    student_id: UUID
    valid_from: date
    valid_to: date | None
    origin: Literal["generated", "manual"]
    created_by: UUID | None
    created_at: datetime


class GroupCandidate(DomainRead):
    record_code: str
    account_id: UUID | None = None
    student_id: UUID
    username: str
    first_name: str | None
    last_name: str | None
    display_name: str | None
    gender: Literal["female", "male", "other"] | None
    class_id: UUID
    class_name: str
    study_field_id: UUID | None
    specialization_id: UUID | None
    is_member: bool


class GroupCandidateFilters(BaseModel):
    model_config = ConfigDict(extra="forbid")

    on_date: date
    q: str = Field(default="", max_length=100)
    class_id: UUID | None = None
    class_ids: list[UUID] = Field(default_factory=list, max_length=100)
    grade_level: StrictInt | None = Field(default=None, ge=1, le=13)
    student_ids: list[UUID] | None = Field(default=None, min_length=1, max_length=2000)
    excluded_student_ids: list[UUID] = Field(default_factory=list, max_length=10000)
    study_field_id: UUID | None = None
    specialization_id: UUID | None = None
    gender: Literal["female", "male", "other"] | None = None
    exclude_members: StrictBool = False


class PopulateGroupFromFilter(DomainInput):
    filters: GroupCandidateFilters
    valid_to: date | None = None


class CreateGroupFromFilter(PopulateGroupFromFilter):
    group: TeachingGroupsCreate


class FilteredGroupResult(DomainRead):
    group: TeachingGroupsRead
    memberships: list[TeachingGroupMembershipsRead]
    skipped_student_ids: list[UUID]


class GroupSpecializationRulesCreate(DomainInput):
    group_id: UUID = Field(default=...)
    specialization_id: UUID = Field(default=...)


class GroupSpecializationRulesPatch(DomainInput):
    pass


class GroupSpecializationRulesRead(DomainRead):
    group_id: UUID
    specialization_id: UUID


class GroupStudyFieldRulesCreate(DomainInput):
    group_id: UUID
    study_field_id: UUID


class GroupStudyFieldRulesPatch(DomainInput):
    pass


class GroupStudyFieldRulesRead(DomainRead):
    group_id: UUID
    study_field_id: UUID
