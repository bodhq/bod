"""Resolve Czech days off from the bundled calendar checked by the repository."""

import json
from datetime import date, timedelta
from pathlib import Path
from typing import Literal

from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import require
from bod_core.operations.service import digest
from pydantic import Field

DATA = json.loads(Path(__file__).with_suffix(".json").read_text(encoding="utf-8"))
VERSION = digest(DATA)
DISTRICTS = {
    district: index for index, group in enumerate(DATA["groups"]) for district in group
}
Term = Literal["public", "autumn", "christmas", "midyear", "spring", "easter", "summer"]


class CzechSelection(DomainInput):
    ids: list[Term] = Field(min_length=1, max_length=7)
    version: str = Field(max_length=100)
    region: str | None = Field(default=None, max_length=100)


class DayOffPeriod(DomainInput):
    starts_on: date
    ends_on: date = Field(description="První den mimo období.")
    kind: Literal["holiday", "vacation", "director_day", "other"]
    source: str = Field(max_length=100)
    version: str = Field(max_length=100)
    proposal_id: str | None = Field(default=None, max_length=150)
    region: str | None = Field(default=None, max_length=100)
    reason: str = Field(max_length=250)


class CzechProposals(DomainRead):
    version: str
    regions: list[str]
    periods: list[DayOffPeriod]


def proposals(start: date, end: date, region: str | None) -> CzechProposals:
    first = start.year
    second = first + 1
    schedule = DATA["schedules"].get(str(first))
    require(
        schedule is not None
        and start == date(first, 9, 1)
        and end <= date(second, 9, 1),
        "Pro tento školní rok nejsou dostupné návrhy volna.",
        reason="calendar_year_unsupported",
    )
    require(
        region is None or region in DISTRICTS,
        "Neznámý okres nebo městská část.",
        reason="calendar_region_invalid",
    )
    periods: list[DayOffPeriod] = []

    def add(term: Term, reason: str, day: date, length: int = 1) -> None:
        periods.append(
            DayOffPeriod(
                starts_on=day,
                ends_on=day + timedelta(days=length),
                kind="holiday" if term == "public" else "vacation",
                source=DATA["law"] if term == "public" else schedule["source"],
                version=VERSION,
                proposal_id=term,
                region=region if term == "spring" else None,
                reason=reason,
            )
        )

    parse = date.fromisoformat
    easter = parse(schedule["easterThursday"])
    for holiday in [
        *(
            parse(f"{first}-{day}")
            for day in ("09-28", "10-28", "11-17", "12-24", "12-25", "12-26")
        ),
        date(second, 1, 1),
        easter + timedelta(days=1),
        easter + timedelta(days=4),
        *(parse(f"{second}-{day}") for day in ("05-01", "05-08", "07-05", "07-06")),
    ]:
        add("public", "Svátek", holiday)
    for day in schedule["autumn"]:
        add("autumn", "Podzimní prázdniny", parse(day))
    term: Term
    for term, label in (
        ("christmas", "Vánoční prázdniny"),
        ("summer", "Hlavní prázdniny"),
    ):
        begins = parse(schedule[term + "Start"])
        add(term, label, begins, (parse(schedule[term + "End"]) - begins).days + 1)
    add("midyear", "Pololetní prázdniny", parse(schedule["midyear"]))
    add("easter", "Velikonoční prázdniny", easter)
    if region is not None:
        add(
            "spring",
            "Jarní prázdniny",
            parse(schedule["springStarts"][DISTRICTS[region]]),
            7,
        )
    return CzechProposals(version=VERSION, regions=sorted(DISTRICTS), periods=periods)
