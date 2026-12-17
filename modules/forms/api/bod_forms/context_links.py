from datetime import date, datetime
from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.links import LinkedContexts
from bod_core.operations.schemas import RevisionCommand


def timetable_change_impacts(
    repo: Any,
    before: list[dict[str, Any]],
    after: list[dict[str, Any]],
    actor: AccessContext | None,
) -> list[dict[str, Any]]:
    result = []
    for lesson in before:
        occurrence_id = lesson["lesson_occurrence_id"]
        for row in repo.rows("form_context_links", lesson_occurrence_id=occurrence_id):
            result.append(
                {
                    "occurrence_id": occurrence_id,
                    "source_type": "form_versions",
                    "source_id": row["version_id"],
                    "disposition": "link_preserved",
                    "blocking": False,
                }
            )
    return result


class ContextCreate(RevisionCommand):
    lesson_occurrence_id: UUID | None = None
    timetable_entry_id: UUID | None = None
    scheduled_date: date | None = None
    channel_id: UUID | None = None


class ContextRead(LinkedContexts):
    id: UUID
    version_id: UUID
    lesson_occurrence_id: UUID | None
    channel_id: UUID | None
    created_by: UUID
    created_at: datetime
