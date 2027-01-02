from collections import defaultdict
from datetime import date
from typing import Any
from uuid import UUID

from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainRead
from bod_school.repository import active_on


class ScheduleClass(DomainRead):
    id: UUID
    name: str


class LessonClasses:
    def __init__(self, repo: DomainRepository) -> None:
        self.classes = {row["id"]: row for row in repo.rows("classes")}
        self.enrollments: dict[UUID, list[dict[str, Any]]] = defaultdict(list)
        for row in repo.rows("class_enrollments"):
            self.enrollments[row["student_id"]].append(row)

    def for_day(
        self,
        students: set[UUID],
        day: date,
        group: dict[str, Any],
        *,
        include_source: bool,
    ) -> list[ScheduleClass]:
        identities = {
            enrollment["class_id"]
            for student in students
            for enrollment in self.enrollments[student]
            if active_on(enrollment, day)
        }
        if include_source and group["source_class_id"] is not None:
            identities.add(group["source_class_id"])
        return sorted(
            (
                ScheduleClass(id=identity, name=self.classes[identity]["name"])
                for identity in identities
                if self.classes[identity]["school_year_id"] == group["school_year_id"]
            ),
            key=lambda row: (row.name, str(row.id)),
        )
