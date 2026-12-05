"""Timetable invariants contributed to mutations of prerequisite agendas."""

from datetime import date
from typing import Any

from bod_core.domain.repository import DomainRepository
from bod_core.domain.services import conflict
from bod_core.users.models import utcnow
from bod_school.validation import validate_group_source

from .repository import SCHOOL_ZONE
from .services import validate_published


def roster_changed(repo: DomainRepository, rows: list[dict[str, Any]]) -> None:
    start = min(row["valid_from"] for row in rows)
    end = max(row["valid_to"] or date.max for row in rows)
    # Membership changes protect history; current room properties affect today onward.
    validate_published(repo, date_from=start, date_to=end, check_resources=False)
    validate_published(
        repo, date_from=max(start, utcnow().astimezone(SCHOOL_ZONE).date()), date_to=end
    )


def rooms_changed(repo: DomainRepository) -> None:
    validate_published(repo, date_from=utcnow().astimezone(SCHOOL_ZONE).date())


def school_before_write(
    repo: DomainRepository, table: str, data: dict[str, Any], old: dict[str, Any] | None
) -> None:
    if old is None:
        return
    if table == "school_years" and any(
        plan["frozen_at"] is not None
        for plan in repo.rows("teaching_plans", school_year_id=old["id"])
    ):
        conflict(
            data["starts_on"] != old["starts_on"] or data["ends_on"] != old["ends_on"],
            "Školní rok zmrazeného plánu nesmí změnit své hranice.",
        )
    if table == "teaching_groups" and repo.rows(
        "teaching_assignments", group_id=old["id"]
    ):
        validate_group_source(data, old)
