from datetime import date
from typing import Any, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import authorize, require
from bod_core.domain.workflows import audit, check_revision, service
from bod_core.operations.service import execute
from fastapi import Query, Response
from sqlalchemy import and_, exists, func, or_, select

from .models import RegistryStudent
from .schemas import (
    ChangeStudentAccount,
    CorrectStudentName,
    RegistryStudentCreate,
    RegistryStudentRead,
)
from .service import student_view

router = domain_router("/registry", "registry")


@router.post("/students", response_model=RegistryStudentRead, status_code=201)
def create_student(
    payload: RegistryStudentCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "registry_students", RegistryStudent, "registry.manage")

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            require(
                bool(payload.first_name.strip()) and bool(payload.last_name.strip()),
                "Jméno a příjmení nesmí být prázdné.",
                reason="registry_student_name_invalid",
            )
            entity = RegistryStudent(
                first_name=payload.first_name.strip(),
                last_name=payload.last_name.strip(),
                created_by=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "registry.student_created", entity)
            return RegistryStudentRead.model_validate(
                student_view(entity.model_dump(), repo=current.repo)
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "registry.student_create", None, apply
        )

    return current.transaction(actor, "registry.manage", action)


@router.get(
    "/students",
    response_model=list[RegistryStudentRead],
    responses={200: {"headers": {"X-Total-Count": {"schema": {"type": "integer"}}}}},
)
def list_students(
    actor: CurrentContextDep,
    session: SessionDep,
    response: Response,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    q: str = Query("", max_length=150),
    class_id: UUID | None = None,
    school_year_id: UUID | None = None,
    on_date: date | None = None,
    link: Literal["linked", "unlinked", "conflict"] | None = None,
    account_status: Literal["missing", "pending", "active", "inactive"] | None = None,
    metadata_only: bool = False,
) -> object:
    current = service(session, "registry_students", RegistryStudent, "registry.manage")

    def read(fresh: AccessContext) -> list[RegistryStudentRead]:
        from .report_profile import PROFILE_ID, REFERENCE_DATE, WINDOW_START

        repo = current.repo
        students = repo.table("registry_students")
        persons = repo.table("persons")
        users = repo.table("users")
        linked = users.alias("linked")
        conflict = and_(
            students.c.linked_user_id.is_not(None),
            or_(users.c.id.is_(None), students.c.linked_user_id != users.c.id),
        )
        query = select(
            students,
            persons.c.record_code,
            users.c.id.label("account_id"),
            users.c.activation_pending,
            users.c.is_active,
            linked.c.first_name.label("account_first_name"),
            linked.c.last_name.label("account_last_name"),
            conflict.label("link_conflict"),
        ).select_from(
            students.join(persons, persons.c.id == students.c.person_id)
            .outerjoin(users, users.c.person_id == students.c.person_id)
            .outerjoin(linked, linked.c.id == students.c.linked_user_id)
        )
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
                    "linked": students.c.linked_user_id.is_not(None),
                    "unlinked": students.c.linked_user_id.is_(None),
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
        response.headers["X-Total-Count"] = str(
            repo.db.scalar(select(func.count()).select_from(query.subquery()))
        )
        rows = (
            repo.db.execute(
                query.order_by(
                    students.c.last_name, students.c.first_name, students.c.id
                )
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
            view.update(
                dm_user_id=row["account_id"]
                if "communication.use" in fresh.permissions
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
            if (
                "accounts.issue" in fresh.permissions
                or "users.manage" in fresh.permissions
            ):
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

    return current.transaction(actor, "registry.manage", read)


@router.patch("/students/{student_id}", response_model=RegistryStudentRead)
def correct_student_name(
    student_id: UUID,
    payload: CorrectStudentName,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "registry_students", RegistryStudent, "registry.manage")

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            entity = current.repo.entity(RegistryStudent, {"id": student_id})
            before = entity.model_dump()
            check_revision(payload, before)
            require(
                bool(payload.first_name.strip()) and bool(payload.last_name.strip()),
                "Jméno a příjmení nesmí být prázdné.",
                reason="registry_student_name_invalid",
            )
            entity.first_name = payload.first_name.strip()
            entity.last_name = payload.last_name.strip()
            current.repo.add(entity)
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "registry.student_name_corrected",
                "registry_students",
                str(entity.id),
                before={
                    "first_name": before["first_name"],
                    "last_name": before["last_name"],
                },
                after={
                    "first_name": entity.first_name,
                    "last_name": entity.last_name,
                    "reason": payload.reason,
                },
                operation="updated",
            )
            account = (
                current.repo.one("users", id=entity.linked_user_id)
                if entity.linked_user_id is not None
                else None
            )
            return RegistryStudentRead.model_validate(
                student_view(entity.model_dump(), account, current.repo)
            ).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "registry.student_name_correct",
            student_id,
            apply,
        )

    return current.transaction(actor, "registry.manage", action)


@router.post("/students/{student_id}/account", response_model=RegistryStudentRead)
def change_student_account(
    student_id: UUID,
    payload: ChangeStudentAccount,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "registry_students", RegistryStudent, "registry.manage")

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            entity = current.repo.entity(RegistryStudent, {"id": student_id})
            before = entity.model_dump()
            check_revision(payload, before)
            if payload.linked_user_id is not None:
                from ..people import reconcile_account_person

                identity = reconcile_account_person(
                    current, fresh, entity, payload.linked_user_id
                )
                current.user_role(identity, "student")
                require(
                    entity.linked_user_id in {None, payload.linked_user_id},
                    "Před změnou účtu nejprve odeber stávající propojení.",
                    reason="registry_account_unlink_first",
                )
                linked = current.repo.rows(
                    "registry_students", linked_user_id=payload.linked_user_id
                )
                require(
                    not linked or linked[0]["id"] == student_id,
                    "Účet už je propojen s jinou matriční identitou.",
                    reason="registry_account_already_linked",
                )
                for table in ("class_enrollments", "teaching_group_memberships"):
                    membership = current.repo.table(table)
                    conflict_id = current.repo.db.execute(
                        select(membership.c.id)
                        .where(
                            membership.c.student_id == identity,
                            membership.c.registry_student_id.is_not(None),
                            membership.c.registry_student_id != student_id,
                        )
                        .limit(1)
                    ).scalar_one_or_none()
                    require(
                        conflict_id is None,
                        "Účet má historické zařazení spojené s jinou matriční osobou.",
                        reason="registry_account_history_conflict",
                    )
                    other_account_id = current.repo.db.execute(
                        select(membership.c.id)
                        .where(
                            membership.c.registry_student_id == student_id,
                            membership.c.student_id != identity,
                        )
                        .limit(1)
                    ).scalar_one_or_none()
                    require(
                        other_account_id is None,
                        "Matriční osoba má historické zařazení vedené pod jiným účtem.",
                        reason="registry_identity_history_conflict",
                    )
            if entity.linked_user_id != payload.linked_user_id:
                entity.linked_user_id = payload.linked_user_id
                current.repo.add(entity)
                current.repo.flush()
                current.access.repo.audit(
                    fresh,
                    "registry.student_account_changed",
                    "registry_students",
                    str(entity.id),
                    before={
                        "linked_user_id": str(before["linked_user_id"])
                        if before["linked_user_id"]
                        else None
                    },
                    after={
                        "linked_user_id": str(entity.linked_user_id)
                        if entity.linked_user_id
                        else None,
                        "reason": payload.reason,
                    },
                    operation="updated",
                )
            return RegistryStudentRead.model_validate(
                student_view(
                    entity.model_dump(),
                    current.repo.one("users", id=entity.linked_user_id)
                    if entity.linked_user_id is not None
                    else None,
                    current.repo,
                )
            ).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "registry.student_account_change",
            student_id,
            apply,
        )

    return current.transaction(actor, "registry.manage", action)
