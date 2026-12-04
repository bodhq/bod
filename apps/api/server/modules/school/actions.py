import unicodedata
from datetime import date
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import StrictBool
from sqlalchemy import select

from server.core.access.services import AccessContext
from server.core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from server.core.domain.router import ERROR_RESPONSES
from server.core.domain.schemas import DomainInput, DomainRead
from server.core.domain.services import conflict, require

from .domain_service import SchoolDomainService
from .models import TeachingGroupMemberships
from .repository import active_on, division_completeness, group_students
from .resources import RESOURCES
from .schemas import TeachingGroupMembershipsRead

router = APIRouter(
    prefix="/school",
    tags=["school workflows"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class GenerateDivision(DomainInput):
    effective_from: date
    confirm_recompute: StrictBool = False


class GroupCandidate(DomainRead):
    student_id: UUID
    username: str
    first_name: str | None
    last_name: str | None
    display_name: str | None
    class_id: UUID
    class_name: str
    study_field_id: UUID | None
    specialization_id: UUID | None
    is_member: bool


def normalized(value: str) -> str:
    return "".join(
        c
        for c in unicodedata.normalize("NFKD", value.casefold())
        if not unicodedata.combining(c)
    )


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
    study_field_id: UUID | None = None,
    specialization_id: UUID | None = None,
    exclude_members: bool = False,
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
) -> object:
    service = SchoolDomainService(session, RESOURCES[0])
    service.access.require(actor, "school.manage")
    repo = service.repo
    group = repo.one("teaching_groups", id=group_id)
    year = repo.one("school_years", id=group["school_year_id"])
    require(year["starts_on"] <= on_date < year["ends_on"], "Datum je mimo školní rok.")
    source = group["source_class_id"]
    if group["division_id"]:
        division = repo.one("group_divisions", id=group["division_id"])
        require(on_date >= division["effective_from"], "Dělení ještě neplatí.")
        source = division["class_id"]
    enrollments, classes, users = (
        repo.table(t) for t in ("class_enrollments", "classes", "users")
    )
    query = (
        select(
            enrollments,
            classes.c.name.label("class_name"),
            users.c.username,
            users.c.first_name,
            users.c.last_name,
            users.c.display_name,
        )
        .join(classes, enrollments.c.class_id == classes.c.id)
        .join(users, enrollments.c.student_id == users.c.id)
        .where(
            classes.c.school_year_id == group["school_year_id"],
            enrollments.c.valid_from <= on_date,
            (enrollments.c.valid_to.is_(None)) | (enrollments.c.valid_to > on_date),
            users.c.is_active.is_(True),
        )
    )
    for column, value in (
        (enrollments.c.class_id, source),
        (enrollments.c.class_id, class_id),
        (enrollments.c.study_field_id, study_field_id),
        (enrollments.c.specialization_id, specialization_id),
    ):
        if value is not None:
            query = query.where(column == value)
    members = group_students(repo, group_id, on_date)
    tokens = normalized(q).split()
    result = []
    for row in repo.db.execute(query).mappings():
        if exclude_members and row["student_id"] in members:
            continue
        name = normalized(
            " ".join(
                row[k] or ""
                for k in ("first_name", "last_name", "display_name", "username")
            )
        )
        if all(token in name for token in tokens):
            result.append(
                {k: row[k] for k in GroupCandidate.model_fields if k != "is_member"}
                | {
                    "is_member": row["student_id"] in members,
                }
            )
    result.sort(
        key=lambda r: (
            normalized(r["last_name"] or ""),
            normalized(r["first_name"] or ""),
            r["username"],
            str(r["student_id"]),
        )
    )
    return result[offset : offset + limit]


class DivisionInterval(DomainRead):
    valid_from: date
    valid_to: date
    missing_student_ids: list[UUID]
    extra_student_ids: list[UUID]
    duplicate_student_ids: list[UUID]
    group_count: int


class DivisionCompleteness(DomainRead):
    division_id: UUID
    complete: bool
    issues: list[DivisionInterval]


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
        users = {u["id"]: u for u in repo.rows("users")}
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
