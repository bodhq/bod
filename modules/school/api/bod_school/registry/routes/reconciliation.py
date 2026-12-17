from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import authorize, require
from bod_core.domain.workflows import service
from bod_core.operations.service import digest, execute, reject
from fastapi import Query
from sqlalchemy import exists, or_, select

from ..models import RegistryStudent
from ..reconciliation import (
    ConfirmInput,
    Preview,
    PreviewInput,
    ReconciledStudent,
    RegistryMembershipContext,
    Result,
    SchoolContext,
    StudentAccount,
    calculate_preview,
    membership_lists,
)

router = domain_router("/registry/reconciliation", "registry reconciliation")


@router.get(
    "/students/{registry_student_id}/memberships",
    response_model=RegistryMembershipContext,
)
def registry_memberships(
    registry_student_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "registry_students", RegistryStudent, "registry.manage")

    def read(fresh: AccessContext) -> RegistryMembershipContext:
        authorize(
            "school.manage" in fresh.permissions,
            "K zařazení žáků potřebuješ oprávnění spravovat školu.",
        )
        registry_student = current.repo.one("registry_students", id=registry_student_id)
        class_list, group_list, derived_list = membership_lists(
            current, account_ids=[], registry_student_id=registry_student_id
        )
        data = {
            "registry_student_id": registry_student_id,
            "linked_user_id": registry_student["linked_user_id"],
            "class_enrollments": [row.model_dump(mode="json") for row in class_list],
            "explicit_group_memberships": [
                row.model_dump(mode="json") for row in group_list
            ],
            "derived_class_memberships": [
                row.model_dump(mode="json") for row in derived_list
            ],
        }
        return RegistryMembershipContext.model_validate(
            data | {"revision": digest(data)}
        )

    return current.transaction(actor, "registry.manage", read)


@router.post("/school-context", response_model=SchoolContext)
def school_context(
    payload: PreviewInput, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "registry_students", RegistryStudent, "registry.manage")

    def read(fresh: AccessContext) -> SchoolContext:
        authorize(
            "school.manage" in fresh.permissions,
            "K zařazení žáků potřebuješ oprávnění spravovat školu.",
        )
        require(
            len(payload.account_ids) == len(set(payload.account_ids)),
            "Účet smí být v náhledu pouze jednou.",
            reason="registry_duplicate_account",
        )
        users = current.repo.table("users")
        found = set(
            current.repo.db.execute(
                select(users.c.id).where(users.c.id.in_(payload.account_ids))
            ).scalars()
        )
        require(
            found == set(payload.account_ids),
            "Některý účet neexistuje.",
            reason="registry_account_not_found",
        )
        class_list, group_list, derived_list = membership_lists(
            current, account_ids=payload.account_ids
        )
        revision = digest(
            {
                "account_ids": sorted(map(str, payload.account_ids)),
                "class_enrollments": [
                    row.model_dump(mode="json") for row in class_list
                ],
                "group_memberships": [
                    row.model_dump(mode="json") for row in group_list
                ],
                "derived_class_memberships": [
                    row.model_dump(mode="json") for row in derived_list
                ],
            }
        )
        return SchoolContext(
            revision=revision,
            class_enrollments=class_list,
            explicit_group_memberships=group_list,
            derived_class_memberships=derived_list,
        )

    return current.transaction(actor, "registry.manage", read)


@router.get("/accounts", response_model=list[StudentAccount])
def student_accounts(
    actor: CurrentContextDep,
    session: SessionDep,
    linked: bool | None = None,
    include_inactive: bool = False,
    search: str | None = Query(default=None, min_length=1, max_length=100),
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
) -> object:
    current = service(session, "registry_students", RegistryStudent, "registry.manage")

    def read(_fresh: AccessContext) -> list[StudentAccount]:
        users = current.repo.table("users")
        registry = current.repo.table("registry_students")
        roles = current.repo.table("user_roles")
        student_roles = [
            code
            for code in current.repo.db.execute(
                select(roles.c.role_code).distinct()
            ).scalars()
            if current.access.repo.role_context(code) == "student"
        ]
        query = (
            select(
                users.c.id,
                users.c.username,
                users.c.first_name,
                users.c.last_name,
                users.c.is_active,
                registry.c.id.label("registry_student_id"),
            )
            .outerjoin(registry, registry.c.linked_user_id == users.c.id)
            .where(
                exists(
                    select(1).where(
                        roles.c.user_id == users.c.id,
                        roles.c.role_code.in_(student_roles),
                    )
                )
            )
        )
        if not include_inactive:
            query = query.where(users.c.is_active.is_(True))
        if linked is not None:
            query = query.where(
                registry.c.id.is_not(None) if linked else registry.c.id.is_(None)
            )
        if search:
            term = (
                "%"
                + search.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
                + "%"
            )
            query = query.where(
                or_(
                    users.c.username.ilike(term, escape="\\"),
                    users.c.first_name.ilike(term, escape="\\"),
                    users.c.last_name.ilike(term, escape="\\"),
                )
            )
        rows = current.repo.db.execute(
            query.order_by(users.c.username, users.c.id).offset(offset).limit(limit)
        ).mappings()
        return [
            StudentAccount(
                account_id=row["id"],
                **{
                    key: row[key]
                    for key in (
                        "username",
                        "first_name",
                        "last_name",
                        "is_active",
                        "registry_student_id",
                    )
                },
            )
            for row in rows
        ]

    return current.transaction(actor, "registry.manage", read)


@router.post("/preview", response_model=Preview)
def preview(
    payload: PreviewInput, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "registry_students", RegistryStudent, "registry.manage")
    return current.transaction(
        actor,
        "registry.manage",
        lambda fresh: calculate_preview(current, payload.account_ids),
    )


@router.post("/confirm", response_model=Result, status_code=201)
def confirm(
    payload: ConfirmInput, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "registry_students", RegistryStudent, "registry.manage")

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            snapshot = calculate_preview(current, payload.account_ids)
            if snapshot.preview_revision != payload.expected_preview_revision:
                reject("stale_preview", "Podklady se změnily; zkontroluj nový náhled.")
            require(
                snapshot.confirmation_available,
                "Náhled obsahuje konflikty.",
                reason="registry_reconciliation_conflicts",
            )
            students = []
            for entry in snapshot.entries:
                assert entry.first_name is not None and entry.last_name is not None
                entity = RegistryStudent(
                    first_name=entry.first_name.strip(),
                    last_name=entry.last_name.strip(),
                    linked_user_id=entry.account_id,
                    created_by=fresh.user.id,
                )
                current.repo.add(entity)
                current.repo.flush()
                current.access.repo.audit(
                    fresh,
                    "registry.student_reconciled",
                    "registry_students",
                    str(entity.id),
                    after=entity.model_dump(mode="json") | {"reason": payload.reason},
                    operation="created",
                )
                students.append(
                    ReconciledStudent(
                        account_id=entry.account_id, registry_student_id=entity.id
                    )
                )
            return Result(
                registry_student_ids=[
                    student.registry_student_id for student in students
                ],
                students=students,
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "registry.reconciliation_confirm", None, apply
        )

    return current.transaction(actor, "registry.manage", action)
