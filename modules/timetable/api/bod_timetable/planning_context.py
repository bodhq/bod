from collections import defaultdict
from typing import Any
from uuid import UUID

from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainRead
from bod_rooms.equipment import EquipmentChoice, EquipmentTypeRead
from bod_school.schemas import SchoolYearsRead
from pydantic import Field


class TeacherChoice(DomainRead):
    id: UUID
    name: str
    is_active: bool


class SubjectChoice(DomainRead):
    id: UUID
    code: str
    name: str


class GroupChoice(DomainRead):
    id: UUID
    name: str
    source_class_id: UUID | None = None
    class_ids: list[UUID] = Field(default_factory=list)


def planning_groups(repo: DomainRepository, year: dict[str, Any]) -> list[GroupChoice]:
    groups = repo.rows("teaching_groups", school_year_id=year["id"])
    classes = {row["id"] for row in repo.rows("classes", school_year_id=year["id"])}
    divisions = {
        row["id"]: row["class_id"]
        for row in repo.rows("group_divisions")
        if row["class_id"] in classes
    }
    enrollments: dict[UUID, list[dict[str, Any]]] = defaultdict(list)
    for row in repo.rows("class_enrollments"):
        if row["class_id"] in classes:
            enrollments[row["student_id"]].append(row)
    links: dict[UUID, set[UUID]] = defaultdict(set)
    for member in repo.rows("teaching_group_memberships"):
        for enrollment in enrollments[member["student_id"]]:
            if max(
                year["starts_on"], member["valid_from"], enrollment["valid_from"]
            ) < min(
                year["ends_on"],
                member["valid_to"] or year["ends_on"],
                enrollment["valid_to"] or year["ends_on"],
            ):
                links[member["group_id"]].add(enrollment["class_id"])
    choices: list[GroupChoice] = []
    for group in groups:
        class_ids = links[group["id"]]
        if group["source_class_id"]:
            class_ids.add(group["source_class_id"])
        if group["division_id"] in divisions:
            class_ids.add(divisions[group["division_id"]])
        choices.append(GroupChoice(**group, class_ids=sorted(class_ids, key=str)))
    return sorted(choices, key=lambda group: (group.name, str(group.id)))


class RoomChoice(DomainRead):
    id: UUID
    code: str
    name: str | None
    room_type_code: str
    capacity: int
    is_active: bool
    equipment: list[EquipmentChoice]


class RoomTypeChoice(DomainRead):
    code: str
    name: str


class PlanningResources(DomainRead):
    school_year: SchoolYearsRead
    teachers: list[TeacherChoice]
    subjects: list[SubjectChoice]
    groups: list[GroupChoice]
    rooms: list[RoomChoice]
    room_types: list[RoomTypeChoice]
    equipment_types: list[EquipmentTypeRead]
