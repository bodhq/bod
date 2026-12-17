from datetime import date
from decimal import Decimal
from typing import Any
from uuid import UUID

from bod_core.access.repository import AccessRepository
from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import instant, require
from bod_core.operations.service import digest, reject
from bod_core.users.models import utcnow
from sqlalchemy import inspect
from sqlmodel import Session

from .models import (
    ApprovedGradingPolicy,
    Assessment,
    AssessmentOutcome,
    ClassificationClosure,
    ClassificationDecision,
    GradeRetakePlan,
    GradingPolicyException,
    StudentGrade,
)


def active_policies(
    repo: DomainRepository, school_year_id: UUID, subject_id: UUID, day: date
) -> list[dict[str, Any]]:
    rows = [
        row
        for row in repo.rows("approved_grading_policies", school_year_id=school_year_id)
        if row["subject_id"] in {None, subject_id}
        and row["effective_from"] <= day < row["effective_to"]
    ]
    result: dict[UUID | None, dict[str, Any]] = {}
    for row in sorted(rows, key=lambda item: (item["version"], str(item["id"]))):
        result[row["subject_id"]] = row
    return sorted(
        result.values(),
        key=lambda item: (str(item["subject_id"] or ""), str(item["id"])),
    )


def grade_signature(row: dict[str, Any]) -> str:
    keys = (
        "group_id",
        "student_id",
        "subject_id",
        "period_from",
        "period_to",
        "graded_on",
        "scale",
        "scale_values",
        "assessment_id",
        "value",
    )
    return digest(
        {key: row[key] for key in keys}
        | {"weight": str(Decimal(str(row["weight"])).quantize(Decimal("0.0001")))}
    )


def policy_findings(
    policy: dict[str, Any], row: dict[str, Any]
) -> list[dict[str, Any]]:
    rules = policy["snapshot"]["constraints"]
    weight = Decimal(str(row["weight"]))
    findings = []
    for code, field, invalid in [
        ("weight_below_minimum", "weight", weight < Decimal(rules["min_weight"])),
        ("weight_above_maximum", "weight", weight > Decimal(rules["max_weight"])),
        (
            "scale_value_not_allowed",
            "scale",
            not set(row["scale"]) <= set(rules["allowed_values"]),
        ),
    ]:
        if invalid:
            findings.append(
                {
                    "code": code,
                    "severity": rules["severity"],
                    "path": [field],
                    "policy_id": str(policy["id"]),
                }
            )
    return findings


def grade_context(
    repo: DomainRepository, actor: AccessContext | None, row: dict[str, Any]
) -> list[dict[str, Any]]:
    group = repo.one("teaching_groups", id=row["group_id"])
    contexts = []
    for policy in active_policies(
        repo, group["school_year_id"], row["subject_id"], row["graded_on"]
    ):
        findings = policy_findings(policy, row)
        blockers = [item for item in findings if item["severity"] != "warning"]
        exception = None
        if blockers and policy["allow_exceptions"]:
            candidates = repo.rows(
                "grading_policy_exceptions",
                policy_id=policy["id"],
                grade_signature=grade_signature(row),
            )
            exception = next(
                (
                    item
                    for item in candidates
                    if item["revoked_at"] is None
                    and (
                        item["used_by_grade_id"] == row["id"]
                        or item["used_by_grade_id"] is None
                        and instant(item["expires_at"]) > utcnow()
                    )
                ),
                None,
            )
        if blockers and exception is None:
            reject(
                "grading_policy_blocked",
                "Hodnocení odporuje schválenému pravidlu.",
                student_id=str(row["student_id"]),
                findings=blockers,
                exception_available=policy["allow_exceptions"],
            )
        require(
            actor is not None,
            "Zápis závazného hodnocení vyžaduje autorizovaný příkaz.",
            reason="grading_authorized_command_required",
        )
        if exception and exception["used_by_grade_id"] is None:
            pending = repo.db.info.setdefault("grading_exception_uses", {})
            require(
                exception["id"] not in pending or pending[exception["id"]] == row["id"],
                "Výjimka již patří jiné známce.",
                reason="grading_policy_exception_used",
            )
            pending[exception["id"]] = row["id"]
            AccessRepository(repo.db).audit(
                actor,
                "grading.policy_exception_used",
                "grading_policy_exceptions",
                str(exception["id"]),
                after={"grade_id": str(row["id"]), "policy_id": str(policy["id"])},
            )
        contexts.append(
            {
                "policy_id": str(policy["id"]),
                "version": policy["version"],
                "snapshot_revision": digest(policy["snapshot"]),
                "findings": findings,
                "exception_id": str(exception["id"]) if exception else None,
            }
        )
    return contexts


