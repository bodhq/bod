from datetime import date, datetime, timedelta
from typing import Any, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import authorize, require
from bod_core.domain.workflows import record_revision
from bod_core.operations.schemas import IdempotentCommand
from bod_core.operations.service import digest
from bod_school.audiences import own_students, teaches_group
from bod_school.repository import group_students
from fastapi.encoders import jsonable_encoder
from pydantic import Field

from .calculations import weighted_summary
from .enforcement import active_policies
from .service import view as grade_view


class ClassificationScope(DomainInput):
    group_id: UUID
    subject_id: UUID
    period_from: date
    period_to: date


class ClassificationIntent(ClassificationScope):
    student_id: UUID
    value: str = Field(min_length=1, max_length=100)
    justification: str = Field(min_length=1, max_length=10000)
    previous_id: UUID | None = None
    expected_previous_revision: str | None = Field(
        default=None, pattern=r"^[0-9a-f]{64}$"
    )
    correction_reason: str | None = Field(default=None, min_length=1, max_length=10000)
    source_reference: str | None = Field(default=None, min_length=1, max_length=1000)


class ClassificationConfirm(ClassificationIntent, IdempotentCommand):
    expected_preview_revision: str = Field(pattern=r"^[0-9a-f]{64}$")


class ClassificationIssue(DomainRead):
    code: str
    severity: Literal["error", "warning"] = "error"
    student_id: UUID | None = None
    path: list[str] = Field(default_factory=list)


class ClassificationPreview(DomainRead):
    preview_revision: str
    confirmation_available: bool
    issues: list[ClassificationIssue]
    allowed_values: list[str]
    evidence: dict[str, Any]
    closure_id: UUID | None


class ClassificationRead(DomainRead):
    id: UUID
    student_id: UUID
    student_name: str
    group_id: UUID
    group_name: str
    subject_id: UUID
    subject_name: str
    period_from: date
    period_to: date
    version: int
    previous_id: UUID | None
    closure_id: UUID | None
    value: str
    justification: str
    source_reference: str | None = None
    correction_reason: str | None = None
    decided_by: UUID
    decided_at: datetime
    revision: str
    evidence_revision: str
    evidence: dict[str, Any] | None
    official_decision: Literal[True] = True
    document_issued: Literal[False] = False


def validate_scope(
    repo: DomainRepository, scope: ClassificationScope
) -> dict[str, Any]:
    group = repo.one("teaching_groups", id=scope.group_id)
    year = repo.one("school_years", id=group["school_year_id"])
    repo.one("subjects", id=scope.subject_id)
    require(
        year["starts_on"] <= scope.period_from < scope.period_to <= year["ends_on"],
        "Klasifikační období musí patřit do školního roku skupiny.",
        reason="classification_period_invalid",
    )
    return group


def staff_scope(
    repo: DomainRepository, actor: AccessContext, scope: ClassificationScope
) -> bool:
    return bool(
        {
            "grading.manage",
            "grading.classification.close",
            "grading.classification.correct",
        }
        & actor.permissions
    ) or (
        bool({"grading.classification.decide", "grading.write"} & actor.permissions)
        and teaches_group(
            repo,
            actor,
            scope.group_id,
            scope.period_to - timedelta(days=1),
            scope.subject_id,
        )
    )


def closure_for(
    repo: DomainRepository, scope: ClassificationScope
) -> dict[str, Any] | None:
    rows = repo.rows("grading_classification_closures", **scope.model_dump())
    return rows[0] if rows else None


def scope_rows(
    repo: DomainRepository, table: str, scope: ClassificationScope
) -> list[dict[str, Any]]:
    return repo.rows(
        table,
        group_id=scope.group_id,
        subject_id=scope.subject_id,
        period_from=scope.period_from,
        period_to=scope.period_to,
    )


