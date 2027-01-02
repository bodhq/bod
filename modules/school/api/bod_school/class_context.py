from datetime import date
from typing import Any, Literal
from uuid import UUID

from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainRead
from sqlalchemy import select

from .parent_access import ParentAccessSnapshot
from .repository import RosterSnapshot


class ClassContextGroup(DomainRead):
    id: UUID
    name: str


class ClassContextContact(DomainRead):
    id: UUID
    name: str
    email: str | None
    phone: str | None
    can_read: bool
    can_request_excuse: bool


def display_name(row: Any) -> str:
    return (
        row["display_name"]
        or " ".join(part for part in (row["first_name"], row["last_name"]) if part)
        or row["username"]
    )


def context_groups_and_contacts(
    repo: DomainRepository, identities: set[UUID], on_date: date, school_year_id: UUID
) -> tuple[dict[UUID, list[ClassContextGroup]], dict[UUID, list[ClassContextContact]]]:
    users = repo.table("people")
    groups_by_student: dict[UUID, list[ClassContextGroup]] = {
        identity: [] for identity in identities
    }
    if identities:
        roster = RosterSnapshot(repo)
        for group in repo.rows("teaching_groups", school_year_id=school_year_id):
            for identity in roster.students(group["id"], on_date) & identities:
                groups_by_student[identity].append(
                    ClassContextGroup(id=group["id"], name=group["name"])
                )
    parent_links = repo.table("parent_students")
    contacts_by_student: dict[UUID, list[ClassContextContact]] = {
        identity: [] for identity in identities
    }
    parents: dict[UUID, ParentAccessSnapshot] = {}
    if identities:
        contacts = repo.db.execute(
            select(
                parent_links.c.student_id,
                users.c.id,
                users.c.display_name,
                users.c.first_name,
                users.c.last_name,
                users.c.username,
                users.c.email,
                users.c.phone,
            )
            .join(users, users.c.id == parent_links.c.parent_id)
            .where(
                parent_links.c.student_id.in_(identities),
                users.c.is_active.is_(True),
            )
        ).mappings()
        for contact in contacts:
            parent_id = contact["id"]
            if parent_id not in parents:
                parents[parent_id] = ParentAccessSnapshot(repo, parent_id)
            can_read = contact["student_id"] in parents[parent_id].students(
                day=on_date, school_year_id=school_year_id, purpose="read"
            )
            can_request_excuse = contact["student_id"] in parents[parent_id].students(
                day=on_date,
                school_year_id=school_year_id,
                purpose="request_excuse",
            )
            if not can_read and not can_request_excuse:
                continue
            contacts_by_student[contact["student_id"]].append(
                ClassContextContact(
                    id=parent_id,
                    name=display_name(contact),
                    email=contact["email"],
                    phone=contact["phone"],
                    can_read=can_read,
                    can_request_excuse=can_request_excuse,
                )
            )

    return groups_by_student, contacts_by_student


class ClassContextStudent(DomainRead):
    id: UUID
    registry_student_id: UUID | None = None
    name: str
    name_source: Literal["registry", "account"]
    enrollment_id: UUID
    valid_from: date
    valid_to: date | None
    study_field_id: UUID | None
    specialization_id: UUID | None
    groups: list[ClassContextGroup]
    authorized_contacts: list[ClassContextContact]


class ClassContextRead(DomainRead):
    class_id: UUID
    class_name: str
    school_year_id: UUID
    class_teacher_id: UUID | None
    on_date: date
    registry_link_accessible: bool
    total_students: int
    students: list[ClassContextStudent]
    offset: int
    limit: int


class StudentEnrollmentContext(DomainRead):
    id: UUID
    class_id: UUID
    class_name: str
    valid_from: date
    valid_to: date | None
    study_field_id: UUID | None
    specialization_id: UUID | None


class StudentContextRead(DomainRead):
    id: UUID
    registry_student_id: UUID | None = None
    name: str
    name_source: Literal["registry", "account"]
    is_active: bool
    school_year_id: UUID
    on_date: date
    registry_link_accessible: bool
    enrollment: StudentEnrollmentContext | None
    enrollments: list[StudentEnrollmentContext]
    groups: list[ClassContextGroup]
    authorized_contacts: list[ClassContextContact]
