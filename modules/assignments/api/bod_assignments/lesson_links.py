from datetime import date, datetime
from typing import Any, ClassVar, Literal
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
    result: list[dict[str, Any]] = []
    for lesson in before:
        occurrence_id = lesson["lesson_occurrence_id"]
        for row in repo.rows(
            "assignment_lesson_links", lesson_occurrence_id=occurrence_id
        ):
            result.append(
                {
                    "occurrence_id": occurrence_id,
                    "source_type": "school_assignments",
                    "source_id": row["assignment_id"],
                    "disposition": "link_preserved",
                    "blocking": False,
                }
            )
        versions = {
            row["version_id"]
            for row in repo.rows(
                "activity_context_links", lesson_occurrence_id=occurrence_id
            )
        }
        versions.update(
            row["version_id"]
            for row in repo.rows(
                "activity_live_sessions", lesson_occurrence_id=occurrence_id
            )
        )
        for version_id in sorted(versions, key=str):
            result.append(
                {
                    "occurrence_id": occurrence_id,
                    "source_type": "activity_versions",
                    "source_id": version_id,
                    "disposition": "link_preserved",
                    "blocking": False,
                }
            )
    return result


class LinkLesson(RevisionCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset(
        {"timetable_entry_id", "scheduled_date"}
    )
    lesson_occurrence_id: UUID | None = None
    timetable_entry_id: UUID | None = None
    scheduled_date: date | None = None


class LessonLinkRead(LinkedContexts):
    id: UUID
    assignment_id: UUID
    lesson_occurrence_id: UUID
    created_by: UUID
    created_at: datetime
    assignment_revision: str
    timetable_installed: bool
    relation_kind: Literal["lesson_occurrence"] = "lesson_occurrence"


class LinkChannel(RevisionCommand):
    channel_id: UUID


class ChannelLinkRead(LinkedContexts):
    id: UUID
    assignment_id: UUID
    channel_id: UUID
    created_by: UUID
    created_at: datetime
    assignment_revision: str