def student_evidence(
    repo: DomainRepository, scope: ClassificationScope, student_id: UUID
) -> dict[str, Any]:
    group = validate_scope(repo, scope)
    person = repo.one("people", id=student_id)
    subject = repo.one("subjects", id=scope.subject_id)
    all_grades = sorted(
        [
            row
            for row in repo.rows(
                "student_grades",
                group_id=scope.group_id,
                subject_id=scope.subject_id,
                student_id=student_id,
            )
            if scope.period_from <= row["graded_on"] < scope.period_to
        ],
        key=lambda row: str(row["id"]),
    )
    grades = [
        row
        for row in all_grades
        if row["status"] == "published" and row["published_at"] is not None
    ]
    ids = {row["id"] for row in grades}
    retakes = sorted(
        [
            row
            for row in repo.rows("grade_retake_plans")
            if row["status"] == "applied"
            and row["original_grade_id"] in ids
            and row["retake_grade_id"] in ids
        ],
        key=lambda row: str(row["id"]),
    )
    replaced = {row["original_grade_id"] for row in retakes if row["mode"] == "replace"}
    assessments = {
        row["id"]
        for row in repo.rows(
            "grading_assessments", group_id=scope.group_id, subject_id=scope.subject_id
        )
        if scope.period_from <= row["graded_on"] < scope.period_to
    }
    all_outcomes = [
        row
        for row in repo.rows("grading_assessment_outcomes", student_id=student_id)
        if row["assessment_id"] in assessments and row["status"] != "void"
    ]
    outcomes = sorted(
        [
            row
            for row in all_outcomes
            if row["assessment_id"] in assessments
            and row["published_at"] is not None
            and row["status"] != "void"
        ],
        key=lambda row: str(row["id"]),
    )
    policies = active_policies(
        repo,
        group["school_year_id"],
        scope.subject_id,
        scope.period_to - timedelta(days=1),
    )
    return dict(
        jsonable_encoder(
            {
                "scope": scope.model_dump(),
                "student_id": student_id,
                "student": {
                    key: person[key]
                    for key in (
                        "id",
                        "record_code",
                        "first_name",
                        "last_name",
                        "display_name",
                    )
                },
                "group": {key: group[key] for key in ("id", "name", "school_year_id")},
                "subject": {key: subject[key] for key in ("id", "name")},
                "grades": [grade_view(row) for row in grades],
                "excluded_grades": [
                    {
                        "id": row["id"],
                        "status": row["status"],
                        "revision": grade_view(row)["revision"],
                    }
                    for row in all_grades
                    if row not in grades
                ],
                "active_draft_count": sum(
                    row["status"] == "draft" for row in all_grades
                ),
                "outcomes": outcomes,
                "active_outcome_draft_count": sum(
                    row["published_at"] is None for row in all_outcomes
                ),
                "retakes": retakes,
                "policies": [
                    {
                        "id": row["id"],
                        "version": row["version"],
                        "snapshot": row["snapshot"],
                        "classification_values": row["classification_values"],
                    }
                    for row in policies
                ],
                "summary": weighted_summary(grades, replaced),
                "grade_selection": "published_by_graded_on_in_half_open_period",
            }
        )
    )


def latest_decisions(
    repo: DomainRepository, scope: ClassificationScope
) -> dict[UUID, dict[str, Any]]:
    result: dict[UUID, dict[str, Any]] = {}
    for row in sorted(
        scope_rows(repo, "grading_classification_decisions", scope),
        key=lambda row: row["version"],
    ):
        result[row["student_id"]] = row
    return result


def calculate_preview(
    repo: DomainRepository, actor: AccessContext, payload: ClassificationIntent
) -> ClassificationPreview:
    scope = ClassificationScope.model_validate(
        payload.model_dump(include=set(ClassificationScope.model_fields))
    )
    group = validate_scope(repo, scope)
    authorize(staff_scope(repo, actor, scope), "Klasifikace se týká cizí výuky.")
    closure = closure_for(repo, scope)
    if closure:
        authorize(
            "grading.classification.correct" in actor.permissions,
            "Oprava uzávěrky vyžaduje samostatné oprávnění.",
        )
    else:
        authorize(
            "grading.classification.decide" in actor.permissions,
            "Chybí oprávnění schválit klasifikaci.",
        )
    memberships = (
        repo.rows("class_enrollments", class_id=group["source_class_id"])
        if group["membership_mode"] == "class_enrollment"
        else repo.rows("teaching_group_memberships", group_id=group["id"])
    )
    require(
        any(
            row["student_id"] == payload.student_id
            and row["valid_from"] < scope.period_to
            and (row["valid_to"] is None or scope.period_from < row["valid_to"])
            for row in memberships
        ),
        "Žák nebyl v období členem této výuky.",
        reason="classification_student_not_in_group",
    )
    evidence = student_evidence(repo, scope, payload.student_id)
    previous = latest_decisions(repo, scope).get(payload.student_id)
    issues = []
    if (
        previous is None
        and (
            payload.previous_id is not None
            or payload.expected_previous_revision is not None
        )
        or previous is not None
        and (
            previous["id"] != payload.previous_id
            or record_revision(previous) != payload.expected_previous_revision
        )
    ):
        issues.append(
            ClassificationIssue(
                code="classification_previous_revision_required",
                path=["expected_previous_revision"],
            )
        )
    if (
        previous is not None or closure is not None
    ) and payload.correction_reason is None:
        issues.append(
            ClassificationIssue(
                code="classification_correction_reason_required",
                path=["correction_reason"],
            )
        )
    if evidence["active_draft_count"]:
        issues.append(ClassificationIssue(code="classification_unpublished_grades"))
    if evidence["active_outcome_draft_count"]:
        issues.append(ClassificationIssue(code="classification_unpublished_outcomes"))
    policies = evidence["policies"]
    allowed = (
        sorted(
            set.intersection(*(set(row["classification_values"]) for row in policies))
        )
        if policies
        else []
    )
    if not policies:
        issues.append(
            ClassificationIssue(code="classification_approved_policy_required")
        )
    if payload.value not in allowed:
        issues.append(
            ClassificationIssue(code="classification_value_not_allowed", path=["value"])
        )
    revision = digest(
        {
            "intent": payload.model_dump(),
            "evidence": evidence,
            "previous": previous,
            "closure": closure,
        }
    )
    return ClassificationPreview(
        preview_revision=revision,
        confirmation_available=not issues,
        issues=issues,
        allowed_values=allowed,
        evidence=evidence,
        closure_id=closure["id"] if closure else None,
    )


