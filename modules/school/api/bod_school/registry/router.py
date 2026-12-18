from datetime import date
from typing import Any, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import authorize, require
from bod_core.domain.workflows import audit, check_revision, service
from bod_core.operations.service import execute, reject
from fastapi import Query, Response
from sqlalchemy import select

from .account_repair import RepairConfirm, RepairPlan, RepairRequest, repair
from .models import RegistryStudent
from .schemas import (
    ChangeStudentAccount,
    CorrectStudentName,
    ExistingStudentCreate,
    RegistryStudentCreate,
    RegistryStudentRead,
)
from .service import detail, student_rows

router = domain_router("/registry", "registry")


def project_result(result: dict[str, Any], fresh: AccessContext) -> dict[str, Any]:
    actions = set(result.get("available_actions", []))
    if not {"users.manage", "accounts.issue"} & fresh.permissions:
        result.update(account_id=None, account_status=None)
        actions.discard("confirm")
    if "accounts.issue" not in fresh.permissions:
        actions.discard("issue")
    if (
        not {"users.manage", "people.manage", "school.manage", "roles.manage"}
        <= fresh.permissions
    ):
        actions.discard("repair")
    if "communication.use" not in fresh.permissions:
        result["dm_user_id"] = None
    result["available_actions"] = [
        a for a in result.get("available_actions", []) if a in actions
    ]
    return result


@router.post("/students", response_model=RegistryStudentRead, status_code=201)
def create_student(
    payload: RegistryStudentCreate | ExistingStudentCreate,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "registry_students", RegistryStudent, "registry.manage")

    def action(fresh: AccessContext) -> dict[str, Any]:
        if isinstance(payload, ExistingStudentCreate):
            current.access.require(fresh, "school.manage")

        def apply() -> dict[str, Any]:
            if isinstance(payload, ExistingStudentCreate):
                repo = current.repo
                repo.lock_records("person:" + str(payload.person_id))
                person = repo.one("persons", id=payload.person_id)
                check_revision(payload, person)
                require(
                    person["is_active"]
                    and not person["redirected_to_id"]
                    and all(
                        (person[k] or "").strip() for k in ("first_name", "last_name")
                    ),
                    "Osoba není dostupná.",
                    reason="person_unavailable",
                )
                from ..people import identity_conflict

                require(
                    not identity_conflict(repo, payload.person_id),
                    "Rozpor v propojení účtu.",
                    reason="registry_identity_history_conflict",
                )
                existing = repo.rows("registry_students", person_id=payload.person_id)
                if existing:
                    return detail(current, fresh, existing[0]["id"])
                accounts = repo.rows("users", person_id=payload.person_id)
                entity = RegistryStudent(
                    person_id=payload.person_id,
                    first_name=person["first_name"],
                    last_name=person["last_name"],
                    created_by=fresh.user.id,
                    linked_user_id=accounts[0]["id"] if accounts else None,
                )
                repo.add(entity)
                repo.flush()
                audit(current, fresh, "registry.student_created", entity)
                return detail(current, fresh, entity.id)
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
            return detail(current, fresh, entity.id)

        result = execute(
            current.repo, fresh, payload, "registry.student_create", None, apply
        )

        return project_result(result, fresh)

    return current.transaction(actor, "registry.manage", action)


