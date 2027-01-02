from datetime import date
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import require
from fastapi import Query
from sqlalchemy import and_, func, or_, select

from ..class_context import (
    ClassContextRead,
    ClassContextStudent,
    StudentContextRead,
    StudentEnrollmentContext,
    context_groups_and_contacts,
    display_name,
)
from ..resources import RESOURCES
from ..service import SchoolDomainService

router = domain_router("/school", "school class context")


@router.get("/classes/{class_id}/context", response_model=ClassContextRead)
def class_context(
    class_id: UUID,
    on_date: date,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def read(fresh: AccessContext) -> ClassContextRead:
        repo = current.repo
        cls = repo.one("classes", id=class_id)
        year = repo.one("school_years", id=cls["school_year_id"])
        require(
            year["starts_on"] <= on_date < year["ends_on"],
            "Datum musí patřit do školního roku třídy.",
            reason="school_class_context_date_invalid",
        )
        enrollments = repo.table("class_enrollments")
        users = repo.table("people")
        registry_students = repo.table("registry_students")
        conditions = and_(
            enrollments.c.class_id == class_id,
            enrollments.c.valid_from <= on_date,
            or_(enrollments.c.valid_to.is_(None), on_date < enrollments.c.valid_to),
        )
        total = repo.db.execute(
            select(func.count()).select_from(enrollments).where(conditions)
        ).scalar_one()
        full_name = func.trim(
            func.coalesce(users.c.first_name, "")
            + " "
            + func.coalesce(users.c.last_name, "")
        )
        registry_name = func.nullif(
            func.trim(
                registry_students.c.first_name + " " + registry_students.c.last_name
            ),
            "",
        )
        name = func.coalesce(
            registry_name,
            func.nullif(users.c.display_name, ""),
            func.nullif(full_name, ""),
            users.c.username,
        )
        page = [
            dict(row)
            for row in repo.db.execute(
                select(
                    enrollments.c.id.label("enrollment_id"),
                    enrollments.c.student_id,
                    enrollments.c.registry_student_id,
                    enrollments.c.valid_from,
                    enrollments.c.valid_to,
                    enrollments.c.study_field_id,
                    enrollments.c.specialization_id,
                    name.label("name"),
                    registry_name.label("registry_name"),
                )
                .join(users, users.c.id == enrollments.c.student_id)
                .outerjoin(
                    registry_students,
                    registry_students.c.id == enrollments.c.registry_student_id,
                )
                .where(conditions)
                .order_by(func.lower(name), users.c.id)
                .offset(offset)
                .limit(limit)
            ).mappings()
        ]
        identities = {row["student_id"] for row in page}
        registry_access = "registry.manage" in fresh.permissions
        registry_by_account = {}
        if registry_access:
            registry_students = repo.table("registry_students")
            registry_by_account = {
                row["linked_user_id"]: row["id"]
                for row in repo.db.execute(
                    select(
                        registry_students.c.id, registry_students.c.linked_user_id
                    ).where(registry_students.c.linked_user_id.in_(identities))
                ).mappings()
            }
        groups_by_student, contacts_by_student = context_groups_and_contacts(
            repo, identities, on_date, cls["school_year_id"]
        )
        return ClassContextRead(
            class_id=class_id,
            class_name=cls["name"],
            school_year_id=cls["school_year_id"],
            class_teacher_id=cls["class_teacher_id"],
            on_date=on_date,
            registry_link_accessible=registry_access,
            total_students=total,
            students=[
                ClassContextStudent(
                    id=row["student_id"],
                    registry_student_id=(
                        row["registry_student_id"]
                        or registry_by_account.get(row["student_id"])
                        if registry_access
                        else None
                    ),
                    name=row["name"],
                    name_source="registry" if row["registry_name"] else "account",
                    enrollment_id=row["enrollment_id"],
                    valid_from=row["valid_from"],
                    valid_to=row["valid_to"],
                    study_field_id=row["study_field_id"],
                    specialization_id=row["specialization_id"],
                    groups=sorted(
                        groups_by_student[row["student_id"]],
                        key=lambda item: (item.name.casefold(), str(item.id)),
                    ),
                    authorized_contacts=sorted(
                        contacts_by_student[row["student_id"]],
                        key=lambda item: (item.name.casefold(), str(item.id)),
                    ),
                )
                for row in page
            ],
            offset=offset,
            limit=limit,
        )

    return current.transaction(actor, "school.manage", read)


@router.get("/students/{student_id}/context", response_model=StudentContextRead)
def student_context(
    student_id: UUID,
    school_year_id: UUID,
    on_date: date,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def read(fresh: AccessContext) -> StudentContextRead:
        repo = current.repo
        year = repo.one("school_years", id=school_year_id)
        require(
            year["starts_on"] <= on_date < year["ends_on"],
            "Datum musí patřit do zvoleného školního roku.",
            reason="school_student_context_date_invalid",
        )
        student = repo.one("people", id=student_id)
        from ..people import has_role

        has_student_role = has_role(repo, student_id, "student")
        all_enrollments = repo.rows("class_enrollments", student_id=student_id)
        require(
            has_student_role or bool(all_enrollments),
            "Osoba nemá evidovanou roli ani zařazení žáka.",
            reason="school_student_context_not_student",
        )
        active = [
            enrollment
            for enrollment in all_enrollments
            if enrollment["valid_from"] <= on_date
            and (enrollment["valid_to"] is None or on_date < enrollment["valid_to"])
        ]
        registry_ids = {
            row["registry_student_id"] for row in active if row["registry_student_id"]
        }
        require(
            len(registry_ids) <= 1,
            "Zařazení žáka odkazují na různé matriční osoby.",
            reason="school_student_context_enrollment_conflict",
        )
        enrollment_contexts = []
        for enrollment in active:
            cls = repo.one("classes", id=enrollment["class_id"])
            require(
                cls["school_year_id"] == school_year_id,
                "Zařazení žáka neodpovídá zvolenému školnímu roku.",
                reason="school_student_context_year_conflict",
            )
            enrollment_contexts.append(
                StudentEnrollmentContext(
                    id=enrollment["id"],
                    class_id=cls["id"],
                    class_name=cls["name"],
                    valid_from=enrollment["valid_from"],
                    valid_to=enrollment["valid_to"],
                    study_field_id=enrollment["study_field_id"],
                    specialization_id=enrollment["specialization_id"],
                )
            )
        groups, contacts = context_groups_and_contacts(
            repo, {student_id}, on_date, school_year_id
        )
        registry_access = "registry.manage" in fresh.permissions
        registry_students = repo.table("registry_students")
        registry_identity = (
            repo.db.execute(
                select(registry_students).where(
                    registry_students.c.id.in_(registry_ids)
                )
            )
            .mappings()
            .one_or_none()
            if registry_ids
            else repo.db.execute(
                select(registry_students).where(
                    registry_students.c.linked_user_id == student_id
                )
            )
            .mappings()
            .one_or_none()
        )
        registry_name = (
            " ".join(
                (registry_identity["first_name"], registry_identity["last_name"])
            ).strip()
            if registry_identity
            else None
        )
        return StudentContextRead(
            id=student_id,
            registry_student_id=registry_identity["id"]
            if registry_access and registry_identity
            else None,
            name=registry_name or display_name(student),
            name_source="registry" if registry_name else "account",
            is_active=student["is_active"],
            school_year_id=school_year_id,
            on_date=on_date,
            registry_link_accessible=registry_access,
            enrollment=enrollment_contexts[0]
            if len(enrollment_contexts) == 1
            else None,
            enrollments=sorted(
                enrollment_contexts, key=lambda row: (row.class_name, row.id)
            ),
            groups=sorted(
                groups[student_id],
                key=lambda item: (item.name.casefold(), str(item.id)),
            ),
            authorized_contacts=sorted(
                contacts[student_id],
                key=lambda item: (item.name.casefold(), str(item.id)),
            ),
        )

    return current.transaction(actor, "school.manage", read)
