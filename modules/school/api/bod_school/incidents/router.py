from typing import Any, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import require
from bod_core.domain.workflows import audit, check_revision, service
from bod_core.operations.service import execute
from bod_core.users.models import utcnow
from fastapi import Query
from sqlalchemy import select

from .models import IncidentRecord
from .schemas import IncidentCreate, IncidentRead, RecordAssessment
from .service import view

router = domain_router("/incidents", "incident records")


@router.post("", response_model=IncidentRead, status_code=201)
def create_incident(
    payload: IncidentCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "incident_records", IncidentRecord, "incidents.manage")

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            current.repo.one("people", id=payload.person_id)
            require(
                payload.occurred_at.tzinfo is not None
                and payload.occurred_at <= utcnow(),
                "Čas úrazu musí být v minulosti a obsahovat časové pásmo.",
            )
            entity = IncidentRecord(
                **payload.model_dump(exclude={"command_id"}), created_by=fresh.user.id
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "incidents.record_created", entity)
            return IncidentRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo, fresh, payload, "incidents.record_create", None, apply
        )

    return current.transaction(actor, "incidents.manage", action)


@router.get("", response_model=list[IncidentRead])
def list_incidents(
    actor: CurrentContextDep,
    session: SessionDep,
    person_kind: Literal["student", "employee"],
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, "incident_records", IncidentRecord, "incidents.manage")

    def read(_fresh: AccessContext) -> list[IncidentRead]:
        table = current.repo.table("incident_records")
        rows = current.repo.db.execute(
            select(table)
            .where(table.c.person_kind == person_kind)
            .order_by(table.c.occurred_at.desc(), table.c.id)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [IncidentRead.model_validate(view(dict(row))) for row in rows]

    return current.transaction(actor, "incidents.manage", read)


@router.post("/{incident_id}/report-assessment", response_model=IncidentRead)
def assess_incident(
    incident_id: UUID,
    payload: RecordAssessment,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "incident_records", IncidentRecord, "incidents.manage")

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            entity = current.repo.entity(IncidentRecord, {"id": incident_id})
            before = entity.model_dump()
            check_revision(payload, before)
            entity.report_assessment = payload.report_assessment
            entity.assessment_reason = payload.reason
            entity.assessed_by, entity.assessed_at = fresh.user.id, utcnow()
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "incidents.report_assessed", entity, before)
            return IncidentRead.model_validate(view(entity.model_dump())).model_dump(
                mode="json"
            )

        return execute(
            current.repo, fresh, payload, "incidents.report_assess", incident_id, apply
        )

    return current.transaction(actor, "incidents.manage", action)
