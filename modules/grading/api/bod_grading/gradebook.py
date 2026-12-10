from datetime import date
from typing import Literal
from uuid import UUID

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainRead
from bod_core.domain.services import authorize, require
from bod_core.domain.workflows import service
from bod_school.audiences import teaches_group
from bod_school.repository import group_students
from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import or_, select

from .assessment_outcomes import OutcomeRead
from .assessment_outcomes import view as outcome_view
from .assessments import AssessmentRead
from .assessments import view as assessment_view
from .models import StudentGrade
from .router import GradeRead
from .router import view as grade_view

router = APIRouter(
    prefix="/grading",
    tags=["grading gradebook"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class GradebookStudent(DomainRead):
    student_id: UUID
    name: str
    name_source: Literal["registry", "account"]
    grades: list[GradeRead]
    outcomes: list[OutcomeRead]


class GradebookRead(DomainRead):
    group_id: UUID
    group_name: str
    school_year_id: UUID
    subject_id: UUID
    subject_name: str
    period_from: date
    period_to: date
    roster_on: date
    roster_scope: Literal["on_date", "period"] = Field(
        description="Členství k datu nebo zaznamenané členství kdykoliv v období."
    )
    grade_scope: Literal["all", "own_and_authorized_published"]
    assessment_scope: Literal["all", "own"]
    assessment_grade_links_available: Literal[True] = True
    outcome_scope: Literal["assessment_page"] = Field(
        default="assessment_page",
        description=(
            "Výsledky bez známky jsou omezeny na zobrazenou stránku zadání a žáků."
        ),
    )
    student_total: int
    student_offset: int
    student_limit: int
    students: list[GradebookStudent]
    grade_offset: int
    grade_limit: int
    grades_truncated: bool = Field(
        description="Za touto stránkou známek pro zvolenou stránku žáků existují další."
    )
    assessment_offset: int
    assessment_limit: int
    assessments_have_more: bool
    assessments: list[AssessmentRead]


@router.get("/gradebook", response_model=GradebookRead)
def gradebook(
    group_id: UUID,
    subject_id: UUID,
    period_from: date,
    period_to: date,
    roster_on: date,
    actor: CurrentContextDep,
    session: SessionDep,
    roster_scope: Literal["on_date", "period"] = "on_date",
    student_offset: int = Query(0, ge=0),
    student_limit: int = Query(50, ge=1, le=100),
    grade_offset: int = Query(0, ge=0),
    grade_limit: int = Query(500, ge=1, le=500),
    grade_status: Literal["draft", "published", "withdrawn"] | None = None,
    assessment_status: Literal["draft", "published"] | None = None,
    assessment_offset: int = Query(0, ge=0),
    assessment_limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, "student_grades", StudentGrade, "grading.write")
    permission = (
        "grading.write" if "grading.write" in actor.permissions else "grading.manage"
    )

    def read(fresh: AccessContext) -> GradebookRead:
        group = current.repo.one("teaching_groups", id=group_id)
        year = current.repo.one("school_years", id=group["school_year_id"])
        subject = current.repo.one("subjects", id=subject_id)
        require(
            year["starts_on"]
            <= period_from
            <= roster_on
            < period_to
            <= year["ends_on"],
            "Období i den seznamu žáků musí patřit do školního roku skupiny.",
            reason="gradebook_period_invalid",
        )
        manager = "grading.manage" in fresh.permissions
        authorize(
            manager
            or teaches_group(current.repo, fresh, group_id, roster_on, subject_id),
            "Klasifikační kniha je dostupná jen pro vlastní výuku.",
        )
        if roster_scope == "on_date":
            members = group_students(current.repo, group_id, roster_on)
        else:
            if group["membership_mode"] == "class_enrollment":
                memberships = current.repo.table("class_enrollments")
                source_condition = memberships.c.class_id == group["source_class_id"]
            else:
                memberships = current.repo.table("teaching_group_memberships")
                source_condition = memberships.c.group_id == group_id
            members = set(
                current.repo.db.execute(
                    select(memberships.c.student_id).where(
                        source_condition,
                        memberships.c.valid_from < period_to,
                        or_(
                            memberships.c.valid_to.is_(None),
                            memberships.c.valid_to > period_from,
                        ),
                    )
                ).scalars()
            )
        users = current.repo.table("users")
        registry_students = current.repo.table("registry_students")
        membership_table = current.repo.table(
            "class_enrollments"
            if group["membership_mode"] == "class_enrollment"
            else "teaching_group_memberships"
        )
        membership_filter = (
            membership_table.c.class_id == group["source_class_id"]
            if group["membership_mode"] == "class_enrollment"
            else membership_table.c.group_id == group_id
        )
        registry_by_student = {
            row["student_id"]: row["registry_student_id"]
            for row in current.repo.db.execute(
                select(
                    membership_table.c.student_id,
                    membership_table.c.registry_student_id,
                )
                .where(
                    membership_filter,
                    membership_table.c.student_id.in_(members),
                    membership_table.c.registry_student_id.is_not(None),
                    membership_table.c.valid_from < period_to,
                    or_(
                        membership_table.c.valid_to.is_(None),
                        membership_table.c.valid_to > period_from,
                    ),
                )
                .order_by(membership_table.c.valid_from, membership_table.c.id)
            ).mappings()
        }
        registry_names = {
            row["id"]: " ".join((row["first_name"], row["last_name"])).strip()
            for row in current.repo.db.execute(
                select(
                    registry_students.c.id,
                    registry_students.c.first_name,
                    registry_students.c.last_name,
                ).where(registry_students.c.id.in_(registry_by_student.values()))
            ).mappings()
        }
        people = [
            dict(row)
            for row in current.repo.db.execute(
                select(
                    users.c.id,
                    users.c.display_name,
                    users.c.first_name,
                    users.c.last_name,
                    users.c.username,
                ).where(users.c.id.in_(members))
            ).mappings()
        ]
        for person in people:
            registry_name = registry_names.get(registry_by_student.get(person["id"]))
            person["name"] = (
                registry_name
                or person["display_name"]
                or " ".join(
                    part for part in (person["first_name"], person["last_name"]) if part
                )
                or person["username"]
            )
            person["name_source"] = "registry" if registry_name else "account"
        people.sort(key=lambda item: (item["name"].casefold(), str(item["id"])))
        page = people[student_offset : student_offset + student_limit]
        grade_table = current.repo.table("student_grades")
        query = select(grade_table).where(
            grade_table.c.group_id == group_id,
            grade_table.c.subject_id == subject_id,
            grade_table.c.period_from == period_from,
            grade_table.c.period_to == period_to,
            grade_table.c.student_id.in_([person["id"] for person in page]),
        )
        if grade_status is not None:
            query = query.where(grade_table.c.status == grade_status)
        if not manager:
            query = query.where(
                or_(
                    grade_table.c.created_by == fresh.user.id,
                    grade_table.c.status == "published",
                )
            )
        query = query.order_by(grade_table.c.graded_on.desc(), grade_table.c.id.desc())
        by_student: dict[UUID, list[GradeRead]] = {person["id"]: [] for person in page}
        allowed_count = 0
        teaching_access: dict[date, bool] = {}
        for record in current.repo.db.execute(query).mappings():
            row = dict(record)
            if not manager and row["created_by"] != fresh.user.id:
                day = row["graded_on"]
                if day not in teaching_access:
                    teaching_access[day] = teaches_group(
                        current.repo, fresh, group_id, day, subject_id
                    )
                if not teaching_access[day] or row["published_at"] is None:
                    continue
            allowed_count += 1
            if allowed_count <= grade_offset:
                continue
            if allowed_count > grade_offset + grade_limit:
                break
            by_student[row["student_id"]].append(
                GradeRead.model_validate(grade_view(row))
            )
        assessments = current.repo.table("grading_assessments")
        assessment_ids = {
            grade.assessment_id
            for grades in by_student.values()
            for grade in grades
            if grade.assessment_id is not None
        }
        assessment_names = {
            item.id: item.title
            for item in current.repo.db.execute(
                select(assessments.c.id, assessments.c.title).where(
                    assessments.c.id.in_(assessment_ids)
                )
            )
        }
        for grades in by_student.values():
            for grade in grades:
                grade.assessment_title = assessment_names.get(grade.assessment_id)
        assessment_query = select(assessments).where(
            assessments.c.group_id == group_id,
            assessments.c.subject_id == subject_id,
            assessments.c.period_from == period_from,
            assessments.c.period_to == period_to,
        )
        if assessment_status is not None:
            assessment_query = assessment_query.where(
                assessments.c.status == assessment_status
            )
        if not manager:
            assessment_query = assessment_query.where(
                assessments.c.created_by == fresh.user.id
            )
        assessment_rows = [
            dict(row)
            for row in current.repo.db.execute(
                assessment_query.order_by(
                    assessments.c.graded_on.desc(), assessments.c.id.desc()
                )
                .offset(assessment_offset)
                .limit(assessment_limit + 1)
            ).mappings()
        ]
        outcome_table = current.repo.table("grading_assessment_outcomes")
        outcome_by_student: dict[UUID, list[OutcomeRead]] = {
            person["id"]: [] for person in page
        }
        selected_assessment_ids = [
            row["id"] for row in assessment_rows[:assessment_limit]
        ]
        for outcome in current.repo.db.execute(
            select(outcome_table)
            .where(
                outcome_table.c.assessment_id.in_(selected_assessment_ids),
                outcome_table.c.student_id.in_(outcome_by_student),
            )
            .order_by(outcome_table.c.student_id, outcome_table.c.assessment_id)
        ).mappings():
            outcome_by_student[outcome["student_id"]].append(
                OutcomeRead.model_validate(outcome_view(dict(outcome)))
            )
        return GradebookRead(
            group_id=group_id,
            group_name=group["name"],
            school_year_id=group["school_year_id"],
            subject_id=subject_id,
            subject_name=subject["name"],
            period_from=period_from,
            period_to=period_to,
            roster_on=roster_on,
            roster_scope=roster_scope,
            grade_scope="all" if manager else "own_and_authorized_published",
            assessment_scope="all" if manager else "own",
            student_total=len(people),
            student_offset=student_offset,
            student_limit=student_limit,
            students=[
                GradebookStudent(
                    student_id=person["id"],
                    name=person["name"],
                    name_source=person["name_source"],
                    grades=by_student[person["id"]],
                    outcomes=outcome_by_student[person["id"]],
                )
                for person in page
            ],
            grade_offset=grade_offset,
            grade_limit=grade_limit,
            grades_truncated=allowed_count > grade_offset + grade_limit,
            assessment_offset=assessment_offset,
            assessment_limit=assessment_limit,
            assessments_have_more=len(assessment_rows) > assessment_limit,
            assessments=[
                AssessmentRead.model_validate(assessment_view(row))
                for row in assessment_rows[:assessment_limit]
            ],
        )

    return current.transaction(actor, permission, read)
