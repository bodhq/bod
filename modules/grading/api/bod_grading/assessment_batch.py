from decimal import Decimal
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
from bod_core.domain.services import DomainService, authorize, require
from bod_core.domain.workflows import audit, service
from bod_core.operations.service import IdempotentCommand, digest, execute, reject
from bod_school.audiences import teaches_group
from bod_school.repository import group_students
from fastapi import APIRouter, Depends
from pydantic import Field
from sqlalchemy import select

from .models import Assessment, StudentGrade
from .router import GradeRead, view

router = APIRouter(
    prefix="/grading/assessments",
    tags=["grading assessment batch"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class BatchGradeEntry(DomainInput):
    student_id: UUID
    value: str = Field(min_length=1, max_length=100)
    comment: str | None = Field(default=None, max_length=10000)


class BatchGradePreviewInput(DomainInput):
    entries: list[BatchGradeEntry] = Field(min_length=1, max_length=100)


class BatchGradeConfirm(IdempotentCommand):
    entries: list[BatchGradeEntry] = Field(min_length=1, max_length=100)
    expected_preview_revision: str = Field(pattern=r"^[0-9a-f]{64}$")


class BatchGradePreviewEntry(DomainRead):
    student_id: UUID
    value: str
    conflicts: list[
        Literal[
            "not_in_assessment_audience",
            "not_current_group_member",
            "value_not_in_scale",
            "grade_already_exists",
            "non_grade_outcome_exists",
        ]
    ]


class BatchGradePreview(DomainRead):
    assessment_id: UUID
    preview_revision: str
    confirmation_available: bool
    result_status: Literal["draft"] = "draft"
    entries: list[BatchGradePreviewEntry]


class BatchGradeResult(DomainRead):
    assessment_id: UUID
    grades: list[GradeRead]


def require_assessment_access(
    current: DomainService, actor: AccessContext, assessment_id: UUID
) -> dict[str, Any]:
    assessment = current.repo.one("grading_assessments", id=assessment_id)
    authorize(
        "grading.manage" in actor.permissions
        or (
            "grading.write" in actor.permissions
            and assessment["created_by"] == actor.user.id
            and teaches_group(
                current.repo,
                actor,
                assessment["group_id"],
                assessment["graded_on"],
                assessment["subject_id"],
            )
        ),
        "Dávku může připravit autor zadání s oprávněním k výuce nebo správce.",
    )
    return assessment


def calculate_preview(
    current: DomainService, assessment: dict[str, Any], entries: list[BatchGradeEntry]
) -> BatchGradePreview:
    require(
        assessment["status"] == "published",
        "Hodnocení lze vytvořit pouze pro zveřejněné zadání.",
        reason="assessment_not_published",
    )
    ids = [entry.student_id for entry in entries]
    require(
        len(ids) == len(set(ids)),
        "Žák smí být v dávce pouze jednou.",
        reason="assessment_batch_duplicate_student",
    )
    members = group_students(
        current.repo, assessment["group_id"], assessment["graded_on"]
    )
    grades = current.repo.table("student_grades")
    existing = [
        dict(row)
        for row in current.repo.db.execute(
            select(grades.c.id, grades.c.student_id, grades.c.status)
            .where(
                grades.c.assessment_id == assessment["id"],
                grades.c.student_id.in_(ids),
                grades.c.status != "withdrawn",
            )
            .order_by(grades.c.student_id, grades.c.id)
        ).mappings()
    ]
    already_graded = {row["student_id"] for row in existing}
    outcome_table = current.repo.table("grading_assessment_outcomes")
    outcomes = [
        dict(row)
        for row in current.repo.db.execute(
            select(
                outcome_table.c.id,
                outcome_table.c.student_id,
                outcome_table.c.status,
                outcome_table.c.updated_at,
            )
            .where(
                outcome_table.c.assessment_id == assessment["id"],
                outcome_table.c.student_id.in_(ids),
            )
            .order_by(outcome_table.c.student_id, outcome_table.c.id)
        ).mappings()
    ]
    active_outcomes = {row["student_id"] for row in outcomes if row["status"] != "void"}
    audience = set(assessment["recipient_ids"])
    output = []
    for entry in entries:
        conflicts: list[
            Literal[
                "not_in_assessment_audience",
                "not_current_group_member",
                "value_not_in_scale",
                "grade_already_exists",
                "non_grade_outcome_exists",
            ]
        ] = []
        if str(entry.student_id) not in audience:
            conflicts.append("not_in_assessment_audience")
        if entry.student_id not in members:
            conflicts.append("not_current_group_member")
        if entry.value not in assessment["scale"]:
            conflicts.append("value_not_in_scale")
        if entry.student_id in already_graded:
            conflicts.append("grade_already_exists")
        if entry.student_id in active_outcomes:
            conflicts.append("non_grade_outcome_exists")
        output.append(
            BatchGradePreviewEntry(
                student_id=entry.student_id, value=entry.value, conflicts=conflicts
            )
        )
    revision = digest(
        {
            "assessment": assessment,
            "entries": [entry.model_dump(mode="json") for entry in entries],
            "members": sorted(map(str, members & set(ids))),
            "existing": existing,
            "outcomes": outcomes,
        }
    )
    return BatchGradePreview(
        assessment_id=assessment["id"],
        preview_revision=revision,
        confirmation_available=all(not item.conflicts for item in output),
        entries=output,
    )


def permission(actor: AccessContext) -> str:
    return "grading.write" if "grading.write" in actor.permissions else "grading.manage"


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
        return calculate_preview(current, assessment, payload.entries)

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
            preview = calculate_preview(current, assessment, payload.entries)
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
            grades = []
            for entry in payload.entries:
                entity = StudentGrade(
                    assessment_id=assessment_id,
                    group_id=assessment["group_id"],
                    student_id=entry.student_id,
                    subject_id=assessment["subject_id"],
                    period_from=assessment["period_from"],
                    period_to=assessment["period_to"],
                    graded_on=assessment["graded_on"],
                    scale=assessment["scale"],
                    scale_values=assessment["scale_values"],
                    weight=Decimal(str(assessment["weight"])),
                    value=entry.value,
                    comment=entry.comment,
                    created_by=fresh.user.id,
                )
                current.repo.add(entity)
                current.repo.flush()
                audit(current, fresh, "grading.grade_created", entity)
                grades.append(
                    GradeRead.model_validate(
                        view(entity.model_dump())
                        | {"assessment_title": assessment["title"]}
                    )
                )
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


class BatchPublishPreviewInput(DomainInput):
    grade_ids: list[UUID] = Field(min_length=1, max_length=100)


class BatchPublishConfirm(IdempotentCommand):
    grade_ids: list[UUID] = Field(min_length=1, max_length=100)
    expected_preview_revision: str = Field(pattern=r"^[0-9a-f]{64}$")


class GradeReader(DomainRead):
    user_id: UUID
    context: Literal["student", "parent"]
    password_change_required: bool


class PublishPreviewGrade(DomainRead):
    grade_id: UUID
    student_id: UUID
    revision: str
    recipients: list[GradeReader]
    conflicts: list[Literal["grade_not_draft"]]


class BatchPublishPreview(DomainRead):
    assessment_id: UUID
    preview_revision: str
    confirmation_available: bool
    recipient_scope: Literal["eligible_roles_and_current_parent_grants"] = (
        "eligible_roles_and_current_parent_grants"
    )
    active_role_required: Literal[True] = True
    notifications_included: Literal[False] = False
    grades: list[PublishPreviewGrade]


def eligible_readers(
    current: DomainService, assessment: dict[str, Any], rows: list[dict[str, Any]]
) -> dict[UUID, list[GradeReader]]:
    from bod_school.parent_access import ParentAccessSnapshot

    year_id = current.repo.one("teaching_groups", id=assessment["group_id"])[
        "school_year_id"
    ]
    student_ids = {row["student_id"] for row in rows}
    parent_links = current.repo.table("parent_students")
    links = current.repo.db.execute(
        select(parent_links.c.parent_id, parent_links.c.student_id).where(
            parent_links.c.student_id.in_(student_ids)
        )
    ).mappings()
    parents_by_student: dict[UUID, set[UUID]] = {}
    for link in links:
        parents_by_student.setdefault(link["student_id"], set()).add(link["parent_id"])
    identity_ids = student_ids | {
        parent for parents in parents_by_student.values() for parent in parents
    }
    users = current.repo.table("users")
    people = {
        row["id"]: dict(row)
        for row in current.repo.db.execute(
            select(users.c.id, users.c.is_active, users.c.must_change_password).where(
                users.c.id.in_(identity_ids)
            )
        ).mappings()
    }
    role_rows = current.repo.table("user_roles")
    eligible: dict[UUID, set[str]] = {}
    permission_cache: dict[str, bool] = {}
    context_cache: dict[str, str | None] = {}
    for role in current.repo.db.execute(
        select(role_rows.c.user_id, role_rows.c.role_code).where(
            role_rows.c.user_id.in_(identity_ids)
        )
    ).mappings():
        code = role["role_code"]
        if code not in permission_cache:
            permission_cache[code] = (
                "grading.read" in current.access.repo.permission_codes(code)
            )
            context_cache[code] = current.access.repo.role_context(code)
        context = context_cache[code]
        if permission_cache[code] and context in {"student", "parent"}:
            eligible.setdefault(role["user_id"], set()).add(context)
    parent_access: dict[UUID, ParentAccessSnapshot] = {}
    result: dict[UUID, list[GradeReader]] = {}
    for row in rows:
        student_id = row["student_id"]
        readers: list[GradeReader] = []
        student = people.get(student_id)
        if (
            student
            and student["is_active"]
            and "student" in eligible.get(student_id, set())
        ):
            readers.append(
                GradeReader(
                    user_id=student_id,
                    context="student",
                    password_change_required=student["must_change_password"],
                )
            )
        for parent_id in sorted(parents_by_student.get(student_id, set()), key=str):
            parent = people.get(parent_id)
            if (
                not parent
                or not parent["is_active"]
                or "parent" not in eligible.get(parent_id, set())
            ):
                continue
            if parent_id not in parent_access:
                parent_access[parent_id] = ParentAccessSnapshot(current.repo, parent_id)
            if student_id in parent_access[parent_id].students(
                day=row["graded_on"], school_year_id=year_id
            ):
                readers.append(
                    GradeReader(
                        user_id=parent_id,
                        context="parent",
                        password_change_required=parent["must_change_password"],
                    )
                )
        result[student_id] = readers
    return result


def calculate_publish_preview(
    current: DomainService,
    actor: AccessContext,
    assessment: dict[str, Any],
    grade_ids: list[UUID],
) -> BatchPublishPreview:
    from bod_core.domain.workflows import record_revision

    require(
        len(grade_ids) == len(set(grade_ids)),
        "Hodnocení smí být v dávce pouze jednou.",
        reason="assessment_batch_duplicate_grade",
    )
    grade_rows = [
        current.repo.one("student_grades", id=grade_id) for grade_id in grade_ids
    ]
    for row in grade_rows:
        authorize(
            row["assessment_id"] == assessment["id"]
            and (
                "grading.manage" in actor.permissions
                or row["created_by"] == actor.user.id
            ),
            "Hodnocení není dostupné pro tuto dávku.",
        )
    readers_by_student = eligible_readers(current, assessment, grade_rows)
    output = []
    for row in grade_rows:
        student_id = row["student_id"]
        output.append(
            PublishPreviewGrade(
                grade_id=row["id"],
                student_id=student_id,
                revision=record_revision(row),
                recipients=readers_by_student[student_id],
                conflicts=[] if row["status"] == "draft" else ["grade_not_draft"],
            )
        )
    revision = digest(
        {
            "assessment": assessment,
            "grades": [item.model_dump(mode="json") for item in output],
        }
    )
    return BatchPublishPreview(
        assessment_id=assessment["id"],
        preview_revision=revision,
        confirmation_available=all(not item.conflicts for item in output),
        grades=output,
    )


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
    from bod_core.users.models import utcnow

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
            published = []
            now = utcnow()
            for grade_id in payload.grade_ids:
                entity = current.repo.entity(StudentGrade, {"id": grade_id})
                before = entity.model_dump()
                entity.status = "published"
                entity.published_at = now
                entity.updated_at = now
                current.repo.add(entity)
                current.repo.flush()
                audit(current, fresh, "grading.grade_published", entity, before)
                published.append(
                    GradeRead.model_validate(
                        view(entity.model_dump())
                        | {"assessment_title": assessment["title"]}
                    )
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
