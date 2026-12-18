from datetime import date
from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import DomainService, authorize
from bod_core.domain.workflows import record_revision
from bod_core.operations.service import digest
from fastapi import Response
from sqlalchemy import and_, case, exists, func, or_, select

from .schemas import RegistryStudentRead


def student_view(
    row: dict[str, Any],
    account: dict[str, Any] | None = None,
    repo: DomainRepository | None = None,
) -> dict[str, Any]:
    status = "unlinked"
    if row["linked_user_id"] is not None:
        if not account or not account["first_name"] or not account["last_name"]:
            status = "incomplete"
        else:

            def normalize(value: str) -> str:
                return " ".join(value.split()).casefold()

            status = (
                "matches"
                if all(
                    normalize(row[key]) == normalize(account[key])
                    for key in ("first_name", "last_name")
                )
                else "differs"
            )
    from .collection_engine import student_field_status

    fields = student_field_status(repo, row["id"]) if repo is not None else {}
    return (
        row
        | fields
        | {"registration_checked": repo is not None}
        | {
            "revision": record_revision(row),
            "account_first_name": account["first_name"] if account else None,
            "account_last_name": account["last_name"] if account else None,
            "account_name_status": status,
        }
    )


def student_rows(
    current: DomainService,
    fresh: AccessContext,
    *,
    student_id: UUID | None = None,
    response: Response | None = None,
    offset: int = 0,
    limit: int = 1,
    q: str = "",
    class_id: UUID | None = None,
    school_year_id: UUID | None = None,
    on_date: date | None = None,
    link: str | None = None,
    link_state: str | None = None,
    account_status: str | None = None,
    metadata_only: bool = False,
) -> list[RegistryStudentRead]:
    from .report_profile import PROFILE_ID, REFERENCE_DATE, WINDOW_START

    repo = current.repo
    students = repo.table("registry_students")
    persons = repo.table("persons")
    users = repo.table("users")
    linked = users.alias("linked")
    other = students.alias("other_student")
    conflict = or_(
        exists(
            select(1).where(
                other.c.linked_user_id == users.c.id, other.c.id != students.c.id
            )
        ),
        and_(
            students.c.linked_user_id.is_not(None),
            or_(users.c.id.is_(None), students.c.linked_user_id != users.c.id),
        ),
    )
    state_expr = case(
        (conflict, "conflict"),
        (students.c.linked_user_id.is_not(None), "confirmed"),
        (users.c.id.is_not(None), "unconfirmed"),
        else_="missing",
    )
    query = select(
        state_expr.label("link_state"),
        students,
        persons.c.record_code,
        users.c.id.label("account_id"),
        users.c.activation_pending,
        users.c.is_active,
        persons.c.is_active.label("person_active"),
        linked.c.first_name.label("account_first_name"),
        linked.c.last_name.label("account_last_name"),
        conflict.label("link_conflict"),
    ).select_from(
        students.join(persons, persons.c.id == students.c.person_id)
        .outerjoin(users, users.c.person_id == students.c.person_id)
        .outerjoin(linked, linked.c.id == students.c.linked_user_id)
    )
    if student_id is not None:
        query = query.where(students.c.id == student_id)
    if q.strip():
        query = query.where(
            or_(
                (students.c.first_name + " " + students.c.last_name).icontains(
                    q.strip(), autoescape=True
                ),
                persons.c.record_code.icontains(q.strip(), autoescape=True),
            )
        )
    if link:
        query = query.where(
            {
                "linked": and_(~conflict, students.c.linked_user_id.is_not(None)),
                "unlinked": and_(~conflict, students.c.linked_user_id.is_(None)),
                "conflict": conflict,
            }[link]
        )
    if account_status:
        authorize(
            bool({"accounts.issue", "users.manage"} & fresh.permissions),
            "Stav účtu není dostupný.",
        )
        query = query.where(
            {
                "missing": users.c.id.is_(None),
                "active": users.c.is_active.is_(True),
                "pending": and_(
                    users.c.is_active.is_(False),
                    users.c.activation_pending.is_(True),
                ),
                "inactive": and_(
                    users.c.is_active.is_(False),
                    users.c.activation_pending.is_(False),
                ),
            }[account_status]
        )
    if class_id or school_year_id or on_date:
        enrollments = repo.table("class_enrollments")
        classes = repo.table("classes")
        enrolled = (
            select(1)
            .select_from(
                enrollments.join(classes, classes.c.id == enrollments.c.class_id)
            )
            .where(enrollments.c.student_id == students.c.person_id)
        )
        if class_id:
            enrolled = enrolled.where(classes.c.id == class_id)
        if school_year_id:
            enrolled = enrolled.where(classes.c.school_year_id == school_year_id)
        if on_date:
            enrolled = enrolled.where(
                enrollments.c.valid_from <= on_date,
                or_(
                    enrollments.c.valid_to.is_(None),
                    on_date < enrollments.c.valid_to,
                ),
            )
        query = query.where(exists(enrolled))
    if response is not None:
        scope = query.subquery()
        totals = {key: 0 for key in ("missing", "unconfirmed", "confirmed", "conflict")}
        for key, count in repo.db.execute(
            select(scope.c.link_state, func.count()).group_by(scope.c.link_state)
        ):
            totals[key] = count
        for key, count in totals.items():
            response.headers["X-Link-" + key.title()] = str(count)
        response.headers["X-Total-Count"] = str(
            totals[link_state] if link_state else sum(totals.values())
        )
    if link_state:
        query = query.where(state_expr == link_state)
    rows = (
        repo.db.execute(
            query.order_by(students.c.last_name, students.c.first_name, students.c.id)
            .offset(offset)
            .limit(limit)
        )
        .mappings()
        .all()
    )
    reports = repo.table("registry_reporting_records")
    newer = reports.alias("newer")
    counts = {
        key: count
        for key, count in repo.db.execute(
            select(reports.c.student_id, func.count())
            .where(
                reports.c.student_id.in_([r["id"] for r in rows]),
                reports.c.profile_id == PROFILE_ID,
                reports.c.effective_from <= REFERENCE_DATE,
                or_(
                    reports.c.effective_to.is_(None),
                    reports.c.effective_to >= WINDOW_START,
                ),
                ~exists(select(1).where(newer.c.previous_id == reports.c.id)),
            )
            .group_by(reports.c.student_id)
        )
    }
    result = []
    for row in rows:
        account = {
            "first_name": row["account_first_name"],
            "last_name": row["account_last_name"],
        }
        student = {column.name: row[column.name] for column in students.c}
        count = counts.get(row["id"], 0)
        view = student_view(
            student, account, repo if count and not metadata_only else None
        )
        state = row["link_state"]
        actions = []
        if state == "confirmed":
            actions.append("unlink")
        if (
            state == "unconfirmed"
            and {"accounts.issue", "users.manage"} & fresh.permissions
        ):
            actions.append("confirm")
        if (
            state == "missing"
            and row["person_active"]
            and "accounts.issue" in fresh.permissions
        ):
            actions.append("issue")
        if (
            state != "missing"
            and {"users.manage", "people.manage", "school.manage", "roles.manage"}
            <= fresh.permissions
        ):
            actions.append("repair")
        view.update(
            revision=digest(
                [
                    view["revision"],
                    row["account_id"],
                    state,
                    row["is_active"],
                    row["activation_pending"],
                ]
            ),
            link_state=state,
            available_actions=actions,
            dm_user_id=row["account_id"]
            if "communication.use" in fresh.permissions
            and row["person_active"]
            and row["is_active"]
            and not row["activation_pending"]
            and row["account_id"] != fresh.user.id
            and not row["link_conflict"]
            else None,
            record_code=row["record_code"],
            link_conflict=row["link_conflict"],
            reporting_record_count=count,
            registration_checked=not metadata_only,
        )
        if "accounts.issue" in fresh.permissions or "users.manage" in fresh.permissions:
            view.update(
                account_id=row["account_id"],
                account_status="missing"
                if not row["account_id"]
                else "active"
                if row["is_active"]
                else "pending"
                if row["activation_pending"]
                else "inactive",
            )
        result.append(RegistryStudentRead.model_validate(view))
    return result


def detail(
    current: DomainService, fresh: AccessContext, student_id: UUID
) -> dict[str, Any]:
    current.repo.one("registry_students", id=student_id)
    return student_rows(current, fresh, student_id=student_id)[0].model_dump(
        mode="json"
    )
