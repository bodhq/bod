from datetime import date, datetime, timedelta
from decimal import ROUND_HALF_UP, Context, Decimal
from math import isfinite
from typing import Any, ClassVar, Literal
from uuid import UUID

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.repository import DomainRepository
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainRead
from bod_core.domain.services import authorize, instant, require
from bod_core.domain.workflows import audit, check_revision, record_revision, service
from bod_core.modules import hook_results
from bod_core.operations.service import IdempotentCommand, RevisionCommand, execute
from bod_core.users.models import utcnow
from bod_school.audiences import own_students, teaches_group
from bod_school.parent_access import student_scope
from bod_school.repository import group_students
from fastapi import APIRouter, Depends, Query
from pydantic import Field, StrictFloat
from sqlalchemy import and_, false, or_, select, true

from .models import GradeAssignmentLink, GradeRevision, StudentGrade

router = APIRouter(
    prefix="/grading",
    tags=["grading"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class CreateGrade(IdempotentCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset(
        {"scale_values", "weight", "assessment_id"}
    )
    legacy_default_field_sets: ClassVar[tuple[frozenset[str], ...]] = (
        frozenset({"assessment_id"}),
    )
    assessment_id: UUID | None = None
    group_id: UUID
    student_id: UUID
    subject_id: UUID
    period_from: date
    period_to: date
    graded_on: date
    scale: list[str] = Field(min_length=1, max_length=20)
    scale_values: dict[str, StrictFloat] = Field(default_factory=dict)
    weight: Decimal = Field(default=Decimal("1"), gt=0, max_digits=12, decimal_places=4)
    value: str = Field(min_length=1, max_length=100)
    comment: str | None = Field(default=None, max_length=10000)


class GradeRead(DomainRead):
    id: UUID
    assessment_id: UUID | None = None
    assessment_title: str | None = None
    group_id: UUID
    student_id: UUID
    subject_id: UUID
    period_from: date
    period_to: date
    graded_on: date
    scale: list[str]
    scale_values: dict[str, float] = Field(default_factory=dict)
    weight: Decimal
    value: str
    comment: str | None
    status: Literal["draft", "published", "withdrawn"]
    created_by: UUID
    created_at: datetime
    updated_at: datetime
    published_at: datetime | None
    revision: str
    student_name: str | None = None
    teacher_name: str | None = None
    group_name: str | None = None
    subject_name: str | None = None


def view(row: dict[str, Any]) -> dict[str, Any]:
    normalized = row | {
        "weight": Decimal(str(row["weight"])).quantize(Decimal("0.0001"))
    }
    return row | {"revision": record_revision(normalized)}


def grade_command_response(result: dict[str, Any]) -> dict[str, Any]:
    return {"weight": "1"} | result


def view_with_assessment(repo: DomainRepository, row: dict[str, Any]) -> dict[str, Any]:
    assessment_id = row.get("assessment_id")
    title = (
        repo.one("grading_assessments", id=assessment_id)["title"]
        if assessment_id
        else None
    )
    return view(row) | {"assessment_title": title}


def editable(actor: AccessContext, row: dict[str, Any]) -> bool:
    return "grading.manage" in actor.permissions or (
        "grading.write" in actor.permissions and row["created_by"] == actor.user.id
    )


def validate_scale_values(scale: list[str], values: dict[str, float]) -> None:
    require(
        set(values) <= set(scale) and all(isfinite(value) for value in values.values()),
        "Číselné hodnoty musí odpovídat položkám škály.",
        reason="grade_scale_values_invalid",
    )


def create_activity_grade(
    repo: DomainRepository,
    actor: AccessContext,
    attempt: dict[str, Any],
    version: dict[str, Any],
    proposal: dict[str, Any],
    period_from: date,
    period_to: date,
    graded_on: date,
) -> UUID:
    authorize(
        "grading.write" in actor.permissions, "Chybí oprávnění zapisovat hodnocení."
    )
    authorize(
        "grading.manage" in actor.permissions
        or teaches_group(
            repo, actor, version["group_id"], graded_on, version["subject_id"]
        ),
        "Hodnocení se týká cizí výuky.",
    )
    require(
        period_from <= graded_on < period_to,
        "Datum hodnocení je mimo období.",
        reason="grade_date_outside_period",
    )
    group = repo.one("teaching_groups", id=version["group_id"])
    year = repo.one("school_years", id=group["school_year_id"])
    require(
        year["starts_on"] <= period_from < period_to <= year["ends_on"],
        "Období je mimo školní rok.",
        reason="grade_period_outside_school_year",
    )
    require(
        attempt["student_id"] in group_students(repo, version["group_id"], graded_on),
        "Žák není členem výuky k datu hodnocení.",
        reason="grade_student_not_in_group",
    )
    entity = StudentGrade(
        group_id=version["group_id"],
        student_id=attempt["student_id"],
        subject_id=version["subject_id"],
        period_from=period_from,
        period_to=period_to,
        graded_on=graded_on,
        scale=proposal["scale"],
        value=proposal["value"],
        weight=proposal["weight"],
        created_by=actor.user.id,
    )
    repo.add(entity)
    repo.flush()
    audit(
        service(repo.db, "student_grades", StudentGrade, "grading.write"),
        actor,
        "grading.grade_created",
        entity,
    )
    return entity.id


@router.post("/grades", response_model=GradeRead, status_code=201)
def create(
    payload: CreateGrade, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "student_grades", StudentGrade, "grading.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(
            teaches_group(
                current.repo,
                fresh,
                payload.group_id,
                payload.graded_on,
                payload.subject_id,
            )
            or "grading.manage" in fresh.permissions,
            "Hodnocení se týká cizí výuky.",
        )

        def apply() -> dict[str, Any]:
            authorize(
                teaches_group(
                    current.repo,
                    fresh,
                    payload.group_id,
                    payload.graded_on,
                    payload.subject_id,
                )
                or "grading.manage" in fresh.permissions,
                "Hodnocení se týká cizí výuky.",
            )
            require(
                payload.period_from <= payload.graded_on < payload.period_to,
                "Datum hodnocení je mimo období.",
                reason="grade_date_outside_period",
            )
            group = current.repo.one("teaching_groups", id=payload.group_id)
            year = current.repo.one("school_years", id=group["school_year_id"])
            require(
                year["starts_on"]
                <= payload.period_from
                < payload.period_to
                <= year["ends_on"],
                "Období je mimo školní rok.",
                reason="grade_period_outside_school_year",
            )
            require(
                payload.student_id
                in group_students(current.repo, payload.group_id, payload.graded_on),
                "Žák není členem výuky k datu hodnocení.",
                reason="grade_student_not_in_group",
            )
            require(
                len(set(payload.scale)) == len(payload.scale)
                and payload.value in payload.scale
                and all(0 < len(v.strip()) <= 100 for v in payload.scale),
                "Hodnota musí patřit do jednoznačné škály.",
                reason="grade_scale_invalid",
            )
            validate_scale_values(payload.scale, payload.scale_values)
            current.repo.one("subjects", id=payload.subject_id)
            assessment = None
            if payload.assessment_id is not None:
                assessment = current.repo.one(
                    "grading_assessments", id=payload.assessment_id
                )
                authorize(
                    "grading.manage" in fresh.permissions
                    or assessment["created_by"] == fresh.user.id,
                    "Hodnocené zadání patří jinému učiteli.",
                )
                existing_grades = current.repo.rows(
                    "student_grades",
                    assessment_id=payload.assessment_id,
                    student_id=payload.student_id,
                )
                require(
                    not any(row["status"] != "withdrawn" for row in existing_grades),
                    "Žák již má pro toto zadání aktivní hodnocení.",
                    reason="grade_assessment_duplicate",
                )
                outcomes = current.repo.rows(
                    "grading_assessment_outcomes",
                    assessment_id=payload.assessment_id,
                    student_id=payload.student_id,
                )
                require(
                    not outcomes or outcomes[0]["status"] == "void",
                    "Před zápisem známky zruš stav neúčasti nebo nehodnocení.",
                    reason="assessment_outcome_active",
                )
                require(
                    assessment["status"] == "published"
                    and str(payload.student_id) in assessment["recipient_ids"]
                    and all(
                        assessment[key] == getattr(payload, key)
                        for key in (
                            "group_id",
                            "subject_id",
                            "period_from",
                            "period_to",
                            "graded_on",
                            "scale",
                            "scale_values",
                            "weight",
                        )
                    ),
                    "Hodnocení musí odpovídat zveřejněnému zadání a jeho příjemci.",
                    reason="grade_assessment_mismatch",
                )
            entity = StudentGrade(
                **payload.model_dump(exclude={"command_id"}), created_by=fresh.user.id
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "grading.grade_created", entity)
            return view(entity.model_dump(mode="json")) | {
                "assessment_title": assessment["title"] if assessment else None
            }

        return grade_command_response(
            execute(current.repo, fresh, payload, "grading.create", None, apply)
        )

    return current.transaction(actor, "grading.write", action)


class LinkAssignmentAttempt(RevisionCommand):
    attempt_id: UUID


class UnlinkAssignmentAttempt(LinkAssignmentAttempt):
    reason: str = Field(min_length=1, max_length=10000)


class GradeAssignmentLinkRead(DomainRead):
    id: UUID
    grade_id: UUID
    attempt_id: UUID
    created_by: UUID
    created_at: datetime
    grade_revision: str


class GradeAssignmentUnlinkRead(DomainRead):
    grade_id: UUID
    attempt_id: UUID
    grade_revision: str


def authorize_assignment_attempt(
    repo: DomainRepository,
    actor: AccessContext,
    grade: dict[str, Any],
    attempt_id: UUID,
) -> None:
    authorize(editable(actor, grade), "Hodnocení patří jinému učiteli.")
    results = hook_results(
        "grading.validate_assignment_attempt", repo, actor, grade, attempt_id
    )
    require(
        bool(results) and all(result is True for result in results),
        "Vazba na odevzdání není dostupná.",
        reason="grade_assignment_module_unavailable",
    )


def assignment_attempt_grades(
    repo: DomainRepository, actor: AccessContext, attempt_id: UUID
) -> dict[str, Any]:
    if not {"grading.write", "grading.manage"} & actor.permissions:
        return {"available": False, "grade_ids": []}
    links = repo.table("grade_assignment_links")
    grades = repo.table("student_grades")
    query = (
        select(grades)
        .join(links, links.c.grade_id == grades.c.id)
        .where(links.c.attempt_id == attempt_id)
    )
    return {
        "available": True,
        "grade_ids": [
            row["id"]
            for row in repo.db.execute(query).mappings()
            if editable(actor, dict(row))
        ],
    }


def touch_linked_grade(grade: StudentGrade) -> None:
    grade.updated_at = max(
        utcnow(), instant(grade.updated_at) + timedelta(microseconds=1)
    )


@router.post(
    "/grades/{grade_id}/assignment-attempt",
    response_model=GradeAssignmentLinkRead,
    status_code=201,
)
def link_assignment_attempt(
    grade_id: UUID,
    payload: LinkAssignmentAttempt,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "student_grades", StudentGrade, "grading.write")
    permission = (
        "grading.write" if "grading.write" in actor.permissions else "grading.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        grade = current.repo.one("student_grades", id=grade_id)
        authorize_assignment_attempt(current.repo, fresh, grade, payload.attempt_id)

        def apply() -> dict[str, Any]:
            grade = current.repo.one("student_grades", id=grade_id)
            authorize_assignment_attempt(current.repo, fresh, grade, payload.attempt_id)
            check_revision(payload, grade)
            require(
                grade["status"] == "draft",
                "Odevzdání lze připojit pouze ke konceptu hodnocení.",
                reason="grade_assignment_link_not_draft",
            )
            require(
                not current.repo.rows("grade_assignment_links", grade_id=grade_id),
                "Hodnocení již má připojený pokus.",
                reason="grade_assignment_link_exists",
            )
            entity = GradeAssignmentLink(
                grade_id=grade_id,
                attempt_id=payload.attempt_id,
                created_by=fresh.user.id,
            )
            current.repo.add(entity)
            grade_entity = current.repo.entity(StudentGrade, {"id": grade_id})
            touch_linked_grade(grade_entity)
            current.repo.add(grade_entity)
            current.repo.flush()
            audit(current, fresh, "grading.assignment_linked", entity)
            return GradeAssignmentLinkRead.model_validate(
                entity.model_dump()
                | {
                    "grade_revision": record_revision(
                        current.repo.one("student_grades", id=grade_id)
                    )
                }
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "grading.link_assignment", grade_id, apply
        )

    return current.transaction(actor, permission, action)


@router.post(
    "/grades/{grade_id}/assignment-attempt/remove",
    response_model=GradeAssignmentUnlinkRead,
)
def unlink_assignment_attempt(
    grade_id: UUID,
    payload: UnlinkAssignmentAttempt,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "student_grades", StudentGrade, "grading.write")
    permission = (
        "grading.write" if "grading.write" in actor.permissions else "grading.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        grade = current.repo.one("student_grades", id=grade_id)
        authorize_assignment_attempt(current.repo, fresh, grade, payload.attempt_id)

        def apply() -> dict[str, Any]:
            grade = current.repo.one("student_grades", id=grade_id)
            authorize_assignment_attempt(current.repo, fresh, grade, payload.attempt_id)
            check_revision(payload, grade)
            require(
                grade["status"] == "draft",
                "Vazbu lze odebrat pouze z konceptu hodnocení.",
                reason="grade_assignment_link_not_draft",
            )
            links = current.repo.rows("grade_assignment_links", grade_id=grade_id)
            require(
                len(links) == 1 and links[0]["attempt_id"] == payload.attempt_id,
                "Vazba na zadaný pokus neexistuje.",
                reason="grade_assignment_link_missing",
            )
            entity = current.repo.entity(GradeAssignmentLink, {"id": links[0]["id"]})
            current.access.repo.audit(
                fresh,
                "grading.assignment_unlinked",
                "grade_assignment_links",
                str(entity.id),
                before=entity.model_dump(mode="json"),
                after={"reason": payload.reason},
                operation="deleted",
            )
            current.repo.remove(entity)
            grade_entity = current.repo.entity(StudentGrade, {"id": grade_id})
            touch_linked_grade(grade_entity)
            current.repo.add(grade_entity)
            current.repo.flush()
            return GradeAssignmentUnlinkRead(
                grade_id=grade_id,
                attempt_id=payload.attempt_id,
                grade_revision=record_revision(
                    current.repo.one("student_grades", id=grade_id)
                ),
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "grading.unlink_assignment", grade_id, apply
        )

    return current.transaction(actor, permission, action)


@router.get(
    "/grades/{grade_id}/assignment-attempt",
    response_model=GradeAssignmentLinkRead | None,
)
def get_assignment_attempt_link(
    grade_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "student_grades", StudentGrade, "grading.write")
    permission = (
        "grading.write" if "grading.write" in actor.permissions else "grading.manage"
    )

    def read(fresh: AccessContext) -> dict[str, Any] | None:
        grade = current.repo.one("student_grades", id=grade_id)
        authorize(editable(fresh, grade), "Hodnocení patří jinému učiteli.")
        rows = current.repo.rows("grade_assignment_links", grade_id=grade_id)
        if not rows:
            return None
        authorize_assignment_attempt(current.repo, fresh, grade, rows[0]["attempt_id"])
        return rows[0] | {"grade_revision": record_revision(grade)}

    return current.transaction(actor, permission, read)


@router.get("/grades", response_model=list[GradeRead])
def grades(
    actor: CurrentContextDep,
    session: SessionDep,
    student_id: UUID | None = None,
    subject_id: UUID | None = None,
    group_id: UUID | None = None,
    period_from: date | None = None,
    period_to: date | None = None,
    status: Literal["draft", "published", "withdrawn"] | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    """Učitel získá známky své výuky po zadání žáka, předmětu a celého období."""
    current = service(session, "student_grades", StudentGrade, "grading.read")
    permission = next(
        (
            p
            for p in ("grading.read", "grading.write", "grading.manage")
            if p in actor.permissions
        ),
        "grading.read",
    )

    def read(fresh: AccessContext) -> object:
        require(
            (period_from is None and period_to is None)
            or (
                period_from is not None
                and period_to is not None
                and period_from < period_to
            ),
            "Neplatné období.",
            reason="grade_period_invalid",
        )
        grades = current.repo.table("student_grades")
        groups = current.repo.table("teaching_groups")
        year = (
            select(groups.c.school_year_id)
            .where(groups.c.id == grades.c.group_id)
            .correlate_except(groups)
            .scalar_subquery()
        )
        staff = (
            true()
            if "grading.manage" in fresh.permissions
            else (
                grades.c.created_by == fresh.user.id
                if "grading.write" in fresh.permissions
                else false()
            )
        )
        teaching_scope = (
            fresh.context_type == "teacher"
            and "grading.write" in fresh.permissions
            and student_id is not None
            and subject_id is not None
            and period_from is not None
            and period_to is not None
        )
        query = select(grades).where(
            or_(
                staff,
                grades.c.status == "published" if teaching_scope else false(),
                and_(
                    grades.c.published_at.is_not(None),
                    student_scope(
                        current.repo,
                        fresh,
                        grades.c.student_id,
                        grades.c.graded_on,
                        year,
                    ),
                ),
            )
        )
        if student_id is not None:
            query = query.where(grades.c.student_id == student_id)
        if subject_id is not None:
            query = query.where(grades.c.subject_id == subject_id)
        if group_id is not None:
            query = query.where(grades.c.group_id == group_id)
        if period_from is not None and period_to is not None:
            query = query.where(
                grades.c.period_from == period_from, grades.c.period_to == period_to
            )
        if status is not None:
            query = query.where(grades.c.status == status)
        query = query.order_by(grades.c.graded_on.desc(), grades.c.id.desc())
        if teaching_scope:
            rows = []
            visible_count = 0
            teaching_access: dict[tuple[UUID, UUID, date], bool] = {}
            for record in current.repo.db.execute(query).mappings():
                row = dict(record)
                allowed = (
                    "grading.manage" in fresh.permissions
                    or row["created_by"] == fresh.user.id
                )
                if not allowed and row["status"] == "published" and row["published_at"]:
                    key = (row["group_id"], row["subject_id"], row["graded_on"])
                    if key not in teaching_access:
                        teaching_access[key] = teaches_group(
                            current.repo, fresh, key[0], key[2], key[1]
                        )
                    allowed = teaching_access[key]
                if not allowed:
                    continue
                if visible_count >= offset:
                    rows.append(row)
                    if len(rows) >= limit:
                        break
                visible_count += 1
        else:
            rows = [
                dict(r)
                for r in current.repo.db.execute(
                    query.offset(offset).limit(limit)
                ).mappings()
            ]
        if not rows:
            return []
        users = current.repo.table("users")
        people = current.repo.db.execute(
            select(
                users.c.id,
                users.c.display_name,
                users.c.first_name,
                users.c.last_name,
                users.c.username,
            ).where(
                users.c.id.in_(
                    {r["student_id"] for r in rows} | {r["created_by"] for r in rows}
                )
            )
        ).mappings()
        names = {
            person["id"]: person["display_name"]
            or " ".join(
                part for part in (person["first_name"], person["last_name"]) if part
            )
            or person["username"]
            for person in people
        }
        subjects = current.repo.table("subjects")
        subject_names = {
            row.id: row.name
            for row in current.repo.db.execute(
                select(subjects.c.id, subjects.c.name).where(
                    subjects.c.id.in_({r["subject_id"] for r in rows})
                )
            )
        }
        group_names = {
            row.id: row.name
            for row in current.repo.db.execute(
                select(groups.c.id, groups.c.name).where(
                    groups.c.id.in_({r["group_id"] for r in rows})
                )
            )
        }
        assessments = current.repo.table("grading_assessments")
        assessment_names = {
            item.id: item.title
            for item in current.repo.db.execute(
                select(assessments.c.id, assessments.c.title).where(
                    assessments.c.id.in_(
                        {r["assessment_id"] for r in rows if r["assessment_id"]}
                    )
                )
            )
        }
        return [
            view(row)
            | {
                "assessment_title": assessment_names.get(row["assessment_id"]),
                "student_name": names.get(row["student_id"]),
                "teacher_name": names.get(row["created_by"]),
                "group_name": group_names.get(row["group_id"]),
                "subject_name": subject_names.get(row["subject_id"]),
            }
            for row in rows
        ]

    return current.transaction(actor, permission, read)


class GradeContribution(DomainRead):
    grade_id: UUID
    value: str
    numeric_value: float
    weight: Decimal


class GradeAverage(DomainRead):
    student_id: UUID
    subject_id: UUID
    period_from: date
    period_to: date
    average: Decimal | None
    scope: Literal["all_accessible_for_student", "authorized_teaching"] = Field(
        description=(
            "Učitel bez celkové správy vidí vlastní známky a známky oprávněné výuky; "
            "podklad může být neúplný, pokud některou výuku nevidí."
        )
    )
    included_grade_ids: list[UUID]
    contributions: list[GradeContribution]


@router.get("/grades/average", response_model=GradeAverage)
def grade_average(
    actor: CurrentContextDep,
    session: SessionDep,
    student_id: UUID,
    subject_id: UUID,
    period_from: date,
    period_to: date,
) -> object:
    current = service(session, "student_grades", StudentGrade, "grading.read")
    permission = next(
        (
            p
            for p in ("grading.read", "grading.write", "grading.manage")
            if p in actor.permissions
        ),
        "grading.read",
    )

    def read(fresh: AccessContext) -> GradeAverage:
        require(
            period_from < period_to, "Neplatné období.", reason="grade_period_invalid"
        )
        authorize(
            bool({"grading.manage", "grading.write"} & set(fresh.permissions))
            or (
                "grading.read" in fresh.permissions
                and student_id in own_students(current.repo, fresh)
            ),
            "K souhrnu tohoto žáka nemáš přístup.",
        )
        grades = current.repo.table("student_grades")
        groups = current.repo.table("teaching_groups")
        year = (
            select(groups.c.school_year_id)
            .where(groups.c.id == grades.c.group_id)
            .correlate_except(groups)
            .scalar_subquery()
        )
        staff = (
            true()
            if "grading.manage" in fresh.permissions
            else grades.c.created_by == fresh.user.id
            if "grading.write" in fresh.permissions
            else false()
        )
        can_read_student = student_scope(
            current.repo, fresh, grades.c.student_id, grades.c.graded_on, year
        )
        may_teach = (
            "grading.write" in fresh.permissions and fresh.context_type == "teacher"
        )
        query = select(grades, can_read_student.label("_student_scope")).where(
            grades.c.student_id == student_id,
            grades.c.subject_id == subject_id,
            grades.c.period_from == period_from,
            grades.c.period_to == period_to,
            grades.c.status == "published",
            grades.c.published_at.is_not(None),
            or_(staff, can_read_student, true() if may_teach else false()),
        )
        total, weights = Decimal(0), Decimal(0)
        calculation = Context(prec=700, rounding=ROUND_HALF_UP)
        included = []
        contributions = []
        teaching_access: dict[tuple[UUID, UUID, date], bool] = {}
        eligible_rows = []
        for row in current.repo.db.execute(query.order_by(grades.c.id)).mappings():
            allowed = (
                "grading.manage" in fresh.permissions
                or (
                    "grading.write" in fresh.permissions
                    and row["created_by"] == fresh.user.id
                )
                or row["_student_scope"]
            )
            if not allowed and may_teach:
                key = (row["group_id"], row["subject_id"], row["graded_on"])
                if key not in teaching_access:
                    teaching_access[key] = teaches_group(
                        current.repo, fresh, key[0], key[2], key[1]
                    )
                allowed = teaching_access[key]
            if not allowed:
                continue
            eligible_rows.append(row)
        visible_ids = {row["id"] for row in eligible_rows}
        retakes = current.repo.table("grade_retake_plans")
        replaced = {
            row.original_grade_id
            for row in current.repo.db.execute(
                select(retakes.c.original_grade_id, retakes.c.retake_grade_id).where(
                    retakes.c.status == "applied",
                    retakes.c.mode == "replace",
                    retakes.c.original_grade_id.in_(visible_ids),
                    retakes.c.retake_grade_id.in_(visible_ids),
                )
            )
        }
        for row in eligible_rows:
            if row["id"] in replaced:
                continue
            numeric_value = row["scale_values"].get(row["value"])
            if numeric_value is None:
                continue
            weight = Decimal(row["weight"])
            total = calculation.add(
                total, calculation.multiply(Decimal(str(numeric_value)), weight)
            )
            weights = calculation.add(weights, weight)
            included.append(row["id"])
            contributions.append(
                GradeContribution(
                    grade_id=row["id"],
                    value=row["value"],
                    numeric_value=numeric_value,
                    weight=weight,
                )
            )
        return GradeAverage(
            student_id=student_id,
            subject_id=subject_id,
            period_from=period_from,
            period_to=period_to,
            average=calculation.quantize(
                calculation.divide(total, weights), Decimal("0.01")
            )
            if weights
            else None,
            scope=(
                "authorized_teaching"
                if fresh.context_type == "teacher"
                and "grading.manage" not in fresh.permissions
                else "all_accessible_for_student"
            ),
            included_grade_ids=included,
            contributions=contributions,
        )

    return current.transaction(actor, permission, read)


class GradeCorrection(RevisionCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset(
        {"scale_values", "weight"}
    )
    graded_on: date | None = None
    scale: list[str] | None = Field(default=None, min_length=1, max_length=20)
    scale_values: dict[str, StrictFloat] | None = None
    weight: Decimal | None = Field(default=None, gt=0, max_digits=12, decimal_places=4)
    value: str = Field(min_length=1, max_length=100)
    comment: str | None = Field(default=None, max_length=10000)
    reason: str = Field(min_length=1, max_length=10000)


@router.patch("/grades/{grade_id}", response_model=GradeRead)
def correct(
    grade_id: UUID,
    payload: GradeCorrection,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "student_grades", StudentGrade, "grading.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(
            editable(fresh, current.repo.one("student_grades", id=grade_id)),
            "Hodnocení patří jinému učiteli.",
        )

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(StudentGrade, {"id": grade_id})
            old = entity.model_dump(mode="json")
            authorize(
                editable(fresh, entity.model_dump()), "Hodnocení patří jinému učiteli."
            )
            check_revision(payload, old)
            require(
                entity.status != "withdrawn",
                "Zrušené hodnocení nelze opravit.",
                reason="grade_withdrawn",
            )
            scale = payload.scale if payload.scale is not None else entity.scale
            scale_values = (
                payload.scale_values
                if payload.scale_values is not None
                else entity.scale_values
            )
            require(
                len(set(scale)) == len(scale)
                and all(0 < len(value.strip()) <= 100 for value in scale)
                and payload.value in scale,
                "Hodnota musí patřit do jednoznačné neprázdné škály.",
                reason="grade_scale_invalid",
            )
            validate_scale_values(scale, scale_values)
            graded_on = payload.graded_on or entity.graded_on
            require(
                entity.period_from <= graded_on < entity.period_to,
                "Datum je mimo hodnocené období.",
                reason="grade_date_outside_period",
            )
            if graded_on != entity.graded_on:
                authorize(
                    "grading.manage" in fresh.permissions
                    or teaches_group(
                        current.repo,
                        fresh,
                        entity.group_id,
                        graded_on,
                        entity.subject_id,
                    ),
                    "K novému datu nemáš oprávnění hodnotit tuto výuku.",
                )
            require(
                entity.student_id
                in group_students(current.repo, entity.group_id, graded_on),
                "Žák není k datu členem výuky.",
                reason="grade_student_not_in_group",
            )
            if entity.assessment_id is not None:
                assessment = current.repo.one(
                    "grading_assessments", id=entity.assessment_id
                )
                require(
                    graded_on == assessment["graded_on"]
                    and scale == assessment["scale"]
                    and scale_values == assessment["scale_values"]
                    and (
                        payload.weight if payload.weight is not None else entity.weight
                    )
                    == assessment["weight"],
                    "Datum, škála a váha musí odpovídat společnému zadání.",
                    reason="grade_assessment_mismatch",
                )
            entity.graded_on = graded_on
            entity.scale = scale
            entity.scale_values = scale_values
            if payload.weight is not None:
                entity.weight = payload.weight
            current.repo.add(
                GradeRevision(
                    grade_id=grade_id,
                    changed_by=fresh.user.id,
                    reason=payload.reason,
                    data=old,
                )
            )
            entity.value = payload.value
            entity.comment = payload.comment
            entity.updated_at = utcnow()
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "grading.grade_corrected", entity, old)
            return view_with_assessment(current.repo, entity.model_dump(mode="json"))

        return grade_command_response(
            execute(current.repo, fresh, payload, "grading.correct", grade_id, apply)
        )

    return current.transaction(actor, "grading.write", action)


@router.post("/grades/{grade_id}/publish", response_model=GradeRead)
def publish(
    grade_id: UUID,
    payload: RevisionCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "student_grades", StudentGrade, "grading.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            entity = current.repo.entity(StudentGrade, {"id": grade_id})
            old = entity.model_dump(mode="json")
            authorize(
                editable(fresh, entity.model_dump()), "Hodnocení patří jinému učiteli."
            )
            check_revision(payload, old)
            if entity.status == "draft":
                pending = current.repo.rows(
                    "grade_retake_plans", retake_grade_id=grade_id
                )
                require(
                    not any(row["status"] == "draft" for row in pending),
                    "Opravný pokus zveřejni potvrzením jeho režimu.",
                    reason="grade_retake_decision_required",
                )
                entity.status = "published"
                entity.published_at = utcnow()
                entity.updated_at = utcnow()
                current.repo.add(entity)
                current.repo.flush()
                audit(current, fresh, "grading.grade_published", entity, old)
            return view_with_assessment(current.repo, entity.model_dump(mode="json"))

        return grade_command_response(
            execute(current.repo, fresh, payload, "grading.publish", grade_id, apply)
        )

    return current.transaction(actor, "grading.write", action)


class GradeHistoryRead(DomainRead):
    id: UUID
    grade_id: UUID
    changed_by: UUID
    changed_by_name: str | None = None
    reason: str
    data: dict[str, Any]
    created_at: datetime


@router.get("/grades/{grade_id}/history", response_model=list[GradeHistoryRead])
def history(
    grade_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, "student_grades", StudentGrade, "grading.write")
    permission = next(
        (
            code
            for code in ("grading.read", "grading.write", "grading.manage")
            if code in actor.permissions
        ),
        "grading.read",
    )

    def read(fresh: AccessContext) -> object:
        grade = current.repo.one("student_grades", id=grade_id)
        full_history = editable(fresh, grade)
        group = current.repo.one("teaching_groups", id=grade["group_id"])
        recipient_access: dict[date, bool] = {}
        teaching_access: dict[date, bool] = {}

        def recipient_allowed(day: date) -> bool:
            if day not in recipient_access:
                recipient_access[day] = "grading.read" in fresh.permissions and grade[
                    "student_id"
                ] in own_students(
                    current.repo, fresh, day=day, school_year_id=group["school_year_id"]
                )
            return recipient_access[day]

        def teacher_allowed(day: date) -> bool:
            if day not in teaching_access:
                teaching_access[day] = (
                    "grading.write" in fresh.permissions
                    and teaches_group(
                        current.repo, fresh, grade["group_id"], day, grade["subject_id"]
                    )
                )
            return teaching_access[day]

        published = grade["published_at"] is not None
        authorize(
            full_history
            or published
            and (
                recipient_allowed(grade["graded_on"])
                or grade["status"] == "published"
                and teacher_allowed(grade["graded_on"])
            ),
            "K historii hodnocení nemáš přístup.",
        )
        visible = []
        fields = {
            "id",
            "group_id",
            "student_id",
            "subject_id",
            "period_from",
            "period_to",
            "graded_on",
            "scale",
            "scale_values",
            "weight",
            "value",
            "comment",
            "status",
            "created_by",
            "created_at",
            "updated_at",
            "published_at",
        }
        for row in current.repo.rows("grade_revisions", grade_id=grade_id):
            data = {"weight": "1", "scale_values": {}} | row["data"]
            if not full_history:
                if data.get("status") != "published" or not data.get("published_at"):
                    continue
                try:
                    day = date.fromisoformat(data["graded_on"])
                except (KeyError, TypeError, ValueError):
                    continue
                if not (
                    recipient_allowed(day)
                    or grade["status"] == "published"
                    and teacher_allowed(day)
                ):
                    continue
                data = {key: value for key, value in data.items() if key in fields}
            visible.append(row | {"data": data})
        visible.sort(key=lambda row: (row["created_at"], str(row["id"])))
        page = visible[offset : offset + limit]
        users = current.repo.table("users")
        names = {}
        for person in current.repo.db.execute(
            select(
                users.c.id,
                users.c.display_name,
                users.c.first_name,
                users.c.last_name,
                users.c.username,
            ).where(users.c.id.in_({row["changed_by"] for row in page}))
        ).mappings():
            names[person["id"]] = (
                person["display_name"]
                or " ".join(
                    part for part in (person["first_name"], person["last_name"]) if part
                )
                or person["username"]
            )
        return [row | {"changed_by_name": names.get(row["changed_by"])} for row in page]

    return current.transaction(actor, permission, read)


def media_authorize(
    repo: DomainRepository,
    actor: AccessContext,
    source_type: str,
    source_id: UUID,
    write: bool,
) -> bool | None:
    if source_type != "student_grades":
        return None
    rows = repo.rows("student_grades", id=source_id)
    if not rows:
        return False
    grade = rows[0]
    return (
        editable(actor, grade)
        or not write
        and "grading.write" in actor.permissions
        and grade["status"] == "published"
        and grade["published_at"] is not None
        and teaches_group(
            repo, actor, grade["group_id"], grade["graded_on"], grade["subject_id"]
        )
        or not write
        and "grading.read" in actor.permissions
        and grade["status"] == "published"
        and grade["published_at"] is not None
        and grade["student_id"]
        in own_students(
            repo,
            actor,
            day=grade["graded_on"],
            school_year_id=repo.one("teaching_groups", id=grade["group_id"])[
                "school_year_id"
            ],
        )
    )


class WithdrawGrade(RevisionCommand):
    reason: str = Field(min_length=1, max_length=10000)


@router.post("/grades/{grade_id}/withdraw", response_model=GradeRead)
def withdraw_grade(
    grade_id: UUID,
    payload: WithdrawGrade,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "student_grades", StudentGrade, "grading.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            entity = current.repo.entity(StudentGrade, {"id": grade_id})
            before = entity.model_dump()
            authorize(editable(fresh, before), "Hodnocení patří jinému učiteli.")
            check_revision(payload, before)
            require(entity.status != "withdrawn", "Hodnocení je již zrušené.")
            current.repo.add(
                GradeRevision(
                    grade_id=grade_id,
                    changed_by=fresh.user.id,
                    reason=payload.reason,
                    data=entity.model_dump(mode="json"),
                )
            )
            entity.status = "withdrawn"
            entity.updated_at = utcnow()
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "grading.grade_withdrawn", entity, before)
            return GradeRead.model_validate(
                view_with_assessment(current.repo, entity.model_dump())
            ).model_dump(mode="json")

        return grade_command_response(
            execute(current.repo, fresh, payload, "grading.withdraw", grade_id, apply)
        )

    return current.transaction(actor, "grading.write", action)
