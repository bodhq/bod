"""Compare complete half-open employment periods at change boundaries."""

from datetime import date
from itertools import pairwise
from uuid import UUID

from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import require
from bod_core.operations.service import digest, reject
from pydantic import Field

from .personnel import (
    Comparison,
    Totals,
    active,
    compare_totals,
    revision,
    totals,
    workplace_totals,
)


class PeriodTotals(DomainInput):
    valid_from: date
    valid_to: date
    organization: Totals
    workplaces: dict[UUID, Totals] = Field(max_length=1000)


class PeriodSummary(DomainRead):
    organization_id: UUID
    valid_from: date
    valid_to: date
    revision: str
    periods: list[PeriodTotals]


class ComparePeriods(DomainInput):
    organization_id: UUID
    valid_from: date
    valid_to: date
    expected_revision: str = Field(pattern=r"^[a-f0-9]{64}$")
    periods: list[PeriodTotals] = Field(max_length=1000)


class PeriodDifference(DomainRead):
    valid_from: date
    valid_to: date
    missing_period: bool
    differences: Comparison | None


class PeriodComparison(DomainRead):
    matches: bool
    differences: list[PeriodDifference]


def summarize_period(
    repo: DomainRepository, organization_id: UUID, valid_from: date, valid_to: date
) -> PeriodSummary:
    require(
        valid_from < valid_to, "Neplatné období.", reason="personnel_period_invalid"
    )
    rows = active(repo, organization_id, valid_from, until=valid_to)
    cuts = {valid_from, valid_to}
    for row in rows:
        for day in (row["valid_from"], row["valid_to"]):
            if day and valid_from < day < valid_to:
                cuts.add(day)
    require(len(cuts) <= 1001, "Zvolte kratší období.", reason="personnel_period_limit")
    periods = []
    for start, end in pairwise(sorted(cuts)):
        current = [
            r
            for r in rows
            if r["valid_from"] <= start
            and (r["valid_to"] is None or start < r["valid_to"])
        ]
        periods.append(
            PeriodTotals(
                valid_from=start,
                valid_to=end,
                organization=totals(current),
                workplaces=workplace_totals(current),
            )
        )
    return PeriodSummary(
        organization_id=organization_id,
        valid_from=valid_from,
        valid_to=valid_to,
        revision=digest(
            [organization_id, valid_from, valid_to, [revision(r) for r in rows]]
        ),
        periods=periods,
    )


def compare_periods(
    repo: DomainRepository, payload: ComparePeriods
) -> PeriodComparison:
    local = summarize_period(
        repo, payload.organization_id, payload.valid_from, payload.valid_to
    )
    if local.revision != payload.expected_revision:
        reject("stale_personnel_summary", "Souhrn se změnil. Zopakujte kontrolu.")
    supplied = sorted(payload.periods, key=lambda row: row.valid_from)
    cuts = {p.valid_from for p in local.periods} | {payload.valid_to}
    previous = payload.valid_from
    for period in supplied:
        require(
            previous <= period.valid_from < period.valid_to <= payload.valid_to,
            "Období se nesmí překrývat ani přesahovat kontrolovaný interval.",
            reason="personnel_period_invalid",
        )
        cuts.update((period.valid_from, period.valid_to))
        previous = period.valid_to

    differences = []
    i = j = 0
    for start, end in pairwise(sorted(cuts)):
        while local.periods[i].valid_to <= start:
            i += 1
        while j < len(supplied) and supplied[j].valid_to <= start:
            j += 1
        diff = None
        if j < len(supplied) and supplied[j].valid_from <= start:
            expected, actual = local.periods[i], supplied[j]
            diff = compare_totals(
                expected.organization,
                expected.workplaces,
                actual.organization,
                actual.workplaces,
            )
            if diff.matches:
                continue
        differences.append(
            PeriodDifference(
                valid_from=start,
                valid_to=end,
                missing_period=diff is None,
                differences=diff,
            )
        )
    return PeriodComparison(matches=not differences, differences=differences)
