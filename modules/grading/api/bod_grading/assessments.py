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
from bod_core.domain.workflows import audit, check_revision, record_revision, service
from bod_core.operations.service import IdempotentCommand, RevisionCommand, execute
from bod_core.users.models import utcnow
from bod_school.audiences import SchoolAudience, teaches_group
from bod_school.repository import group_students
from fastapi import APIRouter, Depends, Query
from pydantic import Field, StrictFloat
from sqlalchemy import and_, false, or_, select, true

from .models import Assessment
from .router import validate_scale_values

router = APIRouter(
    prefix="/grading/assessments",
    tags=["grading assessments"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class AssessmentCreate(IdempotentCommand):
    group_id: UUID
    subject_id: UUID
    title: str = Field(min_length=1, max_length=200)
    kind: str = Field(pattern=r"^[a-z][a-z0-9_]{0,49}$")
    period_from: date
    period_to: date
    graded_on: date
    scale: list[str] = Field(min_length=1, max_length=20)
    scale_values: dict[str, StrictFloat] = Field(default_factory=dict)
    weight: Decimal = Field(default=Decimal("1"), gt=0, max_digits=12, decimal_places=4)


class AssessmentRead(DomainRead):
    id: UUID
    group_id: UUID
    subject_id: UUID
    title: str
    kind: str
    period_from: date
    period_to: date
    graded_on: date
    scale: list[str]
    scale_values: dict[str, float]
    weight: Decimal
    status: Literal["draft", "published"]
    created_by: UUID
    created_at: datetime
    published_at: datetime | None
    revision: str


class AssessmentDraftUpdate(RevisionCommand):
    title: str = Field(min_length=1, max_length=200)
    kind: str = Field(pattern=r"^[a-z][a-z0-9_]{0,49}$")
    period_from: date
    period_to: date
    graded_on: date
    scale: list[str] = Field(min_length=1, max_length=20)
    scale_values: dict[str, StrictFloat] = Field(default_factory=dict)
    weight: Decimal = Field(default=Decimal("1"), gt=0, max_digits=12, decimal_places=4)


def editable(actor: AccessContext, row: dict[str, Any]) -> bool:
    return "grading.manage" in actor.permissions or (
        "grading.write" in actor.permissions and row["created_by"] == actor.user.id
    )


def view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {"revision": record_revision(revision_data(row))}


def revision_data(row: dict[str, Any]) -> dict[str, Any]:
    return row | {"weight": Decimal(str(row["weight"])).quantize(Decimal("0.0001"))}


@router.post("", response_model=AssessmentRead, status_code=201)
def create(
    payload: AssessmentCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "grading_assessments", Assessment, "grading.write")
    permission = (
        "grading.write" if "grading.write" in actor.permissions else "grading.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(
            "grading.manage" in fresh.permissions
            or teaches_group(
                current.repo,
                fresh,
                payload.group_id,
                payload.graded_on,
                payload.subject_id,
            ),
            "Zadání se týká cizí výuky.",
        )

        def apply() -> dict[str, Any]:
            authorize(
                "grading.manage" in fresh.permissions
                or teaches_group(
                    current.repo,
                    fresh,
                    payload.group_id,
                    payload.graded_on,
                    payload.subject_id,
                ),
                "Zadání se týká cizí výuky.",
            )
            group = current.repo.one("teaching_groups", id=payload.group_id)
            year = current.repo.one("school_years", id=group["school_year_id"])
            current.repo.one("subjects", id=payload.subject_id)
            require(
                year["starts_on"]
                <= payload.period_from
                <= payload.graded_on
                < payload.period_to
                <= year["ends_on"],
                "Datum a období musí patřit do školního roku skupiny.",
                reason="assessment_period_invalid",
            )
            require(
                len(set(payload.scale)) == len(payload.scale)
                and all(0 < len(value.strip()) <= 100 for value in payload.scale),
                "Škála musí obsahovat jednoznačné neprázdné položky.",
                reason="assessment_scale_invalid",
            )
            validate_scale_values(payload.scale, payload.scale_values)
            entity = Assessment(
                **payload.model_dump(exclude={"command_id"}), created_by=fresh.user.id
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "grading.assessment_created", entity)
            return AssessmentRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo, fresh, payload, "grading.assessment_create", None, apply
        )

    return current.transaction(actor, permission, action)


@router.put("/{assessment_id}/draft", response_model=AssessmentRead)
def update_draft(
    assessment_id: UUID,
    payload: AssessmentDraftUpdate,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "grading_assessments", Assessment, "grading.write")
    permission = (
        "grading.write" if "grading.write" in actor.permissions else "grading.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        existing = current.repo.one("grading_assessments", id=assessment_id)
        authorize(editable(fresh, existing), "Zadání spravuje jiný učitel.")
        authorize(
            "grading.manage" in fresh.permissions
            or teaches_group(
                current.repo,
                fresh,
                existing["group_id"],
                existing["graded_on"],
                existing["subject_id"],
            ),
            "Zadání se týká cizí výuky.",
        )

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(Assessment, {"id": assessment_id})
            old = entity.model_dump()
            check_revision(payload, revision_data(old))
            require(
                entity.status == "draft",
                "Upravit lze pouze koncept.",
                reason="assessment_not_draft",
            )
            authorize(
                "grading.manage" in fresh.permissions
                or teaches_group(
                    current.repo,
                    fresh,
                    entity.group_id,
                    payload.graded_on,
                    entity.subject_id,
                ),
                "Zadání se týká cizí výuky.",
            )
            group = current.repo.one("teaching_groups", id=entity.group_id)
            year = current.repo.one("school_years", id=group["school_year_id"])
            require(
                year["starts_on"]
                <= payload.period_from
                <= payload.graded_on
                < payload.period_to
                <= year["ends_on"],
                "Datum a období musí patřit do školního roku skupiny.",
                reason="assessment_period_invalid",
            )
            require(
                len(set(payload.scale)) == len(payload.scale)
                and all(0 < len(value.strip()) <= 100 for value in payload.scale),
                "Škála musí obsahovat jednoznačné neprázdné položky.",
                reason="assessment_scale_invalid",
            )
            validate_scale_values(payload.scale, payload.scale_values)
            for field in (
                "title",
                "kind",
                "period_from",
                "period_to",
                "graded_on",
                "scale",
                "scale_values",
                "weight",
            ):
                setattr(entity, field, getattr(payload, field))
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "grading.assessment_draft_updated", entity, old)
            return AssessmentRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo,
            fresh,
            payload,
            "grading.assessment_draft_update",
            assessment_id,
            apply,
        )

    return current.transaction(actor, permission, action)


