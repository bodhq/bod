from datetime import date
from typing import Annotated, Any, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import authorize, conflict, require
from bod_core.modules import hook_results
from fastapi import Query
from sqlalchemy import exists, func, or_, select

from ..actions import (
    DivisionCompleteness,
    GenerateDivision,
    SchoolChildRead,
    TeachingChoice,
    TeachingChoiceStudent,
    UnassignedStudentRead,
)
from ..directory import (
    DirectoryFilters,
    RecipientChoice,
    RecipientPage,
    resolve_directory,
)
from ..models import TeachingGroupMemberships
from ..people import role_filter
from ..repository import (
    active_on,
    division_completeness,
    group_candidates,
    group_students,
)
from ..resources import RESOURCES
from ..schemas import (
    CreateGroupFromFilter,
    FilteredGroupResult,
    GroupCandidate,
    GroupCandidateFilters,
    PopulateGroupFromFilter,
    TeachingGroupMembershipsRead,
)
from ..service import SchoolDomainService

router = domain_router("/school", "school workflows")


@router.get("/unassigned-students", response_model=list[UnassignedStudentRead])
def unassigned_students(
    school_year_id: UUID,
    on_date: date,
    actor: CurrentContextDep,
    session: SessionDep,
    q: str = Query("", max_length=100),
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def read(_fresh: AccessContext) -> list[UnassignedStudentRead]:
        year = current.repo.one("school_years", id=school_year_id)
        require(
            year["starts_on"] <= on_date < year["ends_on"],
            "Datum musí patřit do zvoleného školního roku.",
            reason="school_unassigned_date_invalid",
        )
        users = current.repo.table("people")
        enrollments = current.repo.table("class_enrollments")
        student_role = role_filter(current.repo, users, "student")
        assigned = exists(
            select(1).where(
                enrollments.c.student_id == users.c.id,
                enrollments.c.valid_from <= on_date,
                or_(enrollments.c.valid_to.is_(None), on_date < enrollments.c.valid_to),
            )
        )
        full_name = func.trim(
            func.coalesce(users.c.first_name, "")
            + " "
            + func.coalesce(users.c.last_name, "")
        )
        name = func.coalesce(
            func.nullif(users.c.display_name, ""),
            func.nullif(full_name, ""),
            users.c.username,
        )
        query = select(users.c.id, name.label("name"), users.c.record_code).where(
            users.c.is_active.is_(True), student_role, ~assigned
        )
        if q.strip():
            query = query.where(name.icontains(q.strip(), autoescape=True))
        rows = current.repo.db.execute(
            query.order_by(func.lower(name), users.c.id).offset(offset).limit(limit)
        ).mappings()
        return [UnassignedStudentRead.model_validate(row) for row in rows]

    return current.transaction(actor, "school.manage", read)


@router.get("/recipient-directory", response_model=list[RecipientChoice])
def recipient_directory(
    actor: CurrentContextDep,
    session: SessionDep,
    filters: Annotated[DirectoryFilters, Query()],
) -> object:
    return resolve_directory(
        SchoolDomainService(session, RESOURCES[0]), actor, filters, summary=False
    )


@router.get("/recipient-directory/preview", response_model=RecipientPage)
def recipient_preview(
    actor: CurrentContextDep,
    session: SessionDep,
    filters: Annotated[DirectoryFilters, Query()],
) -> object:
    return resolve_directory(
        SchoolDomainService(session, RESOURCES[0]), actor, filters, summary=True
    )


@router.get("/my-teaching-choices", response_model=list[TeachingChoice])
def my_teaching_choices(
    on_date: date,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])
    permission = next(
        (
            code
            for code in (
                "grading.write",
                "assignments.write",
                "calendar.write",
                "activities.write",
            )
            if code in actor.permissions
        ),
        "grading.write",
    )

    def read(fresh: AccessContext) -> list[TeachingChoice]:
        authorize(fresh.context_type == "teacher", "Výběr je určen učiteli.")
        groups = {r["id"]: r for r in current.repo.rows("teaching_groups")}
        subjects = {r["id"]: r for r in current.repo.rows("subjects")}
        years = {r["id"]: r for r in current.repo.rows("school_years")}
        choices = {
            (row["group_id"], row["subject_id"], row["school_year_id"])
            for result in hook_results(
                "school.teaching_choices", current.repo, fresh, on_date
            )
            for row in result
            if row["group_id"] in groups
            and row["subject_id"] in subjects
            and row["school_year_id"] in years
            and groups[row["group_id"]]["school_year_id"] == row["school_year_id"]
        }
        ordered = sorted(
            choices,
            key=lambda key: (
                groups[key[0]]["name"],
                subjects[key[1]]["name"],
                str(key),
            ),
        )[offset : offset + limit]
        users = {u["id"]: u for u in current.repo.rows("people")}
        result = []
        for group_id, subject_id, year_id in ordered:
            students = []
            for identity in group_students(current.repo, group_id, on_date):
                user = users[identity]
                name = (
                    user["display_name"]
                    or " ".join(
                        part for part in (user["first_name"], user["last_name"]) if part
                    )
                    or user["username"]
                )
                students.append(
                    TeachingChoiceStudent(
                        id=identity, name=name, record_code=user["record_code"]
                    )
                )
            result.append(
                TeachingChoice(
                    group_id=group_id,
                    group_name=groups[group_id]["name"],
                    subject_id=subject_id,
                    subject_name=subjects[subject_id]["name"],
                    school_year_id=year_id,
                    school_year_name=years[year_id]["name"],
                    on_date=on_date,
                    students=sorted(
                        students, key=lambda item: (item.name, str(item.id))
                    ),
                )
            )
        return result

    return current.transaction(actor, permission, read)


