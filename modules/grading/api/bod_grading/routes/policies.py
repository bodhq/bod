from datetime import date, timedelta
from typing import Any, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import require
from bod_core.domain.workflows import audit, record_revision, service
from bod_core.operations.schemas import RevisionCommand
from bod_core.operations.service import execute, reject
from bod_core.users.models import utcnow
from fastapi import Query
from fastapi.encoders import jsonable_encoder
from sqlalchemy import case, select

from ..enforcement import active_policies, grade_signature, policy_findings
from ..models import ApprovedGradingPolicy, GradingPolicyException
from ..policies import (
    ApprovedPolicyRead,
    ApproveException,
    ApprovePolicy,
    ExceptionSummary,
    PolicyApprovalPreview,
    PolicyExceptionRead,
    approval_preview,
)

router = domain_router("/grading/policies", "approved grading policies")


@router.get("/drafts/{draft_id}/approval-preview", response_model=PolicyApprovalPreview)
def preview_approval(
    draft_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session,
        "approved_grading_policies",
        ApprovedGradingPolicy,
        "grading.policy.approve",
    )
    return current.transaction(
        actor,
        "grading.policy.approve",
        lambda fresh: approval_preview(current.repo, draft_id),
    )


@router.post(
    "/drafts/{draft_id}/approve", response_model=ApprovedPolicyRead, status_code=201
)
def approve(
    draft_id: UUID,
    payload: ApprovePolicy,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session,
        "approved_grading_policies",
        ApprovedGradingPolicy,
        "grading.policy.approve",
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            preview = approval_preview(current.repo, draft_id)
            if payload.expected_revision != preview.revision:
                reject(
                    "stale_revision",
                    "Podklady schvalovaného pravidla se změnily.",
                    current_revision=preview.revision,
                )
            require(
                preview.confirmation_available,
                "Pravidlo nelze schválit.",
                reason="grading_policy_approval_unavailable",
                context={"blockers": preview.blockers},
            )
            require(
                len(payload.classification_values)
                == len(set(payload.classification_values))
                and all(
                    0 < len(value.strip()) <= 100
                    for value in payload.classification_values
                ),
                "Klasifikační hodnoty musí být jednoznačné.",
                reason="classification_scale_invalid",
                context={"path": ["classification_values"]},
            )
            require(
                preview.snapshot["constraints"]["severity"] != "human_review"
                or payload.allow_exceptions,
                "Pravidlo vyžadující posouzení musí umožnit "
                "odůvodněné schválení výjimky.",
                reason="grading_policy_review_unavailable",
            )
            draft = current.repo.one("grading_policy_drafts", id=draft_id)
            previous = sorted(
                current.repo.rows(
                    "approved_grading_policies", series_id=draft["series_id"]
                ),
                key=lambda row: row["version"],
            )
            entity = ApprovedGradingPolicy(
                draft_id=draft_id,
                series_id=draft["series_id"],
                version=draft["version"],
                previous_id=previous[-1]["id"] if previous else None,
                school_year_id=draft["school_year_id"],
                subject_id=draft["subject_id"],
                effective_from=draft["effective_from"],
                effective_to=draft["effective_to"],
                snapshot=preview.snapshot,
                allow_exceptions=payload.allow_exceptions,
                classification_values=payload.classification_values,
                approval_reason=payload.reason,
                approved_by=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "grading.policy_approved", entity)
            row = entity.model_dump()
            return ApprovedPolicyRead.model_validate(
                row | {"revision": record_revision(row)}
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "grading.policy_approve", draft_id, apply
        )

    return current.transaction(actor, "grading.policy.approve", action)


@router.get("", response_model=list[ApprovedPolicyRead])
def list_policies(
    school_year_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    subject_id: UUID | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session, "approved_grading_policies", ApprovedGradingPolicy, "grading.read"
    )
    permission = next(
        (
            code
            for code in (
                "grading.read",
                "grading.write",
                "grading.manage",
                "grading.policy.approve",
                "grading.policy.override",
                "grading.classification.decide",
                "grading.classification.close",
                "grading.classification.correct",
            )
            if code in actor.permissions
        ),
        "grading.read",
    )

    def read(fresh: AccessContext) -> object:
        table = current.repo.table("approved_grading_policies")
        query = select(table).where(table.c.school_year_id == school_year_id)
        if subject_id is not None:
            query = query.where(
                (table.c.subject_id == subject_id) | table.c.subject_id.is_(None)
            )
        return [
            dict(row) | {"revision": record_revision(dict(row))}
            for row in current.repo.db.execute(
                query.order_by(table.c.approved_at.desc(), table.c.id)
                .offset(offset)
                .limit(limit)
            ).mappings()
        ]

    return current.transaction(actor, permission, read)


@router.post(
    "/{policy_id}/exceptions", response_model=PolicyExceptionRead, status_code=201
)
def approve_exception(
    policy_id: UUID,
    payload: ApproveException,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session,
        "grading_policy_exceptions",
        GradingPolicyException,
        "grading.policy.override",
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            policy = current.repo.one("approved_grading_policies", id=policy_id)
            if payload.expected_policy_revision != record_revision(policy):
                reject("stale_revision", "Schválené pravidlo neodpovídá náhledu.")
            require(
                policy["allow_exceptions"],
                "Pravidlo nepovoluje výjimky.",
                reason="grading_policy_exception_disabled",
            )
            data = payload.model_dump(
                exclude={"command_id", "expected_policy_revision", "justification"}
            )
            group = current.repo.one("teaching_groups", id=payload.group_id)
            current.repo.one("people", id=payload.student_id)
            applicable = active_policies(
                current.repo,
                group["school_year_id"],
                payload.subject_id,
                payload.graded_on,
            )
            require(
                any(row["id"] == policy_id for row in applicable)
                and bool(policy_findings(policy, data)),
                "Výjimka musí odpovídat účinnému pravidlu a konkrétní odchylce.",
                reason="grading_policy_exception_scope_invalid",
            )
            entity = GradingPolicyException(
                policy_id=policy_id,
                student_id=payload.student_id,
                grade_signature=grade_signature(data),
                grade_data=jsonable_encoder(data),
                justification=payload.justification,
                approved_by=fresh.user.id,
                expires_at=utcnow() + timedelta(days=1),
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "grading.policy_exception_approved", entity)
            row = entity.model_dump()
            return PolicyExceptionRead.model_validate(
                row | {"revision": record_revision(row)}
            ).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "grading.policy_exception_approve",
            policy_id,
            apply,
        )

    return current.transaction(actor, "grading.policy.override", action)


@router.post("/exceptions/{exception_id}/revoke", response_model=PolicyExceptionRead)
def revoke_exception(
    exception_id: UUID,
    payload: RevisionCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session,
        "grading_policy_exceptions",
        GradingPolicyException,
        "grading.policy.override",
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            row = current.repo.one("grading_policy_exceptions", id=exception_id)
            if payload.expected_revision != record_revision(row):
                reject("stale_revision", "Výjimka se změnila.")
            entity = current.repo.entity(GradingPolicyException, {"id": exception_id})
            require(
                entity.revoked_at is None,
                "Výjimka je již odvolaná.",
                reason="grading_policy_exception_revoked",
            )
            entity.revoked_at, entity.revoked_by = utcnow(), fresh.user.id
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "grading.policy_exception_revoked", entity, row)
            data = entity.model_dump()
            return PolicyExceptionRead.model_validate(
                data | {"revision": record_revision(data)}
            ).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "grading.policy_exception_revoke",
            exception_id,
            apply,
        )

    return current.transaction(actor, "grading.policy.override", action)