@router.post("/{assessment_id}/publish", response_model=AssessmentRead)
def publish(
    assessment_id: UUID,
    payload: RevisionCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "grading_assessments", Assessment, "grading.write")
    permission = (
        "grading.write" if "grading.write" in actor.permissions else "grading.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        existing = current.repo.one("grading_assessments", id=assessment_id)
        authorize(
            editable(fresh, existing),
            "Zadání spravuje jiný učitel.",
        )
        authorize(
            "grading.manage" in fresh.permissions
            or teaches_group(
                current.repo,
                fresh,
                existing["group_id"],
                existing["graded_on"],
                existing["subject_id"],
            ),
            "Zadání se týká cizí výuky.",
        )

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(Assessment, {"id": assessment_id})
            old = entity.model_dump()
            authorize(editable(fresh, old), "Zadání spravuje jiný učitel.")
            check_revision(payload, revision_data(old))
            require(
                entity.status == "draft",
                "Zveřejnit lze pouze koncept.",
                reason="assessment_not_draft",
            )
            authorize(
                "grading.manage" in fresh.permissions
                or teaches_group(
                    current.repo,
                    fresh,
                    entity.group_id,
                    entity.graded_on,
                    entity.subject_id,
                ),
                "Zadání se týká cizí výuky.",
            )
            recipients = group_students(current.repo, entity.group_id, entity.graded_on)
            require(
                bool(recipients),
                "Skupina nemá k datu žádné žáky.",
                reason="assessment_audience_empty",
            )
            entity.recipient_ids = sorted(map(str, recipients))
            entity.status = "published"
            entity.published_at = utcnow()
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "grading.assessment_published", entity, old)
            return AssessmentRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo,
            fresh,
            payload,
            "grading.assessment_publish",
            assessment_id,
            apply,
        )

    return current.transaction(actor, permission, action)


@router.get("", response_model=list[AssessmentRead])
def listing(
    actor: CurrentContextDep,
    session: SessionDep,
    group_id: UUID | None = None,
    subject_id: UUID | None = None,
    period_from: date | None = None,
    period_to: date | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, "grading_assessments", Assessment, "grading.read")
    permission = next(
        (
            p
            for p in ("grading.read", "grading.write", "grading.manage")
            if p in actor.permissions
        ),
        "grading.read",
    )

    def read(fresh: AccessContext) -> list[AssessmentRead]:
        require(
            (period_from is None and period_to is None)
            or (
                period_from is not None
                and period_to is not None
                and period_from < period_to
            ),
            "Neplatné období.",
            reason="assessment_period_invalid",
        )
        audience = SchoolAudience(current.repo, fresh)
        candidates = (
            {fresh.user.id}
            if fresh.context_type == "student"
            else audience.access.students()
            if audience.access is not None
            else set()
        )
        table = current.repo.table("grading_assessments")
        owner = (
            true()
            if "grading.manage" in fresh.permissions
            else (
                table.c.created_by == fresh.user.id
                if "grading.write" in fresh.permissions
                else false()
            )
        )
        recipient = and_(
            table.c.status == "published",
            or_(
                false(),
                *[
                    table.c.recipient_ids.contains([str(identity)])
                    for identity in candidates
                ],
            ),
        )
        query = select(table).where(or_(owner, recipient))
        if group_id is not None:
            query = query.where(table.c.group_id == group_id)
        if subject_id is not None:
            query = query.where(table.c.subject_id == subject_id)
        if period_from is not None and period_to is not None:
            query = query.where(
                table.c.period_from == period_from, table.c.period_to == period_to
            )
        query = query.order_by(table.c.graded_on.desc(), table.c.id.desc())
        rows: list[AssessmentRead] = []
        cursor = matched = 0
        while len(rows) < limit:
            batch = [
                dict(row)
                for row in current.repo.db.execute(
                    query.offset(cursor).limit(100)
                ).mappings()
            ]
            if not batch:
                break
            for row in batch:
                if not (
                    editable(fresh, row)
                    or row["status"] == "published"
                    and audience.recipient_allowed(row)
                ):
                    continue
                if matched >= offset:
                    rows.append(AssessmentRead.model_validate(view(row)))
                    if len(rows) >= limit:
                        break
                matched += 1
            cursor += len(batch)
            if len(batch) < 100:
                break
        return rows

    return current.transaction(actor, permission, read)
