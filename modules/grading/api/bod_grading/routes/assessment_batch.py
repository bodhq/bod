from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import authorize, require
from bod_core.domain.workflows import service
from bod_core.operations.service import execute, reject

from ..assessment_batch import (
    BatchGradeConfirm,
    BatchGradePreview,
    BatchGradePreviewInput,
    BatchGradeResult,
    BatchPublishConfirm,
    BatchPublishPreview,
    BatchPublishPreviewInput,
    calculate_preview,
    calculate_publish_preview,
    permission,
    persist_batch_grades,
    persist_batch_publication,
    require_assessment_access,
)
from ..models import Assessment

router = domain_router("/grading/assessments", "grading assessment batch")


@router.post("/{assessment_id}/batch-preview", response_model=BatchGradePreview)
def preview_batch(
    assessment_id: UUID,
    payload: BatchGradePreviewInput,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "grading_assessments", Assessment, "grading.write")

    def read(fresh: AccessContext) -> BatchGradePreview:
        assessment = require_assessment_access(current, fresh, assessment_id)
        return calculate_preview(current, assessment, payload.entries, fresh)

    return current.transaction(actor, permission(actor), read)


@router.post(
    "/{assessment_id}/batch-drafts", response_model=BatchGradeResult, status_code=201
)
def create_batch(
    assessment_id: UUID,
    payload: BatchGradeConfirm,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "grading_assessments", Assessment, "grading.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        require_assessment_access(current, fresh, assessment_id)

        def apply() -> dict[str, Any]:
            assessment = require_assessment_access(current, fresh, assessment_id)
            preview = calculate_preview(current, assessment, payload.entries, fresh)
            if preview.preview_revision != payload.expected_preview_revision:
                reject(
                    "stale_preview",
                    "Podklady dávky se změnily; zkontroluj nový náhled.",
                )
            require(
                preview.confirmation_available,
                "Dávka obsahuje konflikty.",
                reason="assessment_batch_conflicts",
            )
            grades = persist_batch_grades(current, fresh, assessment, payload.entries)
            return BatchGradeResult(
                assessment_id=assessment_id, grades=grades
            ).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "grading.assessment_batch_drafts",
            assessment_id,
            apply,
        )

    return current.transaction(actor, permission(actor), action)


@router.post(
    "/{assessment_id}/batch-publish-preview", response_model=BatchPublishPreview
)
def preview_batch_publication(
    assessment_id: UUID,
    payload: BatchPublishPreviewInput,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "grading_assessments", Assessment, "grading.write")

    def read(fresh: AccessContext) -> BatchPublishPreview:
        assessment = require_assessment_access(current, fresh, assessment_id)
        return calculate_publish_preview(current, fresh, assessment, payload.grade_ids)

    return current.transaction(actor, permission(actor), read)


@router.post("/{assessment_id}/batch-publish", response_model=BatchGradeResult)
def publish_batch(
    assessment_id: UUID,
    payload: BatchPublishConfirm,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:

    current = service(session, "grading_assessments", Assessment, "grading.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        require_assessment_access(current, fresh, assessment_id)
        for identity in payload.grade_ids:
            grade = current.repo.one("student_grades", id=identity)
            authorize(
                grade["assessment_id"] == assessment_id
                and (
                    "grading.manage" in fresh.permissions
                    or grade["created_by"] == fresh.user.id
                ),
                "Hodnocení není dostupné pro tuto dávku.",
            )

        def apply() -> dict[str, Any]:
            assessment = require_assessment_access(current, fresh, assessment_id)
            preview = calculate_publish_preview(
                current, fresh, assessment, payload.grade_ids
            )
            if preview.preview_revision != payload.expected_preview_revision:
                reject(
                    "stale_preview",
                    "Podklady dávky se změnily; zkontroluj nový náhled.",
                )
            require(
                preview.confirmation_available,
                "Dávka obsahuje konflikty.",
                reason="assessment_batch_conflicts",
            )
            published = persist_batch_publication(
                current, fresh, assessment, payload.grade_ids
            )
            return BatchGradeResult(
                assessment_id=assessment_id, grades=published
            ).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "grading.assessment_batch_publish",
            assessment_id,
            apply,
        )

    return current.transaction(actor, permission(actor), action)
