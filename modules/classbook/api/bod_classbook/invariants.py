"""Classbook invariants applied to mutations of prerequisite agendas."""

from typing import Any

from bod_core.access.services import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.services import conflict, instant, overlaps, require
from bod_core.users.models import utcnow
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
    if occurrence_id in getattr(repo, "_batch_classbook_updates", set()):
        return
    conflict(
        bool(repo.rows("classbook_entries", lesson_occurrence_id=occurrence_id)),
        "Výuka už má zápis v třídnici; změň skutečnost oprávněnou opravou.",
    )


def timetable_change_impacts(
    repo: DomainRepository,
    before: list[dict[str, Any]],
    after: list[dict[str, Any]],
    actor: AccessContext | None,
) -> list[dict[str, Any]]:
    result: list[dict[str, Any]] = []
    targets = {lesson["lesson_occurrence_id"]: lesson for lesson in after}
    affected = {lesson["lesson_occurrence_id"] for lesson in before}
    entries = repo.rows("classbook_entries")
    for lesson in before:
        target = targets.get(lesson["lesson_occurrence_id"])
        for row in (
            item
            for item in entries
            if item["lesson_occurrence_id"] == lesson["lesson_occurrence_id"]
        ):
            allowed = actor is not None and (
                "classbook.manage" in actor.permissions
                or (
                    {"classbook.read", "classbook.write"} <= actor.permissions
                    and actor.context_type == "teacher"
                    and row["actual_teacher_id"] == actor.user.id
                )
            )
            unchanged = (
                all(
                    row[key] == lesson[source]
                    for key, source in (
                        ("group_id", "group_id"),
                        ("subject_id", "subject_id"),
                        ("actual_teacher_id", "teacher_id"),
                        ("actual_room_id", "room_id"),
                    )
                )
                and instant(row["starts_at"]) == instant(lesson["starts_at"])
                and instant(row["ends_at"]) == instant(lesson["ends_at"])
            )
            conflict_exists = target is not None and any(
                other["id"] != row["id"]
                and other["lesson_occurrence_id"] not in affected
                and (
                    other["group_id"] == target["group_id"]
                    or other["actual_teacher_id"] == target["teacher_id"]
                )
                and overlaps(
                    other["starts_at"],
                    other["ends_at"],
                    target["starts_at"],
                    target["ends_at"],
                )
                for other in entries
            )
            can_update = bool(
                allowed
                and unchanged
                and target is not None
                and target["change_type"] != "cancelled"
                and row["status"] == "draft"
                and instant(row["starts_at"]) > utcnow()
                and instant(target["starts_at"]) > utcnow()
                and not repo.rows("attendance_records", classbook_entry_id=row["id"])
                and not conflict_exists
            )
            result.append(
                {
                    "occurrence_id": lesson["lesson_occurrence_id"],
                    "source_type": "classbook_entries",
                    "source_id": row["id"],
                    "disposition": "update_draft"
                    if can_update
                    else "requires_correction",
                    "blocking": not can_update,
                }
            )
    return result


def timetable_apply_changes(
    repo: DomainRepository,
    actor: AccessContext,
    before: list[dict[str, Any]],
    after: list[dict[str, Any]],
) -> None:
    from bod_core.access.repository import AccessRepository

    from .models import ClassbookEntries

    targets = {lesson["lesson_occurrence_id"]: lesson for lesson in after}
    impacts = timetable_change_impacts(repo, before, after, actor)
    require(
        not any(item["blocking"] for item in impacts),
        "Zápis třídnice nelze automaticky upravit.",
        reason="classbook_change_requires_correction",
    )
    for item in impacts:
        entity = repo.entity(ClassbookEntries, {"id": item["source_id"]})
        old = entity.model_dump(mode="json")
        target = targets[item["occurrence_id"]]
        entity.starts_at, entity.ends_at = target["starts_at"], target["ends_at"]
        entity.actual_teacher_id, entity.actual_room_id = (
            target["teacher_id"],
            target["room_id"],
        )
        entity.updated_by, entity.updated_at = actor.user.id, utcnow()
        repo.add(entity)
        repo.flush()
        AccessRepository(repo.db).audit(
            actor,
            "classbook.entry_rescheduled",
            "classbook_entries",
            str(entity.id),
            before=old,
            after=entity.model_dump(mode="json") | {"reason": "timetable_change"},
            operation="updated",
        )
