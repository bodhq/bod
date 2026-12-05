"""Classbook invariants applied to mutations of prerequisite agendas."""

from typing import Any

from bod_core.domain.repository import DomainRepository
from bod_core.domain.services import conflict
from bod_school.validation import validate_group_source


def school_before_write(
    repo: DomainRepository, table: str, data: dict[str, Any], old: dict[str, Any] | None
) -> None:
    if (
        old
        and table == "teaching_groups"
        and repo.rows("classbook_entries", group_id=old["id"])
    ):
        validate_group_source(data, old)


def timetable_before_change(repo: DomainRepository, occurrence_id: Any) -> None:
    conflict(
        bool(repo.rows("classbook_entries", lesson_occurrence_id=occurrence_id)),
        "Výuka už má zápis v třídnici; změň skutečnost oprávněnou opravou.",
    )
