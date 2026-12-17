from datetime import date, timedelta
from typing import Any, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import authorize, require
from bod_core.domain.workflows import audit, record_revision, service
from bod_core.operations.service import digest, execute, reject
from bod_school.audiences import own_students
from fastapi import Query

from ..classification import (
    ClassificationConfirm,
    ClassificationIntent,
    ClassificationPreview,
    ClassificationRead,
    ClassificationScope,
    ClosureConfirm,
    ClosureExtract,
    ClosureLine,
    ClosurePreview,
    ClosureRead,
    calculate_closure,
    calculate_preview,
    decision_view,
    latest_decisions,
    permission,
    scope_rows,
    staff_scope,
    validate_scope,
)
from ..models import ClassificationClosure, ClassificationDecision

router = domain_router("/grading/classification", "official classification decisions")


@router.post("/decision-preview", response_model=ClassificationPreview)
def preview_decision(
    payload: ClassificationIntent, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session,
        "grading_classification_decisions",
        ClassificationDecision,
        permission(actor),
    )
    return current.transaction(
        actor,
        permission(actor),
        lambda fresh: calculate_preview(current.repo, fresh, payload),
    )


@router.post("/decisions", response_model=ClassificationRead, status_code=201)
def confirm_decision(
    payload: ClassificationConfirm, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session,
        "grading_classification_decisions",
        ClassificationDecision,
        permission(actor),
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        scope = ClassificationScope.model_validate(
            payload.model_dump(include=set(ClassificationScope.model_fields))
        )
        validate_scope(current.repo, scope)
        authorize(
            staff_scope(current.repo, fresh, scope), "Klasifikace se týká cizí výuky."
        )

        def apply() -> dict[str, Any]:
            intent = ClassificationIntent.model_validate(
                payload.model_dump(exclude={"command_id", "expected_preview_revision"})
            )
            preview = calculate_preview(current.repo, fresh, intent)
            if payload.expected_preview_revision != preview.preview_revision:
                reject(
                    "classification_preview_stale",
                    "Podklady klasifikace se změnily.",
                    current_revision=preview.preview_revision,
                )
            require(
                preview.confirmation_available,
                "Klasifikaci nelze potvrdit.",
                reason="classification_unavailable",
                context={
                    "issues": [item.model_dump(mode="json") for item in preview.issues]
                },
            )
            entity = ClassificationDecision(
                **payload.model_dump(
                    exclude={
                        "command_id",
                        "expected_preview_revision",
                        "expected_previous_revision",
                    }
                ),
                version=1
                if payload.previous_id is None
                else current.repo.one(
                    "grading_classification_decisions", id=payload.previous_id
                )["version"]
                + 1,
                closure_id=preview.closure_id,
                evidence=preview.evidence,
                decided_by=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(
                current,
                fresh,
                "grading.classification_corrected"
                if payload.previous_id or preview.closure_id
                else "grading.classification_decided",
                entity,
            )
            return ClassificationRead.model_validate(
                decision_view(current.repo, fresh, entity.model_dump())
            ).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "grading.classification_decide",
            payload.previous_id,
            apply,
        )

    return current.transaction(actor, permission(actor), action)


@router.get("/decisions", response_model=list[ClassificationRead])
def list_decisions(
    actor: CurrentContextDep,
    session: SessionDep,
    group_id: UUID,
    subject_id: UUID,
    period_from: date,
    period_to: date,
    student_id: UUID | None = None,
    latest_only: bool = True,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session,
        "grading_classification_decisions",
        ClassificationDecision,
        permission(actor),
    )
    scope = ClassificationScope(
        group_id=group_id,
        subject_id=subject_id,
        period_from=period_from,
        period_to=period_to,
    )

    def read(fresh: AccessContext) -> object:
        group = validate_scope(current.repo, scope)
        staff = staff_scope(current.repo, fresh, scope)
        allowed = (
            own_students(
                current.repo,
                fresh,
                day=period_to - timedelta(days=1),
                school_year_id=group["school_year_id"],
            )
            if "grading.read" in fresh.permissions
            else set()
        )
        rows = (
            list(latest_decisions(current.repo, scope).values())
            if latest_only
            else scope_rows(current.repo, "grading_classification_decisions", scope)
        )
        visible = [
            row
            for row in rows
            if (staff or row["student_id"] in allowed)
            and (student_id is None or row["student_id"] == student_id)
        ]
        return [
            decision_view(current.repo, fresh, row)
            for row in sorted(
                visible, key=lambda row: (str(row["student_id"]), -row["version"])
            )[offset : offset + limit]
        ]

    return current.transaction(actor, permission(actor), read)


@router.post("/closure-preview", response_model=ClosurePreview)
def preview_closure(
    payload: ClassificationScope, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session,
        "grading_classification_closures",
        ClassificationClosure,
        "grading.classification.close",
    )
    return current.transaction(
        actor,
        "grading.classification.close",
        lambda fresh: calculate_closure(current.repo, payload)[0],
    )


@router.post("/closures", response_model=ClosureRead, status_code=201)
def close_classification(
    payload: ClosureConfirm, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session,
        "grading_classification_closures",
        ClassificationClosure,
        "grading.classification.close",
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            scope = ClassificationScope.model_validate(
                payload.model_dump(include=set(ClassificationScope.model_fields))
            )
            preview, snapshot = calculate_closure(current.repo, scope)
            if payload.expected_preview_revision != preview.preview_revision:
                reject(
                    "classification_preview_stale",
                    "Podklady uzávěrky se změnily.",
                    current_revision=preview.preview_revision,
                )
            require(
                preview.confirmation_available,
                "Období nelze uzavřít.",
                reason="classification_closure_unavailable",
                context={
                    "issues": [item.model_dump(mode="json") for item in preview.issues]
                },
            )
            entity = ClassificationClosure(
                **scope.model_dump(),
                snapshot=snapshot,
                reason=payload.reason,
                closed_by=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "grading.classification_closed", entity)
            row = entity.model_dump()
            return ClosureRead.model_validate(
                row | {"revision": record_revision(row)}
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "grading.classification_close", None, apply
        )

    return current.transaction(actor, "grading.classification.close", action)


@router.get("/closures/{closure_id}", response_model=ClosureRead)
def read_closure(
    closure_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session,
        "grading_classification_closures",
        ClassificationClosure,
        "grading.classification.close",
    )

    def read(fresh: AccessContext) -> object:
        row = current.repo.one("grading_classification_closures", id=closure_id)
        scope = ClassificationScope.model_validate(
            {key: row[key] for key in ClassificationScope.model_fields}
        )
        authorize(staff_scope(current.repo, fresh, scope), "K uzávěrce nemáš přístup.")
        return row | {"revision": record_revision(row)}

    return current.transaction(actor, permission(actor), read)


@router.get("/decisions/{decision_id}", response_model=ClassificationRead)
def read_decision(
    decision_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session,
        "grading_classification_decisions",
        ClassificationDecision,
        permission(actor),
    )
    return current.transaction(
        actor,
        permission(actor),
        lambda fresh: decision_view(
            current.repo,
            fresh,
            current.repo.one("grading_classification_decisions", id=decision_id),
        ),
    )


@router.get("/closures/{closure_id}/extract", response_model=ClosureExtract)
def extract(
    closure_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    variant: Literal["original", "corrected"] = "original",
) -> object:
    current = service(
        session,
        "grading_classification_closures",
        ClassificationClosure,
        "grading.classification.close",
    )
    repo = current.repo

    def read(fresh: AccessContext) -> ClosureExtract:
        row = repo.one("grading_classification_closures", id=closure_id)
        scope = ClassificationScope.model_validate(row["snapshot"]["scope"])
        authorize(staff_scope(repo, fresh, scope), "K uzávěrce nemáte přístup.")
        updates = latest_decisions(repo, scope) if variant == "corrected" else {}
        lines = []
        for original in row["snapshot"]["decisions"]:
            identity = UUID(original["student_id"])
            correction = updates.get(identity)
            decision = (
                correction
                if correction and correction["closure_id"] == closure_id
                else original
            )
            source = decision["evidence"]
            person = source["student"]
            name = (
                person["display_name"]
                or " ".join(filter(None, [person["first_name"], person["last_name"]]))
                or person["record_code"]
            )
            lines.append(
                ClosureLine(
                    student_id=identity,
                    student_name=name,
                    group_name=source["group"]["name"],
                    subject_name=source["subject"]["name"],
                    value=decision["value"],
                    decision_id=decision["id"],
                    previous_id=decision["previous_id"],
                    version=decision["version"],
                    evidence_revision=digest(source),
                    decided_at=decision["decided_at"],
                )
            )
        return ClosureExtract.model_validate(
            scope.model_dump()
            | {
                "closure_id": closure_id,
                "closure_revision": record_revision(row),
                "variant": variant,
                "lines": lines,
            }
        )

    return current.transaction(actor, "grading.classification.close", read)
