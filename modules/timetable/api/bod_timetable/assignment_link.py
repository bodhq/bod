from datetime import date
from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import authorize, require
from bod_school.audiences import teaches_group

from .repository import effective_occurrence


def resolve_lesson_reference(
    repo: DomainRepository,
    actor: AccessContext,
    source: dict[str, Any],
    occurrence_id: UUID | None,
    entry_id: UUID | None,
    scheduled_date: date | None,
) -> UUID:
    from .models import LessonOccurrences
    from .repository import resolved_lessons
    from .resources import RESOURCES
    from .service import TimetableService

    require(
        (occurrence_id is not None)
        != (entry_id is not None and scheduled_date is not None)
        and (entry_id is None) == (scheduled_date is None),
        "Zvolte konkrétní hodinu nebo předlohu a datum.",
        reason="lesson_reference_identity_invalid",
    )
    if occurrence_id is not None:
        occurrences = repo.rows("lesson_occurrences", id=occurrence_id)
        require(bool(occurrences), "Hodina není dostupná.")
        occurrence = occurrences[0]
        entry, scheduled = effective_occurrence(repo, occurrence)
        entry_id, scheduled_date = entry["id"], scheduled
    assert entry_id is not None and scheduled_date is not None
    lessons = [
        row
        for row in resolved_lessons(repo, include_cancelled=True)
        if row["timetable_entry_id"] == entry_id
        and row["scheduled_date"] == scheduled_date
    ]
    require(
        len(lessons) == 1,
        "Publikovaná hodina není dostupná.",
        reason="lesson_reference_unavailable",
    )
    lesson = lessons[0]
    require(
        lesson["change_type"] != "cancelled",
        "Zrušenou hodinu nelze použít jako nový kontext.",
        reason="lesson_reference_cancelled",
    )
    authorize(
        "timetable.substitute" in actor.permissions
        or (
            actor.context_type == "teacher" and lesson["teacher_id"] == actor.person_id
        ),
        "Hodina patří jinému učiteli.",
    )
    if source.get("group_id") is not None:
        require(
            source["group_id"] == lesson["group_id"]
            and source["subject_id"] == lesson["subject_id"],
            "Hodina neodpovídá skupině a předmětu.",
            reason="lesson_reference_context_mismatch",
        )
    else:
        require(
            set(source["recipient_ids"])
            <= {str(identity) for identity in lesson["students"]},
            "Příjemci formuláře neodpovídají výuce.",
            reason="lesson_reference_audience_mismatch",
        )
    if lesson["lesson_occurrence_id"] is not None:
        return UUID(str(lesson["lesson_occurrence_id"]))
    entity = LessonOccurrences(
        timetable_entry_id=entry_id, scheduled_date=scheduled_date
    )
    repo.add(entity)
    repo.flush()
    service = TimetableService(
        repo.db, next(item for item in RESOURCES if item.name == "lesson_occurrences")
    )
    service.audit(actor, entity, "created", None)
    return entity.id


def media_authorize(
    repo: DomainRepository,
    actor: AccessContext,
    source_type: str,
    source_id: UUID,
    write: bool,
) -> bool | None:
    if source_type not in {"lesson_occurrences", "lesson_changes"}:
        return None
    if write or not ({"timetable.read", "timetable.substitute"} & actor.permissions):
        return False
    if source_type == "lesson_changes":
        changes = repo.rows("lesson_changes", id=source_id)
        if not changes:
            return False
        occurrence_id = changes[0]["lesson_occurrence_id"]
    else:
        occurrence_id = source_id
    from bod_school.parent_access import ParentAccessSnapshot

    from .read_grants import active_grants, grant_allows
    from .repository import resolved_lessons

    lessons = [
        row
        for row in resolved_lessons(repo, include_cancelled=True)
        if row["lesson_occurrence_id"] == occurrence_id
    ]
    for lesson in lessons:
        day = lesson["starts_at"].date()
        if {"timetable.edit", "timetable.substitute"} & actor.permissions:
            return True
        if actor.context_type == "teacher" and lesson["teacher_id"] == actor.person_id:
            return True
        if actor.context_type == "student" and actor.person_id in lesson["students"]:
            return True
        if actor.context_type == "parent":
            version = repo.one("timetable_versions", id=lesson["timetable_version_id"])
            plan = repo.one("teaching_plans", id=version["teaching_plan_id"])
            if (
                ParentAccessSnapshot(repo, actor.person_id).students(
                    day=day, school_year_id=plan["school_year_id"]
                )
                & lesson["students"]
            ):
                return True
        if grant_allows(active_grants(repo, actor), lesson["group_id"], day):
            return True
    return False


