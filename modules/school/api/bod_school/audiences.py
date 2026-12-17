from datetime import date
from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.modules import hook_results

from .repository import group_students


def own_students(
    repo: DomainRepository,
    actor: AccessContext,
    *,
    day: date | None = None,
    school_year_id: UUID | None = None,
) -> set[UUID]:
    if actor.context_type == "student":
        return {actor.person_id}
    if actor.context_type == "parent":
        from .parent_access import ParentAccessSnapshot

        return ParentAccessSnapshot(repo, actor.person_id).students(
            day=day, school_year_id=school_year_id
        )
    return set()


def teaches_group(
    repo: DomainRepository,
    actor: AccessContext,
    group_id: UUID,
    day: date,
    subject_id: UUID | None = None,
) -> bool:
    if actor.context_type != "teacher":
        return False
    group = repo.one("teaching_groups", id=group_id)
    students = group_students(repo, group_id, day)
    classes = {
        r["id"]: r for r in repo.rows("classes", school_year_id=group["school_year_id"])
    }
    own = {
        r["student_id"]
        for r in repo.rows("class_enrollments")
        if r["class_id"] in classes
        and classes[r["class_id"]]["class_teacher_id"] == actor.person_id
        and r["valid_from"] <= day
        and (r["valid_to"] is None or day < r["valid_to"])
    }
    if students and students <= own:
        return True
    return any(
        result is True
        for result in hook_results(
            "school.teaches_group", repo, actor, group_id, day, subject_id
        )
    )


def recipient_allowed(
    repo: DomainRepository,
    actor: AccessContext,
    student_ids: list[str],
    *,
    day: date | None = None,
    school_year_id: UUID | None = None,
) -> bool:
    return bool(
        own_students(repo, actor, day=day, school_year_id=school_year_id)
        & {UUID(s) for s in student_ids}
    )


class SchoolAudience:
    def __init__(self, repo: DomainRepository, actor: AccessContext) -> None:
        from bod_core.operations.configuration import school_zone

        from .parent_access import ParentAccessSnapshot

        self.actor = actor
        self.access = (
            ParentAccessSnapshot(repo, actor.person_id)
            if actor.context_type == "parent"
            else None
        )
        self.zone = school_zone(repo) if self.access else None
        self.groups = (
            {r["id"]: r["school_year_id"] for r in repo.rows("teaching_groups")}
            if self.access
            else {}
        )
        self.years = repo.rows("school_years") if self.access else []

    def students(self, row: dict[str, Any], *, day: date | None = None) -> set[UUID]:
        from datetime import datetime
        from zoneinfo import ZoneInfo

        from bod_core.domain.service import instant

        if self.actor.context_type == "student":
            return {self.actor.person_id}
        if self.access is None:
            return set()
        if day is None:
            value = (
                row.get("graded_on")
                or row.get("starts_at")
                or row.get("published_at")
                or row.get("created_at")
            )
            if isinstance(value, datetime):
                day = (
                    instant(value)
                    .astimezone(
                        ZoneInfo(row["timezone"]) if row.get("timezone") else self.zone
                    )
                    .date()
                )
            elif isinstance(value, date):
                day = value
        year_id = row.get("school_year_id") or self.groups.get(row.get("group_id"))
        if day is not None and year_id is None:
            year_id = next(
                (y["id"] for y in self.years if y["starts_on"] <= day < y["ends_on"]),
                None,
            )
        return self.access.students(day=day, school_year_id=year_id)

    def recipient_allowed(self, row: dict[str, Any]) -> bool:
        return bool(self.students(row) & {UUID(s) for s in row["recipient_ids"]})


def record_students(
    repo: DomainRepository,
    actor: AccessContext,
    row: dict[str, Any],
    *,
    day: date | None = None,
) -> set[UUID]:
    return SchoolAudience(repo, actor).students(row, day=day)


def record_recipient_allowed(
    repo: DomainRepository, actor: AccessContext, row: dict[str, Any]
) -> bool:
    return SchoolAudience(repo, actor).recipient_allowed(row)
