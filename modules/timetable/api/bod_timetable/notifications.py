from datetime import date, timedelta
from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.audit.models import AuditEvent
from bod_core.domain.repository import DomainRepository
from bod_core.notifications.service import emit, missing_notification_events
from bod_school.repository import group_students
from sqlmodel import Session

from .calendar_history import record_history
from .repository import resolved_lessons


def audit_recorded(session: Session, event: AuditEvent) -> None:
    record_history(session, event)
    notify_lesson_change(session, event)


def backfill(repo: DomainRepository) -> None:
    for event in missing_notification_events(repo, "lesson_changes"):
        notify_lesson_change(repo.db, event)


def notify_lesson_change(session: Session, event: AuditEvent) -> None:
    if event.entity_type != "lesson_changes":
        return
    data = event.after_data or event.before_data or {}
    if not data.get("lesson_occurrence_id"):
        return
    repo = DomainRepository(session)
    identity = UUID(str(data["lesson_occurrence_id"]))
    occurrence = repo.one("lesson_occurrences", id=identity)
    day = occurrence["scheduled_date"]
    lessons = resolved_lessons(
        repo,
        date_from=min(
            day,
            data.get("replacement_date")
            and date.fromisoformat(data["replacement_date"])
            or day,
        ),
        date_to=max(
            day,
            data.get("replacement_date")
            and date.fromisoformat(data["replacement_date"])
            or day,
        )
        + timedelta(days=1),
        include_cancelled=True,
    )
    selected = [r for r in lessons if r["lesson_occurrence_id"] == identity]
    recipients = {r["teacher_id"] for r in selected} | {
        r["original_teacher_id"] for r in selected
    }
    students = set().union(*(r["students"] for r in selected))
    entry = repo.one("timetable_entries", id=occurrence["timetable_entry_id"])
    assignment = repo.one("teaching_assignments", id=entry["teaching_assignment_id"])
    previous = event.before_data or {}
    audience_dates = {day}
    for value in (previous.get("replacement_date"), data.get("replacement_date")):
        if value:
            audience_dates.add(date.fromisoformat(value))
    for audience_date in audience_dates:
        students.update(group_students(repo, assignment["group_id"], audience_date))
    recipients.update(students)
    recipients.update(
        r["parent_id"]
        for r in repo.rows("parent_students")
        if r["student_id"] in students
    )
    previous = event.before_data or {}
    if previous.get("replacement_teacher_id"):
        recipients.add(UUID(previous["replacement_teacher_id"]))
    emit(
        repo,
        recipient_kind="person",
        key="audit:" + str(event.id),
        created_at=event.created_at,
        event_type="timetable.lesson_changed",
        source_type="lesson_occurrences",
        source_id=str(identity),
        parameters={
            "lesson_occurrence_id": str(identity),
            "change_type": data.get("change_type") if event.after_data else None,
            "operation": event.operation,
            "audience_dates": sorted(d.isoformat() for d in audience_dates),
            "previous_teacher_id": previous.get("replacement_teacher_id"),
            "scheduled_date": day.isoformat(),
        },
        recipients=recipients,
    )


def notification_authorize(
    repo: DomainRepository, actor: AccessContext, event: dict[str, Any]
) -> bool | None:
    if event["source_type"] != "lesson_occurrences":
        return None
    if (
        "timetable.read" not in actor.permissions
        and "timetable.substitute" not in actor.permissions
    ):
        return False
    if (
        "timetable.substitute" in actor.permissions
        or "timetable.edit" in actor.permissions
    ):
        return True
    rows = repo.rows("lesson_occurrences", id=UUID(event["source_id"]))
    if not rows:
        return False
    occurrence = rows[0]
    changes = repo.rows("lesson_changes", lesson_occurrence_id=occurrence["id"])
    day = (changes[0]["replacement_date"] if changes else None) or occurrence[
        "scheduled_date"
    ]
    lessons = [
        r
        for r in resolved_lessons(
            repo, date_from=day, date_to=day + timedelta(days=1), include_cancelled=True
        )
        if r["lesson_occurrence_id"] == occurrence["id"]
    ]
    if actor.context_type == "teacher":
        return event["parameters"].get("previous_teacher_id") == str(
            actor.person_id
        ) or any(
            actor.person_id in {r["teacher_id"], r["original_teacher_id"]}
            for r in lessons
        )
    entry = repo.one("timetable_entries", id=occurrence["timetable_entry_id"])
    assignment = repo.one("teaching_assignments", id=entry["teaching_assignment_id"])
    dates = {occurrence["scheduled_date"], day} | {
        date.fromisoformat(value)
        for value in event["parameters"].get("audience_dates", [])
    }
    from bod_school.audiences import own_students

    year_id = repo.one("teaching_groups", id=assignment["group_id"])["school_year_id"]
    return any(
        own_students(repo, actor, day=audience_date, school_year_id=year_id)
        & group_students(repo, assignment["group_id"], audience_date)
        for audience_date in dates
    )
