from decimal import Decimal
from typing import Any, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import DomainService, authorize, require
from bod_core.domain.workflows import audit
from bod_core.operations.schemas import IdempotentCommand
from bod_core.operations.service import digest, preview_validation
from bod_school.audiences import teaches_group
from bod_school.repository import group_students
from pydantic import Field
from sqlalchemy import select

from .enforcement import enforcement_revision
from .models import StudentGrade
from .schemas import GradeRead
from .service import view


class BatchGradeEntry(DomainInput):
    student_id: UUID
    value: str = Field(min_length=1, max_length=100)
    comment: str | None = Field(default=None, max_length=10000)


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
    validation_issues: list[dict[str, Any]] = Field(default_factory=list)
    entries: list[BatchGradePreviewEntry]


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


def persist_batch_grades(
    current: DomainService,
    fresh: AccessContext,
    assessment: dict[str, Any],
    entries: list[BatchGradeEntry],
) -> list[GradeRead]:
    grades = []
    for entry in entries:
        entity = StudentGrade(
            assessment_id=assessment["id"],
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
                view(entity.model_dump()) | {"assessment_title": assessment["title"]}
            )
        )
    return grades


def calculate_preview(
    current: DomainService,
    assessment: dict[str, Any],
    entries: list[BatchGradeEntry],
    actor: AccessContext,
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
    validation_issues = []
    if all(not item.conflicts for item in output):
        issue = preview_validation(
            current.repo,
            lambda: persist_batch_grades(current, actor, assessment, entries),
        )
        if issue:
            validation_issues.append(
                {
                    "code": issue.code.value,
                    "reason": issue.reason,
                    "context": issue.context or {},
                }
            )
    revision = digest(
        {
            "assessment": assessment,
            "entries": [entry.model_dump(mode="json") for entry in entries],
            "members": sorted(map(str, members & set(ids))),
            "existing": existing,
            "outcomes": outcomes,
            "enforcement_revision": enforcement_revision(
                current.repo, assessment["group_id"]
            ),
            "validation_issues": validation_issues,
        }
    )
    return BatchGradePreview(
        assessment_id=assessment["id"],
        preview_revision=revision,
        confirmation_available=all(not item.conflicts for item in output)
        and not validation_issues,
        entries=output,
        validation_issues=validation_issues,
    )


def permission(actor: AccessContext) -> str:
    return "grading.write" if "grading.write" in actor.permissions else "grading.manage"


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
    validation_issues: list[dict[str, Any]] = Field(default_factory=list)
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
            select(
                users.c.person_id.label("id"),
                users.c.id.label("account_id"),
                users.c.is_active,
                users.c.must_change_password,
            ).where(users.c.person_id.in_(identity_ids))
        ).mappings()
    }
    person_for_account = {
        row["account_id"]: identity for identity, row in people.items()
    }
    role_rows = current.repo.table("user_roles")
    eligible: dict[UUID, set[str]] = {}
    permission_cache: dict[str, bool] = {}
    context_cache: dict[str, str | None] = {}
    for role in current.repo.db.execute(
        select(role_rows.c.user_id, role_rows.c.role_code).where(
            role_rows.c.user_id.in_(set(person_for_account))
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
            eligible.setdefault(person_for_account[role["user_id"]], set()).add(context)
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
                    user_id=student["account_id"],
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
                        user_id=parent["account_id"],
                        context="parent",
                        password_change_required=parent["must_change_password"],
                    )
                )
        result[student_id] = readers
    return result


def persist_batch_publication(
    current: DomainService,
    fresh: AccessContext,
    assessment: dict[str, Any],
    grade_ids: list[UUID],
) -> list[GradeRead]:
    from bod_core.users.models import utcnow

    published = []
    now = utcnow()
    for grade_id in grade_ids:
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
                view(entity.model_dump()) | {"assessment_title": assessment["title"]}
            )
        )
    return published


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
    validation_issues = []
    if all(not item.conflicts for item in output):
        issue = preview_validation(
            current.repo,
            lambda: persist_batch_publication(current, actor, assessment, grade_ids),
        )
        if issue:
            validation_issues.append(
                {
                    "code": issue.code.value,
                    "reason": issue.reason,
                    "context": issue.context or {},
                }
            )
    revision = digest(
        {
            "assessment": assessment,
            "grades": [item.model_dump(mode="json") for item in output],
            "enforcement_revision": enforcement_revision(
                current.repo, assessment["group_id"]
            ),
            "validation_issues": validation_issues,
        }
    )
    return BatchPublishPreview(
        assessment_id=assessment["id"],
        preview_revision=revision,
        confirmation_available=all(not item.conflicts for item in output)
        and not validation_issues,
        grades=output,
        validation_issues=validation_issues,
    )


class BatchGradePreviewInput(DomainInput):
    entries: list[BatchGradeEntry] = Field(min_length=1, max_length=100)


class BatchGradeConfirm(IdempotentCommand):
    entries: list[BatchGradeEntry] = Field(min_length=1, max_length=100)
    expected_preview_revision: str = Field(pattern=r"^[0-9a-f]{64}$")


class BatchGradeResult(DomainRead):
    assessment_id: UUID
    grades: list[GradeRead]


class BatchPublishPreviewInput(DomainInput):
    grade_ids: list[UUID] = Field(min_length=1, max_length=100)


class BatchPublishConfirm(IdempotentCommand):
    grade_ids: list[UUID] = Field(min_length=1, max_length=100)
    expected_preview_revision: str = Field(pattern=r"^[0-9a-f]{64}$")