@router.get(
    "/teaching-groups/{group_id}/candidates", response_model=list[GroupCandidate]
)
def candidates(
    group_id: UUID,
    on_date: date,
    actor: CurrentContextDep,
    session: SessionDep,
    q: str = Query(default="", max_length=100),
    class_id: UUID | None = None,
    class_ids: Annotated[list[UUID] | None, Query(max_length=100)] = None,
    grade_level: int | None = Query(default=None, ge=1, le=13),
    excluded_student_ids: Annotated[list[UUID] | None, Query(max_length=10000)] = None,
    study_field_id: UUID | None = None,
    specialization_id: UUID | None = None,
    gender: Literal["female", "male", "other"] | None = None,
    exclude_members: bool = False,
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
) -> object:
    service = SchoolDomainService(session, RESOURCES[0])
    service.access.require(actor, "school.manage")
    group = service.repo.one("teaching_groups", id=group_id)
    result = group_candidates(
        service.repo,
        group,
        GroupCandidateFilters(
            on_date=on_date,
            q=q,
            class_id=class_id,
            class_ids=class_ids or [],
            grade_level=grade_level,
            excluded_student_ids=excluded_student_ids or [],
            study_field_id=study_field_id,
            specialization_id=specialization_id,
            gender=gender,
            exclude_members=exclude_members,
        ),
    )
    return result[offset : offset + limit]


