from datetime import date, datetime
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
from bod_core.domain.schemas import DomainRead
from bod_core.domain.services import authorize, require
from bod_core.domain.workflows import audit, record_revision, service
from bod_core.modules import hook_results
from bod_core.operations.service import IdempotentCommand, execute, reject
from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import select

from .models import ActivityGradeProposal
from .router import manager, permission

router = APIRouter(
    prefix="/activities",
    tags=["activity results"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class ActivityResult(DomainRead):
    attempt_id: UUID
    student_id: UUID
    number: int
    points: int
    max_points: int
    submitted_at: datetime
    revision: str
    grade_id: UUID | None = None


class GradeProposalInput(IdempotentCommand):
    attempt_id: UUID
    expected_attempt_revision: str = Field(pattern=r"^[0-9a-f]{64}$")
    scale: list[str] = Field(min_length=1, max_length=20)
    value: str = Field(min_length=1, max_length=100)
    weight: Decimal = Field(gt=0, max_digits=12, decimal_places=4)


class GradeProposalRead(DomainRead):
    id: UUID
    attempt_id: UUID
    scale: list[str]
    value: str
    weight: Decimal
    created_by: UUID
    created_at: datetime
    status: Literal["draft"] = "draft"
    grade_created: Literal[False] = False


class ConvertGradeInput(IdempotentCommand):
    period_from: date
    period_to: date
    graded_on: date


class ConvertedGrade(DomainRead):
    proposal_id: UUID
    attempt_id: UUID
    grade_id: UUID


@router.get("/versions/{version_id}/results", response_model=list[ActivityResult])
def results(
    version_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session, "activity_grade_proposals", ActivityGradeProposal, "activities.write"
    )

    def read(fresh: AccessContext) -> list[ActivityResult]:
        version = current.repo.one("activity_versions", id=version_id)
        authorize(manager(fresh, version), "Výsledky patří jinému učiteli.")
        require(version["kind"] == "quiz", "Anketa nemá bodované výsledky.")
        table = current.repo.table("activity_attempts")
        rows = list(
            current.repo.db.execute(
                select(table)
                .where(table.c.version_id == version_id, table.c.status == "submitted")
                .order_by(table.c.submitted_at, table.c.id)
                .offset(offset)
                .limit(limit)
            ).mappings()
        )
        proposal_table = current.repo.table("activity_grade_proposals")
        links = current.repo.db.execute(
            select(proposal_table.c.attempt_id, proposal_table.c.grade_id).where(
                proposal_table.c.attempt_id.in_([row["id"] for row in rows])
            )
        ).all()
        grade_ids = {row.attempt_id: row.grade_id for row in links}
        return [
            ActivityResult(
                attempt_id=row["id"],
                student_id=row["student_id"],
                number=row["number"],
                points=row["points"],
                max_points=len(version["questions"]),
                submitted_at=row["submitted_at"],
                revision=record_revision(dict(row)),
                grade_id=grade_ids.get(row["id"]),
            )
            for row in rows
        ]

    return current.transaction(actor, permission(actor), read)


@router.post("/grade-proposals", response_model=GradeProposalRead, status_code=201)
def create_grade_proposal(
    payload: GradeProposalInput, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "activity_grade_proposals", ActivityGradeProposal, "activities.write"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        attempt = current.repo.one("activity_attempts", id=payload.attempt_id)
        version = current.repo.one("activity_versions", id=attempt["version_id"])
        authorize(manager(fresh, version), "Výsledek patří jinému učiteli.")
        require(version["kind"] == "quiz", "Anketu nelze převést na známku.")

        def apply() -> dict[str, Any]:
            attempt = current.repo.one("activity_attempts", id=payload.attempt_id)
            if record_revision(attempt) != payload.expected_attempt_revision:
                reject("stale_revision", "Výsledek pokusu se změnil.")
            require(attempt["status"] == "submitted", "Návrh vyžaduje dokončený pokus.")
            require(
                len(payload.scale) == len(set(payload.scale))
                and all(value.strip() and len(value) <= 100 for value in payload.scale)
                and payload.value in payload.scale,
                "Hodnota musí patřit do jednoznačné škály.",
            )
            entity = ActivityGradeProposal(
                **payload.model_dump(
                    exclude={"command_id", "expected_attempt_revision"}
                ),
                created_by=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "activities.grade_proposal_created", entity)
            return GradeProposalRead.model_validate(entity).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "activities.grade_proposal_create",
            payload.attempt_id,
            apply,
        )

    return current.transaction(actor, permission(actor), action)


@router.post("/grade-proposals/{proposal_id}/convert", response_model=ConvertedGrade)
def convert_grade_proposal(
    proposal_id: UUID,
    payload: ConvertGradeInput,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "activity_grade_proposals", ActivityGradeProposal, "activities.write"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        proposal = current.repo.one("activity_grade_proposals", id=proposal_id)
        attempt = current.repo.one("activity_attempts", id=proposal["attempt_id"])
        version = current.repo.one("activity_versions", id=attempt["version_id"])
        authorize(manager(fresh, version), "Výsledek patří jinému učiteli.")
        authorize(
            "grading.write" in fresh.permissions, "Chybí oprávnění zapisovat hodnocení."
        )

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(ActivityGradeProposal, {"id": proposal_id})
            before = entity.model_dump()
            require(
                entity.grade_id is None,
                "Z tohoto pokusu již vzniklo hodnocení.",
                reason="activity_grade_already_created",
            )
            require(
                attempt["status"] == "submitted" and version["kind"] == "quiz",
                "Hodnocení vyžaduje dokončený kvíz.",
            )
            created = hook_results(
                "activities.create_grade",
                current.repo,
                fresh,
                attempt,
                version,
                before,
                payload.period_from,
                payload.period_to,
                payload.graded_on,
            )
            require(
                len(created) == 1 and isinstance(created[0], UUID),
                "Modul hodnocení není dostupný.",
                reason="activity_grading_unavailable",
            )
            entity.grade_id = created[0]
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "activities.grade_converted", entity, before)
            return ConvertedGrade(
                proposal_id=proposal_id,
                attempt_id=entity.attempt_id,
                grade_id=entity.grade_id,
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "activities.grade_convert", proposal_id, apply
        )

    return current.transaction(actor, permission(actor), action)
