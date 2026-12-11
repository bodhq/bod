"""School-owned record invariants exposed to dependent agendas."""

from typing import Any

from bod_core.domain.services import conflict


def validate_group_source(data: dict[str, Any], old: dict[str, Any]) -> None:
    conflict(
        any(
            data[key] != old[key]
            for key in (
                "school_year_id",
                "membership_mode",
                "source_class_id",
                "division_id",
                "position",
            )
        ),
        "Používané skupině nelze změnit její zdroj ani školní rok.",
    )
