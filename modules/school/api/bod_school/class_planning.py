from datetime import date
from fractions import Fraction
from typing import Any, Literal
from uuid import UUID

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.services import require
from bod_core.domain.workflows import audit
from bod_core.operations.service import RevisionCommand, digest, execute, reject
from fastapi import APIRouter, Depends
from pydantic import Field
from sqlalchemy import or_, select

from .class_context import display_name
from .domain_service import SchoolDomainService
from .group_preview import selection_revision
from .models import ClassEnrollments, Classes
from .resources import RESOURCES

router = APIRouter(
    prefix="/school",
    tags=["school class planning"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class PlannedClass(DomainInput):
    key: str = Field(min_length=1, max_length=50, pattern=r"^[a-zA-Z0-9_-]+$")
    name: str = Field(min_length=1, max_length=30)
    grade_level: int | None = Field(default=None, ge=1, le=13)
    capacity: int = Field(ge=1, le=10000)
    class_teacher_id: UUID | None = None


class PlannedStudent(DomainInput):
    student_id: UUID
    allowed_class_keys: list[str] | None = Field(default=None, max_length=100)
    selected_class_key: str | None = None


class ClassAllocationInput(DomainInput):
    school_year_id: UUID
    effective_on: date
    classes: list[PlannedClass] = Field(min_length=1, max_length=100)
    students: list[PlannedStudent] = Field(min_length=1, max_length=500)


class ClassAllocationClass(DomainRead):
    key: str
    name: str
    capacity: int
    assigned_count: int
    conflicts: list[str]


class ClassAllocationStudent(DomainRead):
    student_id: UUID
    name: str | None
    assigned_class_key: str | None = None
    assignment_type: Literal["manual", "automatic"] | None = None
    conflicts: list[str] = Field(default_factory=list)


class ClassAllocationPreview(DomainRead):
    school_year_id: UUID
    effective_on: date
    allocation_method: Literal["balanced_augmenting"] = "balanced_augmenting"
    preview_revision: str
    confirmation_available: bool
    balance_spread: int
    classes: list[ClassAllocationClass]
    students: list[ClassAllocationStudent]


def calculate_allocation(
    current: SchoolDomainService, payload: ClassAllocationInput
) -> ClassAllocationPreview:
    repo = current.repo
    year = repo.one("school_years", id=payload.school_year_id)
    require(
        year["starts_on"] <= payload.effective_on < year["ends_on"],
        "Datum musí patřit do zvoleného školního roku.",
        reason="school_class_allocation_date_invalid",
    )
    keys = [item.key for item in payload.classes]
    names = [item.name for item in payload.classes]
    identities = [item.student_id for item in payload.students]
    require(len(set(keys)) == len(keys), "Klíče tříd musí být jedinečné.")
    require(len(set(names)) == len(names), "Názvy tříd musí být jedinečné.")
    require(len(set(identities)) == len(identities), "Žák smí být v návrhu jen jednou.")
    key_set = set(keys)
    teachers = {
        item.class_teacher_id for item in payload.classes if item.class_teacher_id
    }
    users = repo.table("users")
    people = {
        row["id"]: dict(row)
        for row in repo.db.execute(
            select(users).where(users.c.id.in_(set(identities) | teachers))
        ).mappings()
    }
    roles = repo.table("user_roles")
    contexts: dict[UUID, set[str]] = {}
    for row in repo.db.execute(
        select(roles.c.user_id, roles.c.role_code).where(
            roles.c.user_id.in_(set(identities) | teachers)
        )
    ).mappings():
        context = current.access.repo.role_context(row["role_code"])
        if context:
            contexts.setdefault(row["user_id"], set()).add(context)
    existing_names = {
        row["name"]
        for row in repo.rows("classes", school_year_id=payload.school_year_id)
    }
    enrollments = repo.table("class_enrollments")
    overlapping = set(
        repo.db.execute(
            select(enrollments.c.student_id).where(
                enrollments.c.student_id.in_(identities),
                enrollments.c.valid_from < year["ends_on"],
                or_(
                    enrollments.c.valid_to.is_(None),
                    enrollments.c.valid_to > payload.effective_on,
                ),
            )
        ).scalars()
    )
    class_results: dict[str, ClassAllocationClass] = {}
    for planned_class in payload.classes:
        issues: list[str] = []
        if planned_class.name in existing_names:
            issues.append("class_name_exists")
        if planned_class.class_teacher_id:
            teacher = people.get(planned_class.class_teacher_id)
            if not teacher or not teacher["is_active"]:
                issues.append("teacher_missing_or_inactive")
            elif "teacher" not in contexts.get(planned_class.class_teacher_id, set()):
                issues.append("teacher_role_missing")
        class_results[planned_class.key] = ClassAllocationClass(
            key=planned_class.key,
            name=planned_class.name,
            capacity=planned_class.capacity,
            assigned_count=0,
            conflicts=issues,
        )
    student_results: dict[UUID, ClassAllocationStudent] = {}
    for item in payload.students:
        person = people.get(item.student_id)
        result = ClassAllocationStudent(
            student_id=item.student_id,
            name=display_name(person) if person else None,
        )
        if not person or not person["is_active"]:
            result.conflicts.append("student_missing_or_inactive")
        elif "student" not in contexts.get(item.student_id, set()):
            result.conflicts.append("student_role_missing")
        if item.student_id in overlapping:
            result.conflicts.append("existing_enrollment_overlap")
        if item.allowed_class_keys is not None and (
            not set(item.allowed_class_keys) <= key_set
            or len(set(item.allowed_class_keys)) != len(item.allowed_class_keys)
        ):
            result.conflicts.append("invalid_allowed_class_keys")
        if item.selected_class_key is not None and (
            item.selected_class_key not in key_set
            or (
                item.allowed_class_keys is not None
                and item.selected_class_key not in item.allowed_class_keys
            )
        ):
            result.conflicts.append("invalid_selected_class_key")
        student_results[item.student_id] = result
    for item in payload.students:
        result = student_results[item.student_id]
        if result.conflicts or item.selected_class_key is None:
            continue
        target = class_results[item.selected_class_key]
        if target.assigned_count >= target.capacity:
            result.conflicts.append("selected_class_capacity_exceeded")
            continue
        target.assigned_count += 1
        result.assigned_class_key = target.key
        result.assignment_type = "manual"
    students_by_id = {item.student_id: item for item in payload.students}
    assigned: dict[UUID, str] = {
        item.student_id: item.selected_class_key
        for item in payload.students
        if item.selected_class_key is not None
        and student_results[item.student_id].assigned_class_key is not None
    }
    automatic: set[UUID] = set()

    def place(student_id: UUID, visited: set[str]) -> bool:
        item = students_by_id[student_id]
        choices = [
            key
            for key in keys
            if item.allowed_class_keys is None or key in item.allowed_class_keys
        ]
        choices.sort(
            key=lambda key: (
                Fraction(
                    class_results[key].assigned_count, class_results[key].capacity
                ),
                keys.index(key),
            )
        )
        for key in choices:
            if key in visited:
                continue
            visited.add(key)
            target = class_results[key]
            if target.assigned_count < target.capacity:
                assigned[student_id] = key
                target.assigned_count += 1
                return True
            for displaced in sorted(
                (sid for sid in automatic if assigned[sid] == key), key=str
            ):
                if place(displaced, visited):
                    assigned[student_id] = key
                    return True
        return False

    for item in payload.students:
        result = student_results[item.student_id]
        if result.conflicts or item.selected_class_key is not None:
            continue
        if place(item.student_id, set()):
            automatic.add(item.student_id)
        else:
            result.conflicts.append("allocation_unassigned")
    for student_id in automatic:
        student_results[student_id].assigned_class_key = assigned[student_id]
        student_results[student_id].assignment_type = "automatic"
    counts = [result.assigned_count for result in class_results.values()]
    revision = digest(
        {
            "selection": selection_revision(current),
            "request": payload.model_dump(mode="json"),
        }
    )
    return ClassAllocationPreview(
        school_year_id=payload.school_year_id,
        effective_on=payload.effective_on,
        preview_revision=revision,
        confirmation_available=not any(row.conflicts for row in class_results.values())
        and not any(row.conflicts for row in student_results.values()),
        balance_spread=max(counts) - min(counts),
        classes=list(class_results.values()),
        students=list(student_results.values()),
    )


@router.post("/class-allocation-preview", response_model=ClassAllocationPreview)
def class_allocation_preview(
    payload: ClassAllocationInput, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])
    return current.transaction(
        actor, "school.manage", lambda _fresh: calculate_allocation(current, payload)
    )


class ClassAllocationConfirm(ClassAllocationInput, RevisionCommand):
    pass


class ClassAllocationCreatedClass(DomainRead):
    key: str
    class_id: UUID


class ClassAllocationCreatedEnrollment(DomainRead):
    student_id: UUID
    enrollment_id: UUID
    class_id: UUID


class ClassAllocationResult(DomainRead):
    classes: list[ClassAllocationCreatedClass]
    enrollments: list[ClassAllocationCreatedEnrollment]


@router.post(
    "/class-allocation-confirm", response_model=ClassAllocationResult, status_code=201
)
def confirm_class_allocation(
    payload: ClassAllocationConfirm, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            request = ClassAllocationInput.model_validate(
                payload.model_dump(exclude={"command_id", "expected_revision"})
            )
            preview = calculate_allocation(current, request)
            if preview.preview_revision != payload.expected_revision:
                reject(
                    "stale_class_allocation_preview",
                    "Podklady návrhu se změnily.",
                    current_revision=preview.preview_revision,
                )
            require(
                preview.confirmation_available,
                "Návrh obsahuje konflikty.",
                reason="class_allocation_conflicts",
            )
            class_service = SchoolDomainService(
                session, next(r for r in RESOURCES if r.name == "classes")
            )
            enrollment_service = SchoolDomainService(
                session, next(r for r in RESOURCES if r.name == "class_enrollments")
            )
            year = current.repo.one("school_years", id=request.school_year_id)
            class_ids: dict[str, UUID] = {}
            for item in request.classes:
                data = {
                    "school_year_id": request.school_year_id,
                    "name": item.name,
                    "grade_level": item.grade_level,
                    "class_teacher_id": item.class_teacher_id,
                }
                class_service.validate(data, None, fresh)
                entity = Classes.model_validate(data)
                current.repo.add(entity)
                current.repo.flush()
                class_service.after_write(entity.model_dump(), None, fresh)
                audit(class_service, fresh, "school.class_allocation_created", entity)
                class_ids[item.key] = entity.id
            enrollments = []
            for student in preview.students:
                assert student.assigned_class_key is not None
                data = {
                    "student_id": student.student_id,
                    "class_id": class_ids[student.assigned_class_key],
                    "valid_from": request.effective_on,
                    "valid_to": year["ends_on"],
                }
                enrollment_service.validate(data, None, fresh)
                enrollment = ClassEnrollments.model_validate(data)
                current.repo.add(enrollment)
                current.repo.flush()
                enrollment_service.after_write(enrollment.model_dump(), None, fresh)
                audit(
                    enrollment_service,
                    fresh,
                    "school.class_allocation_enrolled",
                    enrollment,
                )
                enrollments.append(
                    ClassAllocationCreatedEnrollment(
                        student_id=student.student_id,
                        enrollment_id=enrollment.id,
                        class_id=enrollment.class_id,
                    )
                )
            return ClassAllocationResult(
                classes=[
                    ClassAllocationCreatedClass(key=key, class_id=value)
                    for key, value in class_ids.items()
                ],
                enrollments=enrollments,
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "school.class_allocation_confirm", None, apply
        )

    return current.transaction(actor, "school.manage", action)
