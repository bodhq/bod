from datetime import date
from uuid import UUID

from bod_core.domain.schemas import DomainInput, DomainRead
from pydantic import StrictBool


class TeachingChoiceStudent(DomainRead):
    id: UUID
    name: str
    record_code: str


class UnassignedStudentRead(DomainRead):
    id: UUID
    name: str
    record_code: str


class TeachingChoice(DomainRead):
    group_id: UUID
    group_name: str
    subject_id: UUID
    subject_name: str
    school_year_id: UUID
    school_year_name: str
    on_date: date
    students: list[TeachingChoiceStudent]


class GenerateDivision(DomainInput):
    effective_from: date
    confirm_recompute: StrictBool = False


class DivisionInterval(DomainRead):
    valid_from: date
    valid_to: date
    missing_student_ids: list[UUID]
    extra_student_ids: list[UUID]
    duplicate_student_ids: list[UUID]
    group_count: int


class DivisionCompleteness(DomainRead):
    division_id: UUID
    complete: bool
    issues: list[DivisionInterval]


class SchoolChildRead(DomainRead):
    student_id: UUID
    name: str
