"""Employment history and contractual units independent of timetables."""

from collections import defaultdict
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Any, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import DomainService, instant, require
from bod_core.domain.workflows import audit
from bod_core.operations.schemas import IdempotentCommand
from bod_core.operations.service import digest, reject
from pydantic import Field
from sqlalchemy import select

from .models import Employment

Unit = Literal["fte", "hours_per_week"]


class WorkplaceCreate(IdempotentCommand):
    institution_id: UUID
    code: str = Field(max_length=80)
    name: str = Field(max_length=200)


class WorkplaceRead(DomainRead):
    id: UUID
    institution_id: UUID
    code: str
    name: str


class EmploymentTerms(DomainInput):
    organization_id: UUID
    workplace_id: UUID
    person_id: UUID
    position: str = Field(max_length=160)
    valid_from: date
    valid_to: date | None = None
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=4)
    unit: Unit
    teaching_periods: int = Field(default=0, ge=0, le=2147483647, strict=True)
    source: str = Field(max_length=80)
    reference: str = Field(max_length=160)


class EmploymentWrite(EmploymentTerms, IdempotentCommand):
    corrects_id: UUID | None = None
    expected_revision: str | None = Field(default=None, pattern=r"^[a-f0-9]{64}$")
    correction_reason: str | None = Field(default=None, max_length=500)


class EmploymentRead(EmploymentTerms):
    id: UUID
    corrects_id: UUID | None
    correction_reason: str | None
    version: int
    recorded_at: datetime
    recorded_by: UUID
    revision: str


class TeachingCapacity(DomainRead):
    person_id: UUID
    workplace_id: UUID
    valid_from: date
    valid_to: date | None
    teaching_periods: int


class Totals(DomainInput):
    people: int = Field(ge=0, strict=True)
    relationships: int = Field(ge=0, strict=True)
    amounts: dict[Unit, Annotated[Decimal, Field(ge=0, decimal_places=4)]]
    teaching_periods: int = Field(ge=0, strict=True)


class Summary(DomainRead):
    organization_id: UUID
    as_of: date
    revision: str
    organization: Totals
    workplaces: dict[UUID, Totals]


class ExportSummary(DomainInput):
    organization_id: UUID
    as_of: date
    expected_revision: str = Field(pattern=r"^[a-f0-9]{64}$")


class ExportPreview(DomainRead):
    organization_id: UUID
    as_of: date
    revision: str


class CompareSummary(ExportSummary):
    organization: Totals
    workplaces: dict[UUID, Totals] = Field(max_length=1000)


class Comparison(DomainRead):
    matches: bool
    organization_fields: list[str]
    missing_workplaces: list[UUID]
    unknown_workplaces: list[UUID]
    changed_workplaces: dict[UUID, list[str]]


def checked_summary(repo: DomainRepository, payload: ExportSummary) -> Summary:
    result = summarize(repo, payload.organization_id, payload.as_of)
    if result.revision != payload.expected_revision:
        reject("stale_personnel_summary", "Souhrn se změnil. Zopakujte kontrolu.")
    return result


def compare(repo: DomainRepository, payload: CompareSummary) -> Comparison:
    # Alternative totals are never merged with school records.
    local = checked_summary(repo, payload)
    return compare_totals(
        local.organization, local.workplaces, payload.organization, payload.workplaces
    )


def compare_totals(
    organization: Totals,
    workplaces: dict[UUID, Totals],
    alternative: Totals,
    sites: dict[UUID, Totals],
) -> Comparison:
    def differences(left: Totals, right: Totals) -> list[str]:
        return [
            name
            for name in Totals.model_fields
            if getattr(left, name) != getattr(right, name)
        ]

    org = differences(organization, alternative)
    expected = workplaces.keys()
    provided = sites.keys()
    changed = {
        key: diff
        for key in sorted(expected & provided)
        if (diff := differences(workplaces[key], sites[key]))
    }
    return Comparison(
        matches=not org and not changed and expected == provided,
        organization_fields=org,
        missing_workplaces=sorted(expected - provided),
        unknown_workplaces=sorted(provided - expected),
        changed_workplaces=changed,
    )


