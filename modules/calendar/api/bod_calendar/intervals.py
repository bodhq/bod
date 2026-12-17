from datetime import date, datetime
from typing import Any

from bod_core.domain.service import instant
from bod_core.domain.workflows import record_revision
from bod_core.operations.configuration import school_zone


def actual_intervals(repo: Any, events: list[dict[str, Any]]) -> list[dict[str, Any]]:
    identities = {event["id"] for event in events}
    occurrences: dict[Any, list[dict[str, Any]]] = {}
    for row in repo.rows("school_event_occurrences"):
        if row["event_id"] in identities and row["status"] == "scheduled":
            occurrences.setdefault(row["event_id"], []).append(row)
    result = []
    for event in events:
        result.append(
            event
            | {
                "target_scope": "base_event",
                "occurrence_id": None,
                "series_id": None,
                "is_exception": False,
                "event_revision": record_revision(event),
                "occurrence_revision": None,
            }
        )
        for occurrence in occurrences.get(event["id"], []):
            result.append(
                event
                | {
                    "target_scope": "occurrence",
                    "occurrence_id": occurrence["id"],
                    "series_id": occurrence.get("series_id"),
                    "is_exception": occurrence.get("is_exception", False),
                    "starts_at": occurrence["starts_at"],
                    "ends_at": occurrence["ends_at"],
                    "event_revision": record_revision(event),
                    "occurrence_revision": record_revision(occurrence),
                }
            )
    return sorted(
        result,
        key=lambda row: (
            row["starts_at"],
            str(row["id"]),
            str(row["occurrence_id"] or ""),
        ),
    )


def audience_day(repo: Any, starts_at: datetime) -> date:
    return instant(starts_at).astimezone(school_zone(repo)).date()
