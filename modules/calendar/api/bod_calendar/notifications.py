from datetime import date
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import instant
from bod_school.audiences import record_recipient_allowed, teaches_group
from bod_school.parent_access import ParentAccessSnapshot


def event_types() -> set[str]:
    return {
        "calendar.event_created",
        "calendar.event_published",
        "calendar.event_changed",
        "calendar.event_cancelled",
        "calendar.audience_removed",
        "calendar.occurrence_changed",
    }


def authorize(
    repo: DomainRepository, actor: AccessContext, event: dict[str, Any]
) -> bool | None:
    if event["event_type"] not in event_types():
        return None
    if event["event_type"] == "calendar.occurrence_changed":
        if event["source_type"] != "school_event_occurrences" or not (
            {"calendar.read", "calendar.write", "calendar.manage"} & actor.permissions
        ):
            return False
        occurrences = repo.rows("school_event_occurrences", id=UUID(event["source_id"]))
        if not occurrences:
            return False
        source = repo.rows("school_events", id=occurrences[0]["event_id"])
        if not source:
            return False
        row = source[0] | {
            "starts_at": occurrences[0]["starts_at"],
            "ends_at": occurrences[0]["ends_at"],
        }
        if "calendar.manage" in actor.permissions or (
            "calendar.write" in actor.permissions
            and row["organizer_id"] == actor.user.id
        ):
            return True
        if row["status"] == "draft":
            return False
        from .occurrences import occurrence_recipient_allowed

        if occurrence_recipient_allowed(repo, actor, row):
            return True
        day = instant(row["starts_at"]).astimezone(ZoneInfo(row["timezone"])).date()
        return any(
            teaches_group(repo, actor, UUID(group), day)
            for group in row["target_group_ids"]
        )
    if event["source_type"] != "school_events" or not (
        {"calendar.read", "calendar.write", "calendar.manage"} & actor.permissions
    ):
        return False
    rows = repo.rows("school_events", id=UUID(event["source_id"]))
    if not rows:
        return False
    row = rows[0]
    if event["event_type"] == "calendar.audience_removed":
        if str(actor.user.id) not in event["recipients"]:
            return False
        parameters = event.get("parameters") or {}
        try:
            student_id = UUID(parameters["student_id"])
            day = date.fromisoformat(parameters["day"])
            years = [UUID(identity) for identity in parameters["school_year_ids"]]
        except (KeyError, TypeError, ValueError):
            return False
        if actor.context_type == "student":
            return actor.person_id == student_id
        if actor.context_type != "parent":
            return False
        access = ParentAccessSnapshot(repo, actor.person_id)
        return any(
            student_id in access.students(day=day, school_year_id=year)
            for year in years
        )
    if "calendar.manage" in actor.permissions or (
        "calendar.write" in actor.permissions and row["organizer_id"] == actor.user.id
    ):
        return True
    if row["status"] == "draft":
        return False
    if record_recipient_allowed(repo, actor, row):
        return True
    day = instant(row["starts_at"]).astimezone(ZoneInfo(row["timezone"])).date()
    return any(
        teaches_group(repo, actor, UUID(group), day)
        for group in row["target_group_ids"]
    )


def recipients(repo: DomainRepository, event: dict[str, Any]) -> set[UUID]:
    students = {UUID(identity) for identity in event["recipient_ids"]}
    candidates = {
        row["parent_id"]
        for row in repo.rows("parent_students")
        if row["student_id"] in students
    }
    day = instant(event["starts_at"]).astimezone(ZoneInfo(event["timezone"])).date()
    years = {
        repo.one("teaching_groups", id=UUID(group))["school_year_id"]
        for group in event["target_group_ids"]
    }
    parents = set()
    for parent in candidates:
        access = ParentAccessSnapshot(repo, parent)
        if any(
            students & access.students(day=day, school_year_id=year) for year in years
        ):
            parents.add(parent)
    return students | parents


def removed_recipients(
    repo: DomainRepository, old: dict[str, Any], current: dict[str, Any]
) -> list[tuple[UUID, UUID, date, list[UUID]]]:
    old_students = {UUID(identity) for identity in old["recipient_ids"]}
    removed = recipients(repo, old) - recipients(repo, current)
    if not removed:
        return []
    day = instant(old["starts_at"]).astimezone(ZoneInfo(old["timezone"])).date()
    years = sorted(
        {
            repo.one("teaching_groups", id=UUID(group))["school_year_id"]
            for group in old["target_group_ids"]
        },
        key=str,
    )
    result = [(student, student, day, years) for student in old_students & removed]
    access_by_parent: dict[UUID, ParentAccessSnapshot] = {}
    for link in repo.rows("parent_students"):
        parent, student = link["parent_id"], link["student_id"]
        if parent not in removed or student not in old_students:
            continue
        if parent not in access_by_parent:
            access_by_parent[parent] = ParentAccessSnapshot(repo, parent)
        if any(
            student in access_by_parent[parent].students(day=day, school_year_id=year)
            for year in years
        ):
            result.append((parent, student, day, years))
    return sorted(result, key=lambda item: (str(item[0]), str(item[1])))
