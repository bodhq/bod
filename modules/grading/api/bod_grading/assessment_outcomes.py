from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from bod_core.access.repository import AccessError
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import DomainService, authorize, require
from bod_core.domain.workflows import record_revision
from bod_core.operations.schemas import IdempotentCommand
from bod_core.operations.service import digest
from bod_school.repository import group_students
from pydantic import Field
from sqlalchemy import select

from .assessment_batch import GradeReader, eligible_readers
from .enforcement import require_open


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


class BatchOutcomeEntry(DomainInput):
    student_id: UUID
    status: Literal["absent", "not_graded"]
    note: str | None = Field(default=None, max_length=10000)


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
    validation_issues: list[dict[str, Any]] = Field(default_factory=list)
    assessment_id: UUID
    preview_revision: str
    confirmation_available: bool
    entries: list[BatchOutcomePreviewEntry]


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
    validation_issues: list[dict[str, Any]] = Field(default_factory=list)
    assessment_id: UUID
    preview_revision: str
    confirmation_available: bool
    recipient_scope: Literal["eligible_roles_and_current_parent_grants"] = (
        "eligible_roles_and_current_parent_grants"
    )
    active_role_required: Literal[True] = True
    notifications_included: Literal[False] = False
    outcomes: list[OutcomePublicationEntry]


def closure_issues(
    current: DomainService, assessment: dict[str, Any]
) -> list[dict[str, Any]]:
    try:
        require_open(current.repo, assessment)
    except AccessError as issue:
        return [
            {
                "code": issue.code.value,
                "reason": issue.reason,
                "context": issue.context or {},
            }
        ]
    return []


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
    validation_issues = closure_issues(current, assessment)
    revision = digest(
        {
            "assessment": assessment,
            "validation_issues": validation_issues,
            "outcomes": [item.model_dump(mode="json") for item in output],
        }
    )
    return OutcomePublicationPreview(
        assessment_id=assessment["id"],
        preview_revision=revision,
        confirmation_available=all(not item.conflicts for item in output)
        and not validation_issues,
        validation_issues=validation_issues,
        outcomes=output,
    )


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
    validation_issues = closure_issues(current, assessment)
    revision = digest(
        {
            "assessment": assessment,
            "validation_issues": validation_issues,
            "entries": [entry.model_dump(mode="json") for entry in entries],
            "members": sorted(map(str, members & set(ids))),
            "grades": grades,
            "outcomes": outcomes,
        }
    )
    return BatchOutcomePreview(
        assessment_id=assessment["id"],
        preview_revision=revision,
        confirmation_available=all(not row.conflicts for row in output)
        and not validation_issues,
        validation_issues=validation_issues,
        entries=output,
    )


def view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {
        "revision": record_revision(row),
        "published": row.get("published_at") is not None,
    }


class SetOutcome(IdempotentCommand):
    student_id: UUID
    status: Literal["absent", "not_graded", "void"]
    note: str | None = Field(default=None, max_length=10000)
    reason: str = Field(min_length=1, max_length=1000)
    expected_revision: str | None = Field(default=None, pattern=r"^[0-9a-f]{64}$")


class PublishedOutcomeRead(DomainRead):
    assessment_id: UUID
    student_id: UUID
    status: Literal["absent", "not_graded"]
    published_at: datetime


class BatchOutcomePreviewInput(DomainInput):
    entries: list[BatchOutcomeEntry] = Field(min_length=1, max_length=100)


class BatchOutcomeConfirm(IdempotentCommand):
    entries: list[BatchOutcomeEntry] = Field(min_length=1, max_length=100)
    expected_preview_revision: str = Field(pattern=r"^[0-9a-f]{64}$")
    reason: str = Field(min_length=1, max_length=1000)


class BatchOutcomeResult(DomainRead):
    assessment_id: UUID
    outcomes: list[OutcomeRead]


class BatchOutcomePublishInput(DomainInput):
    outcome_ids: list[UUID] = Field(min_length=1, max_length=100)


class BatchOutcomePublishConfirm(IdempotentCommand):
    outcome_ids: list[UUID] = Field(min_length=1, max_length=100)
    expected_preview_revision: str = Field(pattern=r"^[0-9a-f]{64}$")
