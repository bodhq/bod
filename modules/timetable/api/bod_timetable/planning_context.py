from uuid import UUID

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.schemas import DomainRead
from bod_school.schemas import SchoolYearsRead
from fastapi import APIRouter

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


class RoomChoice(DomainRead):
    id: UUID
    code: str
    name: str | None
    room_type_code: str
    capacity: int
    is_active: bool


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


@router.get("/planning-school-years", response_model=list[SchoolYearsRead])
def school_years(actor: CurrentContextDep, session: SessionDep) -> object:
    current = service(session, readonly=True)
    return current.transaction(
        actor,
        "timetable.edit",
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

    def read(_fresh: AccessContext) -> PlanningResources:
        year = current.repo.one("school_years", id=school_year_id)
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
            groups=[
                GroupChoice.model_validate(r)
                for r in sorted(
                    current.repo.rows("teaching_groups", school_year_id=school_year_id),
                    key=lambda r: (r["name"], str(r["id"])),
                )
            ],
            rooms=[
                RoomChoice.model_validate(r)
                for r in sorted(current.repo.rows("rooms"), key=lambda r: r["code"])
            ],
            room_types=[
                RoomTypeChoice.model_validate(r)
                for r in sorted(
                    current.repo.rows("room_types"), key=lambda r: r["code"]
                )
            ],
        )

    return current.transaction(actor, "timetable.edit", read)
