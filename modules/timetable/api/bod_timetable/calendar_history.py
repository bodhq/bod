from uuid import UUID

from bod_core.audit.models import AuditEvent
from bod_core.domain.repository import DomainRepository
from sqlalchemy import Connection, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlmodel import Session, SQLModel

from .models import CalendarArchive, LessonChangeHistory


def record_history(db: Session | Connection, event: AuditEvent) -> None:
    before = event.before_data or {}
    after = event.after_data or {}
    if event.entity_type == "lesson_changes":
        occurrence = after.get("lesson_occurrence_id") or before.get(
            "lesson_occurrence_id"
        )
        if not occurrence:
            return
        row = LessonChangeHistory.model_validate(
            {
                "event_id": event.id,
                "lesson_occurrence_id": occurrence,
                "changed_at": event.created_at,
                "previous_teacher_id": before.get("replacement_teacher_id"),
                "next_teacher_id": after.get("replacement_teacher_id"),
                "previous_date": before.get("replacement_date"),
                "previous_time_slot_id": before.get("replacement_time_slot_id"),
                "cancelled": after.get("change_type") == "cancelled",
            }
        )
        store(db, row)
    elif (
        event.entity_type == "timetable_versions"
        and before.get("status") == "published"
        and after.get("status") == "archived"
    ):
        store(
            db,
            CalendarArchive.model_validate(
                {
                    "version_id": after["id"],
                    "cutoff": after["valid_from"]
                    if after.get("is_fully_replaced")
                    else after["valid_to"],
                    "previous_end": before.get("valid_to"),
                }
            ),
        )


def store(db: Session | Connection, row: SQLModel) -> None:
    # pri obnove oznameni muze stejna udalost prijit znovu
    table = SQLModel.metadata.tables[str(row.__tablename__)]
    db.execute(insert(table).values(**row.model_dump()).on_conflict_do_nothing())


def previous_teaching(repo: DomainRepository, person_id: UUID) -> set[UUID]:
    history = repo.table("timetable_lesson_change_history")
    return set(
        repo.db.execute(
            select(history.c.lesson_occurrence_id).where(
                or_(
                    history.c.previous_teacher_id == person_id,
                    history.c.next_teacher_id == person_id,
                )
            )
        ).scalars()
    )
