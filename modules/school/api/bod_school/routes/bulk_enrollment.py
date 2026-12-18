from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.operations.service import execute, reject
from fastapi import Query
from sqlalchemy import select

from ..bulk_enrollment import (
    EnrollmentTransferConfirm,
    EnrollmentTransferPreview,
    EnrollmentTransferPreviewRequest,
    EnrollmentTransferResult,
    RetiredEnrollmentRead,
    RetiredMembershipRead,
    apply_transfer_plan,
    calculate_preview,
)
from ..resources import RESOURCES
from ..service import SchoolDomainService

router = domain_router("/school", "school enrollment previews")


@router.post(
    "/class-enrollments/bulk-preview", response_model=EnrollmentTransferPreview
)
def preview_enrollment_transfers(
    payload: EnrollmentTransferPreviewRequest,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = SchoolDomainService(
        session, next(item for item in RESOURCES if item.name == "class_enrollments")
    )
    return current.transaction(
        actor, "school.manage", lambda fresh: calculate_preview(current, payload, fresh)
    )


@router.get(
    "/students/{student_id}/retired-class-enrollments",
    response_model=list[RetiredEnrollmentRead],
)
def retired_enrollment_history(
    student_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def read(_fresh: AccessContext) -> list[RetiredEnrollmentRead]:
        current.repo.one("people", id=student_id)
        table = current.repo.table("retired_class_enrollments")
        rows = current.repo.db.execute(
            select(table)
            .where(table.c.student_id == student_id)
            .order_by(table.c.retired_at.desc(), table.c.id.desc())
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [RetiredEnrollmentRead.model_validate(row) for row in rows]

    return current.transaction(actor, "school.manage", read)


@router.get(
    "/students/{student_id}/retired-group-memberships",
    response_model=list[RetiredMembershipRead],
)
def retired_membership_history(
    student_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def read(_fresh: AccessContext) -> list[RetiredMembershipRead]:
        current.repo.one("people", id=student_id)
        table = current.repo.table("retired_group_memberships")
        rows = current.repo.db.execute(
            select(table)
            .where(table.c.student_id == student_id)
            .order_by(table.c.retired_at.desc(), table.c.id.desc())
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [RetiredMembershipRead.model_validate(row) for row in rows]

    return current.transaction(actor, "school.manage", read)


@router.post("/class-enrollments/bulk-confirm", response_model=EnrollmentTransferResult)
def confirm_enrollment_transfers(
    payload: EnrollmentTransferConfirm,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = SchoolDomainService(
        session, next(item for item in RESOURCES if item.name == "class_enrollments")
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            request = EnrollmentTransferPreviewRequest.model_validate(
                payload.model_dump(exclude={"command_id", "expected_revision"})
            )
            preview = calculate_preview(current, request, fresh)
            if payload.expected_revision != preview.preview_revision:
                reject(
                    "stale_preview",
                    "Podklady se změnily; zkontroluj nový náhled.",
                    expected_revision=payload.expected_revision,
                    current_revision=preview.preview_revision,
                )
            if not preview.confirmation_available:
                reject(
                    "school_bulk_enrollment_conflict",
                    "Před potvrzením vyřeš konflikty v náhledu.",
                    validation_issues=[
                        issue.model_dump(mode="json")
                        for issue in preview.validation_issues
                    ],
                    conflicts=[
                        {"student_id": str(row.student_id), "reasons": row.conflicts}
                        for row in preview.rows
                        if row.conflicts
                    ],
                )
            return apply_transfer_plan(
                current, fresh, request, preview, payload.command_id
            )

        return execute(
            current.repo,
            fresh,
            payload,
            "school.bulk_enrollment",
            payload.school_year_id,
            apply,
        )

    return current.transaction(actor, "school.manage", action)
