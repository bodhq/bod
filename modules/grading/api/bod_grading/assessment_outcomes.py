from datetime import datetime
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
from bod_core.domain.workflows import check_revision, record_revision, service
from bod_core.operations.service import (
    IdempotentCommand,
    RevisionCommand,
    digest,
    execute,
    reject,
)
from bod_core.users.models import utcnow
from bod_school.audiences import own_students
from bod_school.repository import group_students
from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import select

from .assessment_batch import (
    GradeReader,
    eligible_readers,
    permission,
    require_assessment_access,
)
from .models import Assessment, AssessmentOutcome

router = APIRouter(
    prefix="/grading/assessments",
    tags=["grading assessment outcomes"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class SetOutcome(IdempotentCommand):
    student_id: UUID
    status: Literal["absent", "not_graded", "void"]
    note: str | None = Field(default=None, max_length=10000)
    reason: str = Field(min_length=1, max_length=1000)
    expected_revision: str | None = Field(default=None, pattern=r"^[0-9a-f]{64}$")


class OutcomeRead(DomainRead):
    id: UUID
    assessment_id: UUID
    student_id: UUID
    status: Literal["absent", "not_graded", "void"]
    note: str | None
    created_by: UUID
    updated_by: UUID
    created_at: datetime
    updated_at: datetime
    revision: str
    published: bool = False
    published_at: datetime | None = None


class PublishedOutcomeRead(DomainRead):
    assessment_id: UUID
    student_id: UUID
    status: Literal["absent", "not_graded"]
    published_at: datetime


class BatchOutcomeEntry(DomainInput):
    student_id: UUID
    status: Literal["absent", "not_graded"]
    note: str | None = Field(default=None, max_length=10000)


class BatchOutcomePreviewInput(DomainInput):
    entries: list[BatchOutcomeEntry] = Field(min_length=1, max_length=100)


class BatchOutcomeConfirm(IdempotentCommand):
    entries: list[BatchOutcomeEntry] = Field(min_length=1, max_length=100)
    expected_preview_revision: str = Field(pattern=r"^[0-9a-f]{64}$")
    reason: str = Field(min_length=1, max_length=1000)


class BatchOutcomePreviewEntry(DomainRead):
    student_id: UUID
    status: Literal["absent", "not_graded"]
    operation: Literal["create", "reactivate", "conflict"]
    conflicts: list[
        Literal[
            "not_in_assessment_audience",
            "not_current_group_member",
            "grade_already_exists",
            "outcome_already_exists",
        ]
    ]


class BatchOutcomePreview(DomainRead):
    assessment_id: UUID
    preview_revision: str
    confirmation_available: bool
    entries: list[BatchOutcomePreviewEntry]


class BatchOutcomeResult(DomainRead):
    assessment_id: UUID
    outcomes: list[OutcomeRead]


class BatchOutcomePublishInput(DomainInput):
    outcome_ids: list[UUID] = Field(min_length=1, max_length=100)


class BatchOutcomePublishConfirm(IdempotentCommand):
    outcome_ids: list[UUID] = Field(min_length=1, max_length=100)
    expected_preview_revision: str = Field(pattern=r"^[0-9a-f]{64}$")


class OutcomePublicationEntry(DomainRead):
    outcome_id: UUID
    student_id: UUID
    status: Literal["absent", "not_graded", "void"]
    revision: str
    recipients: list[GradeReader]
    conflicts: list[
        Literal[
            "outcome_void", "outcome_already_published", "not_in_assessment_audience"
        ]
    ]


class OutcomePublicationPreview(DomainRead):
    assessment_id: UUID
    preview_revision: str
    confirmation_available: bool
    recipient_scope: Literal["eligible_roles_and_current_parent_grants"] = (
        "eligible_roles_and_current_parent_grants"
    )
    active_role_required: Literal[True] = True
    notifications_included: Literal[False] = False
    outcomes: list[OutcomePublicationEntry]


def calculate_outcome_publication(
    current: DomainService, assessment: dict[str, Any], outcome_ids: list[UUID]
) -> OutcomePublicationPreview:
    require(
        assessment["status"] == "published",
        "Zadání musí být zveřejněné.",
        reason="assessment_not_published",
    )
    require(
        len(outcome_ids) == len(set(outcome_ids)),
        "Výsledek smí být v dávce pouze jednou.",
        reason="assessment_batch_duplicate_outcome",
    )
    rows = [
        current.repo.one("grading_assessment_outcomes", id=identity)
        for identity in outcome_ids
    ]
    for row in rows:
        authorize(
            row["assessment_id"] == assessment["id"],
            "Výsledek nepatří k tomuto zadání.",
        )
    readers = eligible_readers(
        current,
        assessment,
        [row | {"graded_on": assessment["graded_on"]} for row in rows],
    )
    output = []
    for row in rows:
        conflicts: list[
            Literal[
                "outcome_void",
                "outcome_already_published",
                "not_in_assessment_audience",
            ]
        ] = []
        if row["status"] == "void":
            conflicts.append("outcome_void")
        if row["published_at"] is not None:
            conflicts.append("outcome_already_published")
        if str(row["student_id"]) not in assessment["recipient_ids"]:
            conflicts.append("not_in_assessment_audience")
        output.append(
            OutcomePublicationEntry(
                outcome_id=row["id"],
                student_id=row["student_id"],
                status=row["status"],
                revision=record_revision(row),
                recipients=readers[row["student_id"]],
                conflicts=conflicts,
            )
        )
    revision = digest(
        {
            "assessment": assessment,
            "outcomes": [item.model_dump(mode="json") for item in output],
        }
    )
    return OutcomePublicationPreview(
        assessment_id=assessment["id"],
        preview_revision=revision,
        confirmation_available=all(not item.conflicts for item in output),
        outcomes=output,
    )


@router.post(
    "/{assessment_id}/batch-outcomes-publish-preview",
    response_model=OutcomePublicationPreview,
)
def preview_outcome_publication(
    assessment_id: UUID,
    payload: BatchOutcomePublishInput,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "grading_assessments", Assessment, "grading.write")

    def read(fresh: AccessContext) -> OutcomePublicationPreview:
        assessment = require_assessment_access(current, fresh, assessment_id)
        return calculate_outcome_publication(current, assessment, payload.outcome_ids)

    return current.transaction(actor, permission(actor), read)


@router.post(
    "/{assessment_id}/batch-outcomes-publish", response_model=BatchOutcomeResult
)
def publish_outcome_batch(
    assessment_id: UUID,
    payload: BatchOutcomePublishConfirm,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "grading_assessments", Assessment, "grading.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        assessment = require_assessment_access(current, fresh, assessment_id)
        for identity in payload.outcome_ids:
            row = current.repo.one("grading_assessment_outcomes", id=identity)
            authorize(
                row["assessment_id"] == assessment["id"],
                "Výsledek nepatří k tomuto zadání.",
            )

        def apply() -> dict[str, Any]:
            assessment = require_assessment_access(current, fresh, assessment_id)
            preview = calculate_outcome_publication(
                current, assessment, payload.outcome_ids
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
            now = utcnow()
            published = []
            for identity in payload.outcome_ids:
                entity = current.repo.entity(AssessmentOutcome, {"id": identity})
                before = entity.model_dump(mode="json")
                entity.published_at = now
                entity.updated_at = now
                entity.updated_by = fresh.user.id
                current.repo.add(entity)
                current.repo.flush()
                current.access.repo.audit(
                    fresh,
                    "grading.assessment_outcome_published",
                    "grading_assessment_outcomes",
                    str(entity.id),
                    before=before,
                    after=entity.model_dump(mode="json"),
                    operation="updated",
                )
                published.append(OutcomeRead.model_validate(view(entity.model_dump())))
            return BatchOutcomeResult(
                assessment_id=assessment_id, outcomes=published
            ).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "grading.assessment_batch_outcomes_publish",
            assessment_id,
            apply,
        )

    return current.transaction(actor, permission(actor), action)


def calculate_outcome_preview(
    current: DomainService, assessment: dict[str, Any], entries: list[BatchOutcomeEntry]
) -> BatchOutcomePreview:
    require(
        assessment["status"] == "published",
        "Zadání musí být zveřejněné.",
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
    grade_table = current.repo.table("student_grades")
    outcome_table = current.repo.table("grading_assessment_outcomes")
    grades = [
        dict(row)
        for row in current.repo.db.execute(
            select(grade_table.c.id, grade_table.c.student_id, grade_table.c.status)
            .where(
                grade_table.c.assessment_id == assessment["id"],
                grade_table.c.student_id.in_(ids),
                grade_table.c.status != "withdrawn",
            )
            .order_by(grade_table.c.student_id, grade_table.c.id)
        ).mappings()
    ]
    outcomes = [
        dict(row)
        for row in current.repo.db.execute(
            select(outcome_table)
            .where(
                outcome_table.c.assessment_id == assessment["id"],
                outcome_table.c.student_id.in_(ids),
            )
            .order_by(outcome_table.c.student_id, outcome_table.c.id)
        ).mappings()
    ]
    graded = {row["student_id"] for row in grades}
    existing = {row["student_id"]: row for row in outcomes}
    audience = set(assessment["recipient_ids"])
    output = []
    for entry in entries:
        conflicts: list[
            Literal[
                "not_in_assessment_audience",
                "not_current_group_member",
                "grade_already_exists",
                "outcome_already_exists",
            ]
        ] = []
        if str(entry.student_id) not in audience:
            conflicts.append("not_in_assessment_audience")
        if entry.student_id not in members:
            conflicts.append("not_current_group_member")
        if entry.student_id in graded:
            conflicts.append("grade_already_exists")
        prior = existing.get(entry.student_id)
        if prior is not None and prior["status"] != "void":
            conflicts.append("outcome_already_exists")
        output.append(
            BatchOutcomePreviewEntry(
                student_id=entry.student_id,
                status=entry.status,
                operation="conflict"
                if conflicts
                else "reactivate"
                if prior
                else "create",
                conflicts=conflicts,
            )
        )
    revision = digest(
        {
            "assessment": assessment,
            "entries": [entry.model_dump(mode="json") for entry in entries],
            "members": sorted(map(str, members & set(ids))),
            "grades": grades,
            "outcomes": outcomes,
        }
    )
    return BatchOutcomePreview(
        assessment_id=assessment["id"],
        preview_revision=revision,
        confirmation_available=all(not row.conflicts for row in output),
        entries=output,
    )


@router.post(
    "/{assessment_id}/batch-outcomes-preview", response_model=BatchOutcomePreview
)
def preview_outcome_batch(
    assessment_id: UUID,
    payload: BatchOutcomePreviewInput,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "grading_assessments", Assessment, "grading.write")

    def read(fresh: AccessContext) -> BatchOutcomePreview:
        assessment = require_assessment_access(current, fresh, assessment_id)
        return calculate_outcome_preview(current, assessment, payload.entries)

    return current.transaction(actor, permission(actor), read)


@router.post(
    "/{assessment_id}/batch-outcomes",
    response_model=BatchOutcomeResult,
    status_code=201,
)
def create_outcome_batch(
    assessment_id: UUID,
    payload: BatchOutcomeConfirm,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "grading_assessments", Assessment, "grading.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        require_assessment_access(current, fresh, assessment_id)

        def apply() -> dict[str, Any]:
            assessment = require_assessment_access(current, fresh, assessment_id)
            preview = calculate_outcome_preview(current, assessment, payload.entries)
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
            created = []
            for entry in payload.entries:
                prior = current.repo.rows(
                    "grading_assessment_outcomes",
                    assessment_id=assessment_id,
                    student_id=entry.student_id,
                )
                if prior:
                    entity = current.repo.entity(
                        AssessmentOutcome, {"id": prior[0]["id"]}
                    )
                    before = entity.model_dump(mode="json")
                    entity.status = entry.status
                    entity.note = entry.note
                    entity.updated_by = fresh.user.id
                    entity.updated_at = utcnow()
                    entity.published_at = None
                else:
                    before = None
                    entity = AssessmentOutcome(
                        assessment_id=assessment_id,
                        student_id=entry.student_id,
                        status=entry.status,
                        note=entry.note,
                        created_by=fresh.user.id,
                        updated_by=fresh.user.id,
                    )
                current.repo.add(entity)
                current.repo.flush()
                current.access.repo.audit(
                    fresh,
                    "grading.assessment_outcome_changed",
                    "grading_assessment_outcomes",
                    str(entity.id),
                    before=before,
                    after=entity.model_dump(mode="json") | {"reason": payload.reason},
                    operation="updated" if before else "created",
                )
                created.append(OutcomeRead.model_validate(view(entity.model_dump())))
            return BatchOutcomeResult(
                assessment_id=assessment_id, outcomes=created
            ).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "grading.assessment_batch_outcomes",
            assessment_id,
            apply,
        )

    return current.transaction(actor, permission(actor), action)


def view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {
        "revision": record_revision(row),
        "published": row.get("published_at") is not None,
    }


@router.post("/{assessment_id}/outcomes", response_model=OutcomeRead)
def set_outcome(
    assessment_id: UUID,
    payload: SetOutcome,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "grading_assessments", Assessment, "grading.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        require_assessment_access(current, fresh, assessment_id)

        def apply() -> dict[str, Any]:
            assessment = require_assessment_access(current, fresh, assessment_id)
            require(
                assessment["status"] == "published",
                "Zadání musí být zveřejněné.",
                reason="assessment_not_published",
            )
            rows = current.repo.rows(
                "grading_assessment_outcomes",
                assessment_id=assessment_id,
                student_id=payload.student_id,
            )
            if rows:
                current_revision = record_revision(rows[0])
                if payload.expected_revision != current_revision:
                    reject(
                        "stale_revision",
                        "Výsledek se změnil; načti aktuální stav.",
                        current_revision=current_revision,
                    )
                entity = current.repo.entity(AssessmentOutcome, {"id": rows[0]["id"]})
                before = entity.model_dump(mode="json")
            else:
                require(
                    payload.expected_revision is None and payload.status != "void",
                    "Pro nový výsledek nezadávej revizi ani stav zrušeno.",
                )
                entity = AssessmentOutcome(
                    assessment_id=assessment_id,
                    student_id=payload.student_id,
                    status=payload.status,
                    note=payload.note,
                    created_by=fresh.user.id,
                    updated_by=fresh.user.id,
                )
                before = None
            if payload.status != "void":
                require(
                    str(payload.student_id) in assessment["recipient_ids"]
                    and payload.student_id
                    in group_students(
                        current.repo, assessment["group_id"], assessment["graded_on"]
                    ),
                    "Žák není oprávněným příjemcem zadání v dané skupině.",
                    reason="assessment_outcome_student_invalid",
                )
                require(
                    not any(
                        row["status"] != "withdrawn"
                        for row in current.repo.rows(
                            "student_grades",
                            assessment_id=assessment_id,
                            student_id=payload.student_id,
                        )
                    ),
                    "Žák již má pro toto zadání známku.",
                    reason="assessment_outcome_grade_exists",
                )
            entity.status = payload.status
            entity.note = payload.note
            entity.published_at = None
            entity.updated_by = fresh.user.id
            entity.updated_at = utcnow()
            current.repo.add(entity)
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "grading.assessment_outcome_changed",
                "grading_assessment_outcomes",
                str(entity.id),
                before=before,
                after=entity.model_dump(mode="json") | {"reason": payload.reason},
                operation="updated" if before else "created",
            )
            return OutcomeRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo,
            fresh,
            payload,
            "grading.assessment_outcome_set",
            assessment_id,
            apply,
        )

    return current.transaction(actor, permission(actor), action)


@router.post(
    "/{assessment_id}/outcomes/{student_id}/publish", response_model=OutcomeRead
)
def publish_outcome(
    assessment_id: UUID,
    student_id: UUID,
    payload: RevisionCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "grading_assessments", Assessment, "grading.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        require_assessment_access(current, fresh, assessment_id)

        def apply() -> dict[str, Any]:
            assessment = require_assessment_access(current, fresh, assessment_id)
            require(
                assessment["status"] == "published",
                "Zadání musí být zveřejněné.",
                reason="assessment_not_published",
            )
            row = current.repo.one(
                "grading_assessment_outcomes",
                assessment_id=assessment_id,
                student_id=student_id,
            )
            entity = current.repo.entity(AssessmentOutcome, {"id": row["id"]})
            before = entity.model_dump()
            before_json = entity.model_dump(mode="json")
            check_revision(payload, before)
            require(
                entity.status != "void",
                "Zrušený výsledek nelze zveřejnit.",
                reason="assessment_outcome_void",
            )
            require(
                entity.published_at is None,
                "Výsledek je již zveřejněný.",
                reason="assessment_outcome_already_published",
            )
            entity.published_at = utcnow()
            entity.updated_at = utcnow()
            entity.updated_by = fresh.user.id
            current.repo.add(entity)
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "grading.assessment_outcome_published",
                "grading_assessment_outcomes",
                str(entity.id),
                before=before_json,
                after=entity.model_dump(mode="json"),
                operation="updated",
            )
            return OutcomeRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo,
            fresh,
            payload,
            "grading.assessment_outcome_publish",
            {"assessment_id": assessment_id, "student_id": student_id},
            apply,
        )

    return current.transaction(actor, permission(actor), action)


@router.get(
    "/{assessment_id}/published-outcomes", response_model=list[PublishedOutcomeRead]
)
def published_outcomes(
    assessment_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "grading_assessments", Assessment, "grading.read")

    def read(fresh: AccessContext) -> list[PublishedOutcomeRead]:
        assessment = current.repo.one("grading_assessments", id=assessment_id)
        group = current.repo.one("teaching_groups", id=assessment["group_id"])
        students = own_students(
            current.repo,
            fresh,
            day=assessment["graded_on"],
            school_year_id=group["school_year_id"],
        )
        students = {
            student
            for student in students
            if str(student) in assessment["recipient_ids"]
        }
        authorize(
            assessment["status"] == "published" and bool(students),
            "K výsledkům tohoto zadání nemáš přístup.",
        )
        table = current.repo.table("grading_assessment_outcomes")
        rows = current.repo.db.execute(
            select(table)
            .where(
                table.c.assessment_id == assessment_id,
                table.c.student_id.in_(students),
                table.c.published_at.is_not(None),
                table.c.status.in_(["absent", "not_graded"]),
            )
            .order_by(table.c.student_id)
        ).mappings()
        return [PublishedOutcomeRead.model_validate(dict(row)) for row in rows]

    return current.transaction(actor, "grading.read", read)


@router.get("/{assessment_id}/outcomes", response_model=list[OutcomeRead])
def list_outcomes(
    assessment_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    include_void: bool = False,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, "grading_assessments", Assessment, "grading.write")

    def read(fresh: AccessContext) -> list[OutcomeRead]:
        require_assessment_access(current, fresh, assessment_id)
        table = current.repo.table("grading_assessment_outcomes")
        query = select(table).where(table.c.assessment_id == assessment_id)
        if not include_void:
            query = query.where(table.c.status != "void")
        rows = current.repo.db.execute(
            query.order_by(table.c.student_id, table.c.id).offset(offset).limit(limit)
        ).mappings()
        return [OutcomeRead.model_validate(view(dict(row))) for row in rows]

    return current.transaction(actor, permission(actor), read)