@router.get(
    "/students",
    response_model=list[RegistryStudentRead],
    responses={
        200: {
            "headers": {
                name: {"schema": {"type": "integer"}}
                for name in (
                    "X-Total-Count",
                    "X-Link-Missing",
                    "X-Link-Unconfirmed",
                    "X-Link-Confirmed",
                    "X-Link-Conflict",
                )
            }
        }
    },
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
    link_state: Literal["missing", "unconfirmed", "confirmed", "conflict"]
    | None = None,
    link: Literal["linked", "unlinked", "conflict"] | None = None,
    account_status: Literal["missing", "pending", "active", "inactive"] | None = None,
    metadata_only: bool = False,
) -> object:
    current = service(session, "registry_students", RegistryStudent, "registry.manage")

    def read(fresh: AccessContext) -> list[RegistryStudentRead]:
        return student_rows(
            current,
            fresh,
            response=response,
            offset=offset,
            limit=limit,
            q=q,
            class_id=class_id,
            school_year_id=school_year_id,
            on_date=on_date,
            link=link,
            link_state=link_state,
            account_status=account_status,
            metadata_only=metadata_only,
        )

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
            snapshot = detail(current, fresh, student_id)
            if snapshot["revision"] != payload.expected_revision:
                reject(
                    "stale_revision",
                    "Záznam se mezitím změnil.",
                    current_revision=snapshot["revision"],
                )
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
            return detail(current, fresh, entity.id)

        result = execute(
            current.repo,
            fresh,
            payload,
            "registry.student_name_correct",
            student_id,
            apply,
        )

        return project_result(result, fresh)

    return current.transaction(actor, "registry.manage", action)


@router.post("/students/{student_id}/account", response_model=RegistryStudentRead)
def change_student_account(
    student_id: UUID,
    payload: ChangeStudentAccount,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "registry_students", RegistryStudent, "registry.manage")
    if (
        payload.same_person_confirmed
        and session.get_bind().dialect.name == "postgresql"
    ):
        current.access.repo.lock_management()

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            entity = current.repo.entity(RegistryStudent, {"id": student_id})
            before = entity.model_dump()
            snapshot = detail(current, fresh, student_id)
            if snapshot["revision"] != payload.expected_revision:
                reject(
                    "stale_revision",
                    "Záznam se mezitím změnil.",
                    current_revision=snapshot["revision"],
                )
            require(
                snapshot["link_state"] != "conflict",
                "Nejdříve opravte rozpor v propojení.",
                reason="registry_identity_history_conflict",
            )
            if payload.linked_user_id is not None:
                from ..people import reconcile_account_person

                account = current.repo.one("users", id=payload.linked_user_id)
                if account["person_id"] != entity.person_id:
                    require(
                        payload.same_person_confirmed,
                        "Pro jinou osobu vydejte samostatný účet.",
                        reason="registry_different_person_requires_separate_account",
                    )
                    require(
                        (account["is_active"] or account["activation_pending"])
                        and payload.linked_user_id != fresh.user.id
                        and "admin"
                        not in current.access.repo.role_codes(payload.linked_user_id),
                        "Chráněný účet nelze převést.",
                        reason="registry_repair_protected_account",
                    )
                    for permission in (
                        "roles.manage",
                        "users.manage",
                        "people.manage",
                        "school.manage",
                    ):
                        current.access.require(fresh, permission)
                else:
                    authorize(
                        bool(fresh.permissions & {"users.manage", "accounts.issue"}),
                        "Potvrzení účtu není dostupné.",
                    )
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
            return detail(current, fresh, entity.id)

        result = execute(
            current.repo,
            fresh,
            payload,
            "registry.student_account_change",
            student_id,
            apply,
        )

        return project_result(result, fresh)

    return current.transaction(actor, "registry.manage", action)


@router.get("/students/{student_id}", response_model=RegistryStudentRead)
def read_student(
    student_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "registry_students", RegistryStudent, "registry.manage")
    return current.transaction(
        actor, "registry.manage", lambda fresh: detail(current, fresh, student_id)
    )


@router.post("/students/{student_id}/account-repair/preview", response_model=RepairPlan)
def preview_repair(
    student_id: UUID,
    payload: RepairRequest,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "registry_students", RegistryStudent, "registry.manage")
    return current.transaction(
        actor,
        "registry.manage",
        lambda fresh: repair(current, fresh, student_id, payload),
    )


@router.post("/students/{student_id}/account-repair/confirm", response_model=RepairPlan)
def confirm_repair(
    student_id: UUID,
    payload: RepairConfirm,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "registry_students", RegistryStudent, "registry.manage")
    if session.get_bind().dialect.name == "postgresql":
        current.access.repo.lock_management()
    return current.transaction(
        actor,
        "registry.manage",
        lambda fresh: repair(current, fresh, student_id, payload),
    )