def decision_view(
    repo: DomainRepository, actor: AccessContext, row: dict[str, Any]
) -> dict[str, Any]:
    scope = ClassificationScope.model_validate(
        {key: row[key] for key in ClassificationScope.model_fields}
    )
    group = validate_scope(repo, scope)
    staff = staff_scope(repo, actor, scope)
    authorize(
        staff
        or (
            "grading.read" in actor.permissions
            and row["student_id"]
            in own_students(
                repo,
                actor,
                day=row["period_to"] - timedelta(days=1),
                school_year_id=group["school_year_id"],
            )
        ),
        "K rozhodnutí nemáš přístup.",
    )
    person = row["evidence"]["student"]
    name = (
        person["display_name"]
        or " ".join(
            part for part in (person["first_name"], person["last_name"]) if part
        )
        or person["record_code"]
    )
    return row | {
        "student_name": name,
        "group_name": row["evidence"]["group"]["name"],
        "subject_name": row["evidence"]["subject"]["name"],
        "revision": record_revision(row),
        "evidence_revision": digest(row["evidence"]),
        "evidence": row["evidence"] if staff else None,
        "correction_reason": row.get("correction_reason") if staff else None,
    }


def permission(actor: AccessContext) -> str:
    return next(
        (
            code
            for code in (
                "grading.classification.correct",
                "grading.classification.decide",
                "grading.classification.close",
                "grading.manage",
                "grading.write",
                "grading.read",
            )
            if code in actor.permissions
        ),
        "grading.read",
    )


class ClosureConfirm(ClassificationScope, IdempotentCommand):
    expected_preview_revision: str = Field(pattern=r"^[0-9a-f]{64}$")
    reason: str = Field(min_length=1, max_length=10000)


class ClosurePreview(DomainRead):
    preview_revision: str
    confirmation_available: bool
    issues: list[ClassificationIssue]
    student_ids: list[UUID]
    decision_ids: list[UUID]
    coverage: Literal["end_of_period_group_roster"] = "end_of_period_group_roster"


class ClosureRead(DomainRead):
    id: UUID
    group_id: UUID
    subject_id: UUID
    period_from: date
    period_to: date
    snapshot: dict[str, Any]
    reason: str
    closed_by: UUID
    closed_at: datetime
    revision: str
    status: Literal["closed"] = "closed"


def calculate_closure(
    repo: DomainRepository, payload: ClassificationScope
) -> tuple[ClosurePreview, dict[str, Any]]:
    validate_scope(repo, payload)
    roster = sorted(
        group_students(repo, payload.group_id, payload.period_to - timedelta(days=1)),
        key=str,
    )
    decisions = latest_decisions(repo, payload)
    issues = []
    evidence = {}
    if not roster:
        issues.append(ClassificationIssue(code="classification_roster_empty"))
    if closure_for(repo, payload):
        issues.append(ClassificationIssue(code="classification_already_closed"))
    for identity in roster:
        current = student_evidence(repo, payload, identity)
        evidence[str(identity)] = current
        if identity not in decisions:
            issues.append(
                ClassificationIssue(
                    code="classification_decision_missing", student_id=identity
                )
            )
        elif digest(decisions[identity]["evidence"]) != digest(current):
            issues.append(
                ClassificationIssue(
                    code="classification_decision_evidence_stale", student_id=identity
                )
            )
        if current["active_draft_count"]:
            issues.append(
                ClassificationIssue(
                    code="classification_unpublished_grades", student_id=identity
                )
            )
        if current["active_outcome_draft_count"]:
            issues.append(
                ClassificationIssue(
                    code="classification_unpublished_outcomes", student_id=identity
                )
            )
    snapshot = jsonable_encoder(
        {
            "scope": payload.model_dump(),
            "roster": roster,
            "decisions": [
                decisions[identity] for identity in roster if identity in decisions
            ],
            "evidence": evidence,
            "coverage": "end_of_period_group_roster",
        }
    )
    return ClosurePreview(
        preview_revision=digest(
            snapshot | {"issues": [item.model_dump(mode="json") for item in issues]}
        ),
        confirmation_available=not issues,
        issues=issues,
        student_ids=roster,
        decision_ids=[
            decisions[identity]["id"] for identity in roster if identity in decisions
        ],
    ), snapshot


class ClosureLine(DomainRead):
    student_id: UUID
    student_name: str
    group_name: str
    subject_name: str
    value: str
    decision_id: UUID
    previous_id: UUID | None
    version: int
    evidence_revision: str
    decided_at: datetime


class ClosureExtract(ClassificationScope):
    closure_id: UUID
    closure_revision: str
    variant: Literal["original", "corrected"]
    lines: list[ClosureLine]
    document_issued: Literal[False] = False
