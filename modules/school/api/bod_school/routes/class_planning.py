from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import require
from bod_core.domain.workflows import audit
from bod_core.operations.service import execute, reject

from ..class_planning import (
    ClassAllocationConfirm,
    ClassAllocationCreatedClass,
    ClassAllocationCreatedEnrollment,
    ClassAllocationInput,
    ClassAllocationPreview,
    ClassAllocationResult,
    calculate_allocation,
)
from ..models import ClassEnrollments, Classes
from ..resources import RESOURCES
from ..service import SchoolDomainService

router = domain_router("/school", "school class planning")


@router.post("/class-allocation-preview", response_model=ClassAllocationPreview)
def class_allocation_preview(
    payload: ClassAllocationInput, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])
    return current.transaction(
        actor, "school.manage", lambda _fresh: calculate_allocation(current, payload)
    )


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
