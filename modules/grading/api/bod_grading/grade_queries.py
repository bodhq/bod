from datetime import date
from decimal import Decimal
from typing import Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.service import authorize, require
from bod_core.domain.workflows import service
from bod_school.audiences import own_students, teaches_group
from bod_school.parent_access import student_scope
from sqlalchemy import and_, false, or_, select, true
from sqlmodel import Session

from .calculations import weighted_summary
from .models import StudentGrade
from .schemas import (
    GradeAverage,
    GradeContribution,
)
from .service import (
    editable,
    view,
)


def grades(
    *,
    actor: AccessContext,
    session: Session,
    student_id: UUID | None,
    subject_id: UUID | None,
    group_id: UUID | None,
    period_from: date | None,
    period_to: date | None,
    status: Literal["draft", "published", "withdrawn"] | None,
    offset: int,
    limit: int,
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
        users = current.repo.table("people")
        people = list(
            current.repo.db.execute(
                select(
                    users.c.id,
                    users.c.account_id,
                    users.c.display_name,
                    users.c.first_name,
                    users.c.last_name,
                    users.c.username,
                ).where(
                    or_(
                        users.c.id.in_({r["student_id"] for r in rows}),
                        users.c.account_id.in_({r["created_by"] for r in rows}),
                    )
                )
            ).mappings()
        )
        names = {
            person["id"]: person["display_name"]
            or " ".join(
                part for part in (person["first_name"], person["last_name"]) if part
            )
            or person["username"]
            for person in people
        }
        author_names = {
            person["account_id"]: names[person["id"]]
            for person in people
            if person["account_id"] is not None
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
                "teacher_name": author_names.get(row["created_by"]),
                "group_name": group_names.get(row["group_id"]),
                "subject_name": subject_names.get(row["subject_id"]),
            }
            for row in rows
        ]

    return current.transaction(actor, permission, read)


def grade_average(
    *,
    actor: AccessContext,
    session: Session,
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
        summary = weighted_summary([dict(row) for row in eligible_rows], replaced)
        return GradeAverage(
            student_id=student_id,
            subject_id=subject_id,
            period_from=period_from,
            period_to=period_to,
            average=Decimal(summary["average"])
            if summary["average"] is not None
            else None,
            scope=(
                "authorized_teaching"
                if fresh.context_type == "teacher"
                and "grading.manage" not in fresh.permissions
                else "all_accessible_for_student"
            ),
            included_grade_ids=[UUID(value) for value in summary["included_grade_ids"]],
            exclusions={
                str(row["id"]): "replaced" if row["id"] in replaced else "non_numeric"
                for row in eligible_rows
                if str(row["id"]) not in summary["included_grade_ids"]
            },
            contributions=[
                GradeContribution.model_validate(value)
                for value in summary["contributions"]
            ],
        )

    return current.transaction(actor, permission, read)


def history(
    *, grade_id: UUID, actor: AccessContext, session: Session, offset: int, limit: int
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
