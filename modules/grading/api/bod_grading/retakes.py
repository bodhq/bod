from datetime import date, datetime
from decimal import ROUND_HALF_UP, Context, Decimal
from typing import Any, ClassVar, Literal
from uuid import UUID

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainRead
from bod_core.domain.services import authorize, require
from bod_core.domain.workflows import audit, check_revision, record_revision, service
from bod_core.operations.service import (
    IdempotentCommand,
    RevisionCommand,
    execute,
    reject,
)
from bod_core.users.models import utcnow
from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import select

from .models import GradeRetakePlan, StudentGrade
from .router import editable

router = APIRouter(
    prefix="/grading/retake-plans",
    tags=["grading retake plans"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class RetakePlanCreate(IdempotentCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset({"scheduled_on"})
    original_grade_id: UUID
    original_revision: str = Field(pattern=r"^[0-9a-f]{64}$")
    retake_grade_id: UUID
    retake_revision: str = Field(pattern=r"^[0-9a-f]{64}$")
    mode: Literal["replace", "include_both"]
    reason: str = Field(min_length=1, max_length=1000)
    scheduled_on: date | None = None


class RetakePlanRead(DomainRead):
    id: UUID
    original_grade_id: UUID
    retake_grade_id: UUID
    mode: Literal["replace", "include_both"]
    reason: str
    created_by: UUID
    created_at: datetime
    scheduled_on: date | None = None
    status: Literal["draft", "applied", "cancelled"] = "draft"
    applied_to_average: bool = False
    revision: str = ""
    decided_by: UUID | None = None
    decided_at: datetime | None = None


def plan_view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {
        "revision": record_revision(row),
        "applied_to_average": row["status"] == "applied",
    }


class RetakeDecision(RevisionCommand):
    original_revision: str = Field(pattern=r"^[0-9a-f]{64}$")
    retake_revision: str = Field(pattern=r"^[0-9a-f]{64}$")


class RetakeCancellation(RevisionCommand):
    reason: str = Field(min_length=1, max_length=1000)


class RetakeImpact(DomainRead):
    plan: RetakePlanRead
    original_revision: str
    retake_revision: str
    scope: Literal["all", "own"]
    average_before: Decimal | None
    average_after: Decimal | None
    included_before: list[UUID]
    included_after: list[UUID]


@router.get("/{plan_id}/impact", response_model=RetakeImpact)
def retake_impact(
    plan_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "grade_retake_plans", GradeRetakePlan, "grading.write")
    permission = (
        "grading.write" if "grading.write" in actor.permissions else "grading.manage"
    )

    def read(fresh: AccessContext) -> RetakeImpact:
        plan = current.repo.one("grade_retake_plans", id=plan_id)
        original = current.repo.one("student_grades", id=plan["original_grade_id"])
        retake = current.repo.one("student_grades", id=plan["retake_grade_id"])
        authorize(
            editable(fresh, original) and editable(fresh, retake),
            "Návrh vyžaduje oprávnění k oběma hodnocením.",
        )
        require(
            plan["status"] == "draft"
            and original["status"] == "published"
            and retake["status"] == "draft",
            "Návrh již nelze použít.",
            reason="grade_retake_state_invalid",
        )
        grades = current.repo.rows(
            "student_grades",
            student_id=original["student_id"],
            subject_id=original["subject_id"],
            period_from=original["period_from"],
            period_to=original["period_to"],
            status="published",
        )
        manager = "grading.manage" in fresh.permissions
        grades = [
            row
            for row in grades
            if row["published_at"] is not None
            and (manager or row["created_by"] == fresh.user.id)
        ]
        visible_ids = {row["id"] for row in grades}
        links = current.repo.rows(
            "grade_retake_plans", status="applied", mode="replace"
        )
        replaced = {
            row["original_grade_id"]
            for row in links
            if row["original_grade_id"] in visible_ids
            and row["retake_grade_id"] in visible_ids
        }
        before = [row for row in grades if row["id"] not in replaced]
        after = [
            row
            for row in before
            if plan["mode"] != "replace" or row["id"] != original["id"]
        ] + [retake]

        def summarize(rows: list[dict[str, Any]]) -> tuple[Decimal | None, list[UUID]]:
            scored = [
                row for row in rows if row["scale_values"].get(row["value"]) is not None
            ]
            calculation = Context(prec=700, rounding=ROUND_HALF_UP)
            weight, total = Decimal(0), Decimal(0)
            for row in scored:
                row_weight = Decimal(row["weight"])
                weight = calculation.add(weight, row_weight)
                total = calculation.add(
                    total,
                    calculation.multiply(
                        Decimal(str(row["scale_values"][row["value"]])), row_weight
                    ),
                )
            return (
                calculation.quantize(calculation.divide(total, weight), Decimal("0.01"))
                if weight
                else None,
                sorted((row["id"] for row in scored), key=str),
            )

        before_average, before_ids = summarize(before)
        after_average, after_ids = summarize(after)
        return RetakeImpact(
            plan=RetakePlanRead.model_validate(plan_view(plan)),
            original_revision=record_revision(original),
            retake_revision=record_revision(retake),
            scope="all" if manager else "own",
            average_before=before_average,
            average_after=after_average,
            included_before=before_ids,
            included_after=after_ids,
        )

    return current.transaction(actor, permission, read)


@router.post("", response_model=RetakePlanRead, status_code=201)
def create_retake_plan(
    payload: RetakePlanCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "grade_retake_plans", GradeRetakePlan, "grading.write")
    permission = (
        "grading.write" if "grading.write" in actor.permissions else "grading.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        original = current.repo.one("student_grades", id=payload.original_grade_id)
        retake = current.repo.one("student_grades", id=payload.retake_grade_id)
        authorize(
            editable(fresh, original) and editable(fresh, retake),
            "Návrh vyžaduje oprávnění k oběma hodnocením.",
        )

        def apply() -> dict[str, Any]:
            original = current.repo.one("student_grades", id=payload.original_grade_id)
            retake = current.repo.one("student_grades", id=payload.retake_grade_id)
            authorize(
                editable(fresh, original) and editable(fresh, retake),
                "Návrh vyžaduje oprávnění k oběma hodnocením.",
            )
            if (
                record_revision(original) != payload.original_revision
                or record_revision(retake) != payload.retake_revision
            ):
                reject(
                    "stale_revision", "Hodnocení se změnilo; načti aktuální podklady."
                )
            require(
                original["id"] != retake["id"]
                and original["status"] == "published"
                and retake["status"] == "draft"
                and all(
                    original[key] == retake[key]
                    for key in ("student_id", "subject_id", "period_from", "period_to")
                ),
                (
                    "Návrh vyžaduje zveřejněný původní výsledek a koncept "
                    "opravného výsledku stejného žáka, předmětu a období."
                ),
                reason="grade_retake_scope_invalid",
            )
            require(
                payload.scheduled_on is None
                or original["period_from"]
                <= payload.scheduled_on
                < original["period_to"],
                "Náhradní termín musí patřit do období hodnocení.",
                reason="grade_retake_date_invalid",
            )
            require(
                not any(
                    row["status"] != "cancelled"
                    for row in current.repo.rows(
                        "grade_retake_plans", retake_grade_id=payload.retake_grade_id
                    )
                ),
                "Opravný výsledek již má platný návrh.",
                reason="grade_retake_target_already_planned",
            )
            entity = GradeRetakePlan(
                original_grade_id=payload.original_grade_id,
                retake_grade_id=payload.retake_grade_id,
                mode=payload.mode,
                reason=payload.reason,
                scheduled_on=payload.scheduled_on,
                created_by=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "grading.retake_plan_created", entity)
            return RetakePlanRead.model_validate(
                plan_view(entity.model_dump())
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "grading.retake_plan_create", None, apply
        )

    return current.transaction(actor, permission, action)


@router.get("", response_model=list[RetakePlanRead])
def list_retake_plans(
    actor: CurrentContextDep,
    session: SessionDep,
    student_id: UUID,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, "grade_retake_plans", GradeRetakePlan, "grading.write")
    permission = (
        "grading.write" if "grading.write" in actor.permissions else "grading.manage"
    )

    def read(fresh: AccessContext) -> list[RetakePlanRead]:
        plans = current.repo.table("grade_retake_plans")
        grades = current.repo.table("student_grades")
        source = grades.alias("source")
        target = grades.alias("target")
        query = (
            select(plans)
            .join(source, source.c.id == plans.c.original_grade_id)
            .join(target, target.c.id == plans.c.retake_grade_id)
            .where(source.c.student_id == student_id)
        )
        if "grading.manage" not in fresh.permissions:
            query = query.where(
                source.c.created_by == fresh.user.id,
                target.c.created_by == fresh.user.id,
            )
        rows = current.repo.db.execute(
            query.order_by(plans.c.created_at.desc(), plans.c.id)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [RetakePlanRead.model_validate(plan_view(dict(row))) for row in rows]

    return current.transaction(actor, permission, read)


@router.post("/{plan_id}/apply", response_model=RetakePlanRead)
def apply_retake(
    plan_id: UUID,
    payload: RetakeDecision,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "grade_retake_plans", GradeRetakePlan, "grading.write")
    permission = (
        "grading.write" if "grading.write" in actor.permissions else "grading.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        row = current.repo.one("grade_retake_plans", id=plan_id)
        original = current.repo.one("student_grades", id=row["original_grade_id"])
        retake = current.repo.one("student_grades", id=row["retake_grade_id"])
        authorize(
            editable(fresh, original) and editable(fresh, retake),
            "Návrh vyžaduje oprávnění k oběma hodnocením.",
        )

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(GradeRetakePlan, {"id": plan_id})
            before = entity.model_dump()
            check_revision(payload, before)
            original = current.repo.one("student_grades", id=entity.original_grade_id)
            replacement = current.repo.entity(
                StudentGrade, {"id": entity.retake_grade_id}
            )
            replacement_before = replacement.model_dump()
            authorize(
                editable(fresh, original) and editable(fresh, replacement_before),
                "Návrh vyžaduje oprávnění k oběma hodnocením.",
            )
            if (
                record_revision(original) != payload.original_revision
                or record_revision(replacement_before) != payload.retake_revision
            ):
                reject(
                    "stale_revision", "Hodnocení se změnilo; načti aktuální podklady."
                )
            require(
                entity.status == "draft"
                and original["status"] == "published"
                and replacement.status == "draft",
                "Opravný pokus již nelze potvrdit.",
                reason="grade_retake_state_invalid",
            )
            require(
                all(
                    original[key] == replacement_before[key]
                    for key in ("student_id", "subject_id", "period_from", "period_to")
                ),
                "Výsledky už nepatří do stejného období.",
                reason="grade_retake_scope_invalid",
            )
            if entity.mode == "replace":
                require(
                    not any(
                        item["status"] == "applied" and item["mode"] == "replace"
                        for item in current.repo.rows(
                            "grade_retake_plans",
                            original_grade_id=entity.original_grade_id,
                        )
                    ),
                    "Původní výsledek již byl nahrazen.",
                    reason="grade_retake_already_replaced",
                )
            now = utcnow()
            replacement.status = "published"
            replacement.published_at = now
            replacement.updated_at = now
            entity.status = "applied"
            entity.decided_by = fresh.user.id
            entity.decided_at = now
            current.repo.add(replacement)
            current.repo.add(entity)
            current.repo.flush()
            audit(
                current,
                fresh,
                "grading.grade_published",
                replacement,
                replacement_before,
            )
            audit(current, fresh, "grading.retake_applied", entity, before)
            return RetakePlanRead.model_validate(
                plan_view(entity.model_dump())
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "grading.retake_apply", plan_id, apply
        )

    return current.transaction(actor, permission, action)


@router.post("/{plan_id}/cancel", response_model=RetakePlanRead)
def cancel_retake(
    plan_id: UUID,
    payload: RetakeCancellation,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "grade_retake_plans", GradeRetakePlan, "grading.write")
    permission = (
        "grading.write" if "grading.write" in actor.permissions else "grading.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        plan = current.repo.one("grade_retake_plans", id=plan_id)
        original = current.repo.one("student_grades", id=plan["original_grade_id"])
        retake = current.repo.one("student_grades", id=plan["retake_grade_id"])
        authorize(
            editable(fresh, original) and editable(fresh, retake),
            "Návrh vyžaduje oprávnění k oběma hodnocením.",
        )

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(GradeRetakePlan, {"id": plan_id})
            before = entity.model_dump()
            check_revision(payload, before)
            require(
                entity.status == "draft",
                "Zrušit lze pouze nepotvrzený návrh.",
                reason="grade_retake_state_invalid",
            )
            entity.status = "cancelled"
            entity.decided_by = fresh.user.id
            entity.decided_at = utcnow()
            current.repo.add(entity)
            current.repo.flush()
            audit(
                current,
                fresh,
                "grading.retake_cancelled",
                entity,
                before | {"cancellation_reason": payload.reason},
            )
            return RetakePlanRead.model_validate(
                plan_view(entity.model_dump())
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "grading.retake_cancel", plan_id, apply
        )

    return current.transaction(actor, permission, action)