@router.post(
    "/teaching-groups/from-filter",
    response_model=FilteredGroupResult,
    status_code=201,
)
def create_group_from_filter(
    payload: CreateGroupFromFilter,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    resource = next(r for r in RESOURCES if r.name == "teaching_group_memberships")
    return SchoolDomainService(session, resource).create_from_filter(actor, payload)


@router.post(
    "/teaching-groups/{group_id}/memberships/from-filter",
    response_model=FilteredGroupResult,
)
def populate_group_from_filter(
    group_id: UUID,
    payload: PopulateGroupFromFilter,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    resource = next(r for r in RESOURCES if r.name == "teaching_group_memberships")
    return SchoolDomainService(session, resource).populate_from_filter(
        actor, group_id, payload
    )


@router.get(
    "/group-divisions/{division_id}/completeness", response_model=DivisionCompleteness
)
def completeness(
    division_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    date_from: date | None = None,
    date_to: date | None = None,
) -> object:
    service = SchoolDomainService(session, RESOURCES[0])
    service.access.require(actor, "school.manage")
    division = service.repo.one("group_divisions", id=division_id)
    cls = service.repo.one("classes", id=division["class_id"])
    year = service.repo.one("school_years", id=cls["school_year_id"])
    start, end = date_from or division["effective_from"], date_to or year["ends_on"]
    require(
        max(year["starts_on"], division["effective_from"])
        <= start
        < end
        <= year["ends_on"],
        "Rozsah je mimo platnost dělení.",
    )
    issues = division_completeness(service.repo, division_id, start, end)
    return dict(division_id=division_id, complete=not issues, issues=issues)


@router.post(
    "/group-divisions/{division_id}/generate",
    response_model=list[TeachingGroupMembershipsRead],
)
def generate(
    division_id: UUID,
    payload: GenerateDivision,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    resource = next(r for r in RESOURCES if r.name == "teaching_group_memberships")
    service = SchoolDomainService(session, resource)

    def action(fresh: AccessContext) -> object:
        repo = service.repo
        division = repo.one("group_divisions", id=division_id)
        require(division["method"] != "manual", "Ruční dělení se negeneruje.")
        groups = sorted(
            repo.rows("teaching_groups", division_id=division_id),
            key=lambda g: g["position"],
        )
        require(
            len(groups) >= 2, "Nejdřív vytvoř alespoň dvě výsledné explicitní skupiny."
        )
        cls = repo.one("classes", id=division["class_id"])
        year = repo.one("school_years", id=cls["school_year_id"])
        day = payload.effective_from
        require(
            max(year["starts_on"], division["effective_from"]) <= day < year["ends_on"],
            "Datum je mimo platnost dělení.",
        )
        group_ids = {g["id"] for g in groups}
        previous = [
            m
            for m in repo.rows("teaching_group_memberships")
            if m["group_id"] in group_ids
            and (m["valid_to"] is None or m["valid_to"] > day)
        ]
        conflict(
            bool(previous) and not payload.confirm_recompute,
            "Přepočet existujících členství vyžaduje potvrzení.",
        )
        enrollments = [
            e
            for e in repo.rows("class_enrollments", class_id=cls["id"])
            if active_on(e, day)
        ]
        users = {u["id"]: u for u in repo.rows("people")}
        enrollments.sort(
            key=lambda e: (
                (users[e["student_id"]]["last_name"] or "").casefold(),
                (users[e["student_id"]]["first_name"] or "").casefold(),
                users[e["student_id"]]["username"],
            )
        )
        require(bool(enrollments), "Ve třídě nejsou k datu žádní žáci.")
        by_field = division["method"] == "study_field"
        rule_table = (
            "group_study_field_rules" if by_field else "group_specialization_rules"
        )
        rule_key = "study_field_id" if by_field else "specialization_id"
        rules = {
            r[rule_key]: r["group_id"]
            for r in repo.rows(rule_table)
            if r["group_id"] in group_ids
        }
        placements: list[tuple[dict[str, Any], Any]] = []
        for index, enrollment in enumerate(enrollments):
            if division["method"] in {"study_field", "specialization"}:
                require(
                    enrollment[rule_key] in rules,
                    "Obor nebo zaměření žáka nemá pravidlo pro cílovou skupinu.",
                )
                group_id = rules[enrollment[rule_key]]
            else:
                group_id = groups[index * len(groups) // len(enrollments)]["id"]
            placements.append((enrollment, group_id))
        # Preserve old intervals; a confirmed recompute replaces only the future.
        for row in previous:
            entity = repo.entity(TeachingGroupMemberships, {"id": row["id"]})
            if row["valid_from"] < day:
                entity.valid_to = day
                operation = "updated"
            else:
                repo.remove(entity)
                operation = "deleted"
            service.audit(fresh, entity, operation, row)
        repo.flush()
        created = []
        for enrollment, group_id in placements:
            service.user_role(enrollment["student_id"], "student")
            entity = TeachingGroupMemberships(
                group_id=group_id,
                student_id=enrollment["student_id"],
                valid_from=day,
                valid_to=enrollment["valid_to"],
                origin="generated",
                created_by=fresh.user.id,
            )
            repo.add(entity)
            repo.flush()
            service.audit(fresh, entity, "created", None)
            created.append(entity)
        service.validate_school()
        service.validate_roster_changes(
            [*previous, *[entity.model_dump() for entity in created]]
        )
        return created

    return service.transaction(actor, "school.manage", action)


@router.get("/my-children", response_model=list[SchoolChildRead])
def my_children(actor: CurrentContextDep, session: SessionDep) -> object:
    current = SchoolDomainService(
        session, next(r for r in RESOURCES if r.name == "parent_students")
    )
    current.access.require(actor, "profile.self.read")
    authorize(actor.context_type == "parent", "Přehled je určen rodičům.")
    from ..audiences import own_students

    students = own_students(current.repo, actor)
    result = []
    for student in students:
        user = current.repo.one("people", id=student)
        result.append(
            {
                "student_id": student,
                "name": user["display_name"]
                or " ".join(p for p in (user["first_name"], user["last_name"]) if p)
                or user["username"],
            }
        )
    return sorted(result, key=lambda row: str(row["name"]).casefold())