@router.get("/exceptions/{exception_id}", response_model=PolicyExceptionRead)
def read_exception(
    exception_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session,
        "grading_policy_exceptions",
        GradingPolicyException,
        "grading.policy.override",
    )

    def read(fresh: AccessContext) -> object:
        row = current.repo.one("grading_policy_exceptions", id=exception_id)
        return row | {"revision": record_revision(row)}

    return current.transaction(actor, "grading.policy.override", read)


@router.get("/exceptions", response_model=list[ExceptionSummary])
def list_exceptions(
    actor: CurrentContextDep,
    session: SessionDep,
    policy_id: UUID | None = None,
    student_id: UUID | None = None,
    period_from: date | None = None,
    period_to: date | None = None,
    status: Literal["active", "expired", "used", "revoked"] | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session,
        "grading_policy_exceptions",
        GradingPolicyException,
        "grading.policy.override",
    )

    def read(fresh: AccessContext) -> list[ExceptionSummary]:
        require(
            not period_from or not period_to or period_from < period_to,
            "Neplatné období.",
            reason="grading_exception_period_invalid",
        )
        table = current.repo.table("grading_policy_exceptions")
        state = case(
            (table.c.revoked_at.is_not(None), "revoked"),
            (table.c.used_by_grade_id.is_not(None), "used"),
            (table.c.expires_at <= utcnow(), "expired"),
            else_="active",
        )
        query = select(table, state.label("status"))
        if status:
            query = query.where(state == status)
        if policy_id:
            query = query.where(table.c.policy_id == policy_id)
        if student_id:
            query = query.where(table.c.student_id == student_id)
        day = table.c.grade_data["graded_on"].as_string()
        if period_from:
            query = query.where(day >= period_from.isoformat())
        if period_to:
            query = query.where(day < period_to.isoformat())
        rows = current.repo.db.execute(
            query.order_by(table.c.approved_at.desc(), table.c.id)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [
            ExceptionSummary.model_validate(
                dict(row)
                | {"revision": record_revision({c.name: row[c.name] for c in table.c})}
            )
            for row in rows
        ]

    return current.transaction(actor, "grading.policy.override", read)
