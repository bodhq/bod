from collections import defaultdict
from typing import Any
from uuid import UUID

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainRead
from bod_rooms.equipment import EquipmentChoice, EquipmentTypeRead, equipment_by_room
from bod_rooms.equipment import view as equipment_view
from bod_school.schemas import SchoolYearsRead
from fastapi import APIRouter
from pydantic import Field

from .planning_router import router as base_router
from .planning_router import service
from .repository import planning_teachers

router = APIRouter(
    prefix=base_router.prefix,
    tags=["timetable planning resources"],
    dependencies=base_router.dependencies,
    responses=base_router.responses,
)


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


@router.get("/planning-school-years", response_model=list[SchoolYearsRead])
def school_years(actor: CurrentContextDep, session: SessionDep) -> object:
    current = service(session, readonly=True)
    permission = (
        "timetable.edit"
        if "timetable.edit" in actor.permissions
        else "timetable.substitute"
    )
    return current.transaction(
        actor,
        permission,
        lambda _fresh: sorted(
            current.repo.rows("school_years"),
            key=lambda row: (row["starts_on"], str(row["id"])),
            reverse=True,
        ),
    )


@router.get("/planning-resources", response_model=PlanningResources)
def planning_resources(
    school_year_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, readonly=True)
    permission = (
        "timetable.edit"
        if "timetable.edit" in actor.permissions
        else "timetable.substitute"
    )

    def read(_fresh: AccessContext) -> PlanningResources:
        year = current.repo.one("school_years", id=school_year_id)
        rooms = sorted(current.repo.rows("rooms"), key=lambda row: row["code"])
        equipment = equipment_by_room(current.repo, {row["id"] for row in rooms})
        return PlanningResources(
            school_year=SchoolYearsRead.model_validate(year),
            teachers=sorted(
                [
                    TeacherChoice(
                        id=u["id"],
                        is_active=u["is_active"],
                        name=u["display_name"]
                        or " ".join(p for p in (u["first_name"], u["last_name"]) if p)
                        or u["username"],
                    )
                    for u in planning_teachers(current.repo)
                ],
                key=lambda row: (row.name.casefold(), str(row.id)),
            ),
            subjects=[
                SubjectChoice.model_validate(r)
                for r in sorted(current.repo.rows("subjects"), key=lambda r: r["code"])
            ],
            groups=planning_groups(current.repo, year),
            rooms=[
                RoomChoice.model_validate(row | {"equipment": equipment[row["id"]]})
                for row in rooms
            ],
            room_types=[
                RoomTypeChoice.model_validate(r)
                for r in sorted(
                    current.repo.rows("room_types"), key=lambda r: r["code"]
                )
            ],
            equipment_types=[
                EquipmentTypeRead.model_validate(equipment_view(row))
                for row in sorted(
                    current.repo.rows("room_equipment_types"),
                    key=lambda row: row["code"],
                )
            ],
        )

    return current.transaction(actor, permission, read)
