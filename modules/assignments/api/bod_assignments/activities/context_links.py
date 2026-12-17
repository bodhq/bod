from datetime import date, datetime
from uuid import UUID

from bod_core.domain.links import LinkedContexts
from bod_core.operations.schemas import RevisionCommand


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