def matching_closures(
    repo: DomainRepository, row: dict[str, Any]
) -> list[dict[str, Any]]:
    return [
        closure
        for closure in repo.rows(
            "grading_classification_closures",
            group_id=row["group_id"],
            subject_id=row["subject_id"],
        )
        if closure["period_from"] <= row["graded_on"] < closure["period_to"]
    ]


def require_open(repo: DomainRepository, row: dict[str, Any]) -> None:
    closures = matching_closures(repo, row)
    if closures:
        reject(
            "grading_period_closed",
            "Hodnocené období je uzavřené.",
            closure_ids=[str(item["id"]) for item in closures],
            path=["graded_on"],
        )


def guard_session(session: Session) -> None:
    changes = list(session.new | session.dirty | session.deleted)
    immutable = (ApprovedGradingPolicy, ClassificationClosure, ClassificationDecision)
    watched = (StudentGrade, Assessment, AssessmentOutcome, GradeRetakePlan)
    targets = [
        entity for entity in changes if isinstance(entity, (*immutable, *watched))
    ]
    if not targets:
        return
    repo = DomainRepository(session, "grading")
    actor: AccessContext | None = session.info.get("domain_actor")
    for entity in targets:
        if (
            entity not in session.new
            and entity not in session.deleted
            and not session.is_modified(entity)
        ):
            continue
        if isinstance(entity, immutable):
            require(
                entity in session.new,
                "Schválené podklady jsou neměnné.",
                reason="grading_evidence_immutable",
            )
            continue
        if isinstance(entity, (AssessmentOutcome, GradeRetakePlan)):
            if isinstance(entity, AssessmentOutcome):
                rows = repo.rows("grading_assessments", id=entity.assessment_id)
            else:
                rows = [
                    repo.one("student_grades", id=identity)
                    for identity in (entity.original_grade_id, entity.retake_grade_id)
                ]
            for row in rows:
                require_open(repo, row)
            continue
        assert isinstance(entity, (StudentGrade, Assessment))
        data = entity.model_dump()
        require_open(repo, data)
        if entity not in session.new:
            previous = dict(data)
            state = inspect(entity)
            assert state is not None
            for key in ("group_id", "subject_id", "graded_on"):
                history = state.attrs[key].history
                if history.deleted:
                    previous[key] = history.deleted[0]
            require_open(repo, previous)
        if (
            isinstance(entity, StudentGrade)
            and entity not in session.deleted
            and entity.status != "withdrawn"
        ):
            context = grade_context(repo, actor, data)
            if context != entity.policy_context:
                entity.policy_context = context
                AccessRepository(session).audit(
                    actor,
                    "grading.policy_checked",
                    "student_grades",
                    str(entity.id),
                    after={"policies": context},
                )


def enforcement_revision(repo: DomainRepository, group_id: UUID) -> str:
    year_id = repo.one("teaching_groups", id=group_id)["school_year_id"]
    policies = sorted(
        repo.rows("approved_grading_policies", school_year_id=year_id),
        key=lambda row: str(row["id"]),
    )
    ids = {row["id"] for row in policies}
    exceptions = sorted(
        [
            row
            for row in repo.rows("grading_policy_exceptions")
            if row["policy_id"] in ids
        ],
        key=lambda row: str(row["id"]),
    )
    closures = sorted(
        repo.rows("grading_classification_closures", group_id=group_id),
        key=lambda row: str(row["id"]),
    )
    return digest(
        {"policies": policies, "exceptions": exceptions, "closures": closures}
    )


def consume_exceptions(session: Session) -> None:
    from sqlalchemy import update

    for exception_id, grade_id in session.info.pop(
        "grading_exception_uses", {}
    ).items():
        from sqlmodel import col

        statement = (
            update(GradingPolicyException)
            .where(
                col(GradingPolicyException.id) == exception_id,
                col(GradingPolicyException.used_by_grade_id).is_(None),
            )
            .values(used_by_grade_id=grade_id)
        )
        result = session.connection().execute(statement)
        require(
            result.rowcount == 1,
            "Výjimka již byla spotřebována.",
            reason="grading_policy_exception_used",
        )
