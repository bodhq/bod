from datetime import date
from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.workflows import audit, service
from bod_core.operations.service import execute
from fastapi import Query
from sqlalchemy import select

from ..models import Employment, Workplace
from ..personnel import (
    CompareSummary,
    Comparison,
    EmploymentRead,
    EmploymentWrite,
    ExportPreview,
    ExportSummary,
    Summary,
    TeachingCapacity,
    WorkplaceCreate,
    WorkplaceRead,
    active,
    checked_summary,
    compare,
    save,
    summarize,
    view,
)
from ..personnel_periods import (
    ComparePeriods,
    PeriodComparison,
    PeriodSummary,
    compare_periods,
    summarize_period,
)

router = domain_router("/school/personnel", "school personnel")


@router.post("/workplaces", response_model=WorkplaceRead, status_code=201)
def create_workplace(
    payload: WorkplaceCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "school_workplaces", Workplace, "personnel.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            current.repo.one("registry_institutions", id=payload.institution_id)
            site = Workplace(
                **payload.model_dump(exclude={"command_id"}), created_by=fresh.user.id
            )
            current.repo.add(site)
            current.repo.flush()
            audit(current, fresh, "school.workplace_created", site)
            return {"id": str(site.id)}

        result = execute(
            current.repo, fresh, payload, "school.workplace_create", None, apply
        )
        return current.repo.one("school_workplaces", id=UUID(result["id"]))

    return current.transaction(actor, "personnel.write", action)


@router.get("/workplaces", response_model=list[WorkplaceRead])
def workplaces(
    institution_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "school_workplaces", Workplace, "personnel.read")
    return current.transaction(
        actor,
        "personnel.read",
        lambda _: sorted(
            current.repo.rows("school_workplaces", institution_id=institution_id),
            key=lambda row: row["code"],
        ),
    )


@router.post("/employments", response_model=EmploymentRead, status_code=201)
def write_employment(
    payload: EmploymentWrite, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "school_employments", Employment, "personnel.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        result = execute(
            current.repo,
            fresh,
            payload,
            "school.employment_write",
            payload.corrects_id,
            lambda: save(current, fresh, payload),
        )
        return view(current.repo.one("school_employments", id=UUID(result["id"])))

    return current.transaction(actor, "personnel.write", action)


@router.get("/employments", response_model=list[EmploymentRead])
def history(
    person_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
) -> object:
    current = service(session, "school_employments", Employment, "personnel.read")

    def read(_: AccessContext) -> list[dict[str, Any]]:
        table = current.repo.table("school_employments")
        query = (
            select(table)
            .where(table.c.person_id == person_id)
            .order_by(table.c.recorded_at.desc(), table.c.id)
            .offset(offset)
            .limit(limit)
        )
        return [view(dict(row)) for row in session.execute(query).mappings()]

    return current.transaction(actor, "personnel.read", read)


@router.get("/teaching-capacity", response_model=list[TeachingCapacity])
def capacity(
    organization_id: UUID, as_of: date, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "school_employments", Employment, "personnel.planning")
    return current.transaction(
        actor,
        "personnel.planning",
        lambda _: [
            TeachingCapacity.model_validate(r)
            for r in active(current.repo, organization_id, as_of)
            if r["teaching_periods"]
        ],
    )


@router.get("/summary", response_model=Summary)
def summary(
    organization_id: UUID, as_of: date, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "school_employments", Employment, "personnel.read")
    return current.transaction(
        actor,
        "personnel.read",
        lambda _: summarize(current.repo, organization_id, as_of),
    )


@router.get("/summary/export-preview", response_model=ExportPreview)
def export_preview(
    organization_id: UUID, as_of: date, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "school_employments", Employment, "personnel.export")
    return current.transaction(
        actor,
        "personnel.export",
        lambda _: ExportPreview(
            organization_id=organization_id,
            as_of=as_of,
            revision=summarize(current.repo, organization_id, as_of).revision,
        ),
    )


@router.post("/summary/export", response_model=Summary)
def export_summary(
    payload: ExportSummary, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "school_employments", Employment, "personnel.export")

    def action(fresh: AccessContext) -> Summary:
        result = checked_summary(current.repo, payload)
        current.access.repo.audit(
            fresh,
            "school.personnel_exported",
            "registry_organizations",
            str(payload.organization_id),
            after={"as_of": payload.as_of},
        )
        return result

    return current.transaction(actor, "personnel.export", action)


@router.post("/summary/compare", response_model=Comparison)
def compare_summary(
    payload: CompareSummary, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "school_employments", Employment, "personnel.read")
    return current.transaction(
        actor, "personnel.read", lambda _: compare(current.repo, payload)
    )


@router.get("/summary/period", response_model=PeriodSummary)
def period_summary(
    organization_id: UUID,
    valid_from: date,
    valid_to: date,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "school_employments", Employment, "personnel.read")
    return current.transaction(
        actor,
        "personnel.read",
        lambda _: summarize_period(current.repo, organization_id, valid_from, valid_to),
    )


@router.post("/summary/period/compare", response_model=PeriodComparison)
def period_comparison(
    payload: ComparePeriods, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "school_employments", Employment, "personnel.read")
    return current.transaction(
        actor, "personnel.read", lambda _: compare_periods(current.repo, payload)
    )