def validate_lesson_link(
    repo: DomainRepository,
    actor: AccessContext,
    assignment: dict[str, Any],
    occurrence_id: UUID,
) -> bool:
    occurrences = repo.rows("lesson_occurrences", id=occurrence_id)
    if not occurrences:
        return False
    occurrence = occurrences[0]
    entry = repo.one("timetable_entries", id=occurrence["timetable_entry_id"])
    version = repo.one("timetable_versions", id=entry["timetable_version_id"])
    teaching = repo.one("teaching_assignments", id=entry["teaching_assignment_id"])
    return bool(
        version["status"] in {"published", "archived"}
        and teaching["group_id"] == assignment["group_id"]
        and teaching["subject_id"] == assignment["subject_id"]
        and (
            "assignments.manage" in actor.permissions
            or teaches_group(
                repo,
                actor,
                teaching["group_id"],
                occurrence["scheduled_date"],
                teaching["subject_id"],
            )
        )
    )


def validate_activity_lesson(
    repo: DomainRepository,
    actor: AccessContext,
    activity: dict[str, Any],
    occurrence_id: UUID,
) -> bool:
    occurrences = repo.rows("lesson_occurrences", id=occurrence_id)
    if not occurrences:
        return False
    occurrence = occurrences[0]
    entry, scheduled_date = effective_occurrence(repo, occurrence)
    version = repo.one("timetable_versions", id=entry["timetable_version_id"])
    teaching = repo.one("teaching_assignments", id=entry["teaching_assignment_id"])
    return bool(
        version["status"] in {"published", "archived"}
        and teaching["group_id"] == activity["group_id"]
        and teaching["subject_id"] == activity["subject_id"]
        and (
            "activities.manage" in actor.permissions
            or teaches_group(
                repo,
                actor,
                teaching["group_id"],
                scheduled_date,
                teaching["subject_id"],
            )
        )
    )


def lesson_projection(
    repo: DomainRepository, actor: AccessContext, occurrence_id: UUID
) -> dict[str, Any] | None:
    from datetime import timedelta

    from bod_core.operations.configuration import school_zone
    from bod_school.parent_access import ParentAccessSnapshot

    from .repository import resolved_lessons

    lessons = [
        row
        for row in resolved_lessons(repo, include_cancelled=True)
        if row["lesson_occurrence_id"] == occurrence_id
    ]
    if not lessons:
        return None
    lesson = lessons[0]
    version = repo.one("timetable_versions", id=lesson["timetable_version_id"])
    plan = repo.one("teaching_plans", id=version["teaching_plan_id"])
    day = lesson["starts_at"].astimezone(school_zone(repo)).date()
    can_open = media_authorize(repo, actor, "lesson_occurrences", occurrence_id, False)
    context_permissions = {
        "activities.write",
        "activities.read",
        "activities.respond",
        "assignments.write",
        "assignments.read",
        "assignments.manage",
        "forms.write",
        "forms.read",
        "forms.respond",
        "forms.manage",
    }
    related = False
    if context_permissions & actor.permissions:
        if actor.context_type == "teacher":
            related = lesson["teacher_id"] == actor.person_id
        elif actor.context_type == "student":
            related = actor.person_id in lesson["students"]
        elif actor.context_type == "parent":
            related = bool(
                ParentAccessSnapshot(repo, actor.person_id).students(
                    day=day, school_year_id=plan["school_year_id"]
                )
                & lesson["students"]
            )
    if not (can_open or related):
        return None
    return {
        "lesson_occurrence_id": occurrence_id,
        "timetable_entry_id": lesson["timetable_entry_id"],
        "scheduled_date": lesson["scheduled_date"],
        "starts_at": lesson["starts_at"],
        "ends_at": lesson["ends_at"],
        "group_id": lesson["group_id"],
        "group_name": repo.one("teaching_groups", id=lesson["group_id"])["name"],
        "subject_id": lesson["subject_id"],
        "subject_name": repo.one("subjects", id=lesson["subject_id"])["name"],
        "status": lesson["change_type"] or "scheduled",
        "can_open": bool(can_open),
        "open_target": {
            "module": "timetable",
            "resource": "lesson_occurrences",
            "record_id": occurrence_id,
            "api_path": "/api/v1/timetable/schedule",
            "query": {
                "date_from": day.isoformat(),
                "date_to": (day + timedelta(days=1)).isoformat(),
                "include_cancelled": "true",
            },
        }
        if can_open
        else None,
    }
