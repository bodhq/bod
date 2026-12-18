from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_rooms.equipment import EquipmentTypeRead, equipment_by_room
from bod_rooms.equipment import view as equipment_view
from bod_school.schemas import SchoolYearsRead

from ..planning import service
from ..planning_context import (
    PlanningResources,
    RoomChoice,
    RoomTypeChoice,
    SubjectChoice,
    TeacherChoice,
    planning_groups,
)
from ..repository import planning_teachers
from ._shared import planning_router

router = planning_router("timetable planning resources")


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