def revision(row: dict[str, Any]) -> str:
    # Each correction is a new immutable row with a new id.
    return digest([row["id"], row["version"]])


def view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {"revision": revision(row), "recorded_at": instant(row["recorded_at"])}


def save(
    current: DomainService, actor: AccessContext, payload: EmploymentWrite
) -> dict[str, Any]:
    repo = current.repo
    workplace = repo.one("school_workplaces", id=payload.workplace_id)
    institution = repo.one("registry_institutions", id=workplace["institution_id"])
    require(
        institution["organization_id"] == payload.organization_id,
        "Pracoviště nepatří zaměstnavateli.",
    )
    person = repo.one("persons", id=payload.person_id)
    require(person["redirected_to_id"] is None, "Použijte aktuální kartu osoby.")
    require(
        payload.valid_to is None or payload.valid_from < payload.valid_to,
        "Období pracovního vztahu je prázdné.",
    )
    correcting = payload.corrects_id is not None
    require(
        correcting == (payload.expected_revision is not None)
        and correcting == (payload.correction_reason is not None),
        "Oprava vyžaduje předchozí verzi, revizi a důvod.",
    )
    history = repo.rows(
        "school_employments",
        organization_id=payload.organization_id,
        source=payload.source,
        reference=payload.reference,
    )
    latest = max(history, key=lambda r: r["version"], default=None)
    if latest and not correcting:
        reject("employment_exists", "Tento pracovní vztah už je evidován.")
    if correcting and (
        not latest
        or latest["id"] != payload.corrects_id
        or revision(latest) != payload.expected_revision
        or latest["person_id"] != payload.person_id
    ):
        reject("stale_employment", "Oprava neodpovídá aktuálnímu vztahu osoby.")
    entity = Employment(
        **payload.model_dump(exclude={"command_id", "expected_revision"}),
        version=1 if latest is None else latest["version"] + 1,
        recorded_by=actor.user.id,
    )
    repo.add(entity)
    repo.flush()
    audit(
        current,
        actor,
        "school.employment_corrected" if correcting else "school.employment_created",
        entity,
        latest,
    )
    # Store only a pointer in the command log, never a copy of contract details.
    return {"id": str(entity.id)}


def active(
    repo: DomainRepository,
    organization_id: UUID,
    as_of: date,
    *,
    until: date | None = None,
) -> list[dict[str, Any]]:
    repo.one("registry_organizations", id=organization_id)
    records = repo.table("school_employments")
    newer = records.alias("corrections")
    query = (
        select(records)
        .where(
            records.c.organization_id == organization_id,
            records.c.valid_from < until
            if until is not None
            else records.c.valid_from <= as_of,
            (records.c.valid_to.is_(None)) | (records.c.valid_to > as_of),
            ~select(newer.c.id).where(newer.c.corrects_id == records.c.id).exists(),
        )
        .order_by(records.c.id)
    )
    return [dict(row) for row in repo.db.execute(query).mappings()]


def totals(rows: list[dict[str, Any]]) -> Totals:
    amounts: dict[Unit, Decimal] = defaultdict(Decimal)
    for row in rows:
        amounts[row["unit"]] += row["amount"]
    return Totals(
        people=len({r["person_id"] for r in rows}),
        relationships=len(rows),
        amounts=amounts,
        teaching_periods=sum(r["teaching_periods"] for r in rows),
    )


def summarize(repo: DomainRepository, organization_id: UUID, as_of: date) -> Summary:
    rows = active(repo, organization_id, as_of)
    return Summary(
        organization_id=organization_id,
        as_of=as_of,
        revision=digest([organization_id, as_of, [revision(r) for r in rows]]),
        organization=totals(rows),
        workplaces=workplace_totals(rows),
    )


def workplace_totals(rows: list[dict[str, Any]]) -> dict[UUID, Totals]:
    workplaces: dict[UUID, list[dict[str, Any]]] = defaultdict(list)
    for row in rows:
        workplaces[row["workplace_id"]].append(row)
    return {k: totals(v) for k, v in workplaces.items()}
