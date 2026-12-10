from datetime import date, datetime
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
from bod_core.domain.services import require
from bod_core.domain.workflows import audit, record_revision, service
from bod_core.operations.service import IdempotentCommand, execute, reject
from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import select

from .models import RegistryStudyEvent

router = APIRouter(
    prefix="/registry/study-events",
    tags=["registry study events"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)

EventType = Literal[
    "started",
    "transfer_in",
    "transfer_out",
    "interrupted",
    "resumed",
    "field_changed",
    "form_changed",
    "ended",
]


class StudyEventCreate(IdempotentCommand):
    student_id: UUID
    institution_id: UUID
    event_type: EventType
    effective_on: date
    reason_code: str | None = Field(default=None, max_length=100)
    field_code: str | None = Field(default=None, max_length=100)
    form_code: str | None = Field(default=None, max_length=100)
    source_reference: str | None = Field(default=None, max_length=1000)
    corrects_event_id: UUID | None = None
    expected_corrected_revision: str | None = Field(
        default=None, pattern=r"^[0-9a-f]{64}$"
    )
    correction_reason: str | None = Field(default=None, max_length=1000)


class StudyEventRead(DomainRead):
    id: UUID
    student_id: UUID
    institution_id: UUID
    event_type: EventType
    effective_on: date
    reason_code: str | None
    field_code: str | None
    form_code: str | None
    source_reference: str | None
    corrects_event_id: UUID | None
    correction_reason: str | None
    recorded_by: UUID
    recorded_at: datetime
    revision: str
    superseded: bool = False
    official_codes_verified: Literal[False] = False


def view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {
        "revision": record_revision({k: v for k, v in row.items() if k != "superseded"})
    }


@router.post("", response_model=StudyEventRead, status_code=201)
def create_event(
    payload: StudyEventCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "registry_study_events", RegistryStudyEvent, "registry.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            current.repo.one("registry_students", id=payload.student_id)
            current.repo.one("registry_institutions", id=payload.institution_id)
            correcting = payload.corrects_event_id is not None
            require(
                correcting == (payload.expected_corrected_revision is not None)
                and correcting == (payload.correction_reason is not None),
                "Oprava vyžaduje původní událost, její revizi a důvod.",
                reason="registry_study_correction_invalid",
            )
            if payload.corrects_event_id:
                previous = current.repo.one(
                    "registry_study_events", id=payload.corrects_event_id
                )
                require(
                    previous["student_id"] == payload.student_id
                    and previous["institution_id"] == payload.institution_id,
                    "Oprava musí patřit stejné osobě a zařízení.",
                    reason="registry_study_correction_scope_invalid",
                )
                if record_revision(previous) != payload.expected_corrected_revision:
                    reject("stale_revision", "Podklad opravy se změnil.")
                require(
                    not current.repo.rows(
                        "registry_study_events",
                        corrects_event_id=payload.corrects_event_id,
                    ),
                    "Událost již byla opravena; navazuj na poslední verzi.",
                    reason="registry_study_already_corrected",
                )
            entity = RegistryStudyEvent(
                **payload.model_dump(
                    exclude={"command_id", "expected_corrected_revision"}
                ),
                recorded_by=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "registry.study_event_recorded", entity)
            return StudyEventRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo, fresh, payload, "registry.study_event_create", None, apply
        )

    return current.transaction(actor, "registry.manage", action)


@router.get("", response_model=list[StudyEventRead])
def list_events(
    student_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    institution_id: UUID | None = None,
    include_superseded: bool = False,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session, "registry_study_events", RegistryStudyEvent, "registry.manage"
    )

    def read(_fresh: AccessContext) -> list[StudyEventRead]:
        table = current.repo.table("registry_study_events")
        corrected = table.alias("corrected")
        is_superseded = (
            select(corrected.c.id)
            .where(corrected.c.corrects_event_id == table.c.id)
            .exists()
        )
        query = select(table, is_superseded.label("superseded")).where(
            table.c.student_id == student_id
        )
        if institution_id is not None:
            query = query.where(table.c.institution_id == institution_id)
        if not include_superseded:
            query = query.where(~is_superseded)
        rows = current.repo.db.execute(
            query.order_by(table.c.effective_on, table.c.recorded_at, table.c.id)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [StudyEventRead.model_validate(view(dict(row))) for row in rows]

    return current.transaction(actor, "registry.manage", read)
