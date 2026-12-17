from datetime import date, datetime
from typing import Any
from uuid import UUID

from pydantic import Field

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainRead
from bod_core.modules import hook_results


class RecordTarget(DomainRead):
    module: str
    resource: str
    record_id: UUID
    api_path: str | None = None
    query: dict[str, str] = Field(default_factory=dict)


class LessonLinkContext(DomainRead):
    lesson_occurrence_id: UUID
    timetable_entry_id: UUID
    scheduled_date: date
    starts_at: datetime
    ends_at: datetime
    group_id: UUID
    group_name: str
    subject_id: UUID
    subject_name: str
    status: str
    can_open: bool
    open_target: RecordTarget | None = None


class ChannelLinkContext(DomainRead):
    channel_id: UUID
    conversation_id: UUID
    channel_name: str
    team_name: str
    archived: bool
    open_target: RecordTarget


class LinkedContexts(DomainRead):
    lesson: LessonLinkContext | None = None
    channel: ChannelLinkContext | None = None
    context_blockers: list[str] = Field(default_factory=list)


def project_links(
    repo: DomainRepository,
    actor: AccessContext,
    row: dict[str, Any],
    *,
    mask_ids: bool = False,
) -> dict[str, Any]:
    output = dict(row)
    blockers = []
    for key, field, hook in (
        ("lesson", "lesson_occurrence_id", "school.lesson_projection"),
        ("channel", "channel_id", "communication.channel_projection"),
    ):
        output[key] = None
        if row.get(field) is None:
            continue
        values = hook_results(hook, repo, actor, UUID(str(row[field])))
        output[key] = values[0] if len(values) == 1 else None
        if output[key] is None:
            blockers.append(key + "_unavailable")
            if mask_ids:
                output[field] = None
    output["context_blockers"] = blockers
    return output
