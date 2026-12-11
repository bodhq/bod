from datetime import datetime
from typing import Any, Literal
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
from bod_core.domain.services import require
from bod_core.domain.workflows import audit, check_revision, record_revision, service
from bod_core.operations.service import IdempotentCommand, RevisionCommand, execute
from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import select

from .models import RegistryStudent

router = APIRouter(
    prefix="/registry",
    tags=["registry"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class RegistryStudentCreate(IdempotentCommand):
    first_name: str = Field(min_length=1, max_length=150)
    last_name: str = Field(min_length=1, max_length=150)


class RegistryStudentRead(DomainRead):
    id: UUID
    first_name: str
    last_name: str
    linked_user_id: UUID | None = None
    account_first_name: str | None = None
    account_last_name: str | None = None
    account_name_status: Literal["unlinked", "incomplete", "matches", "differs"] = (
        "unlinked"
    )
    name_source: Literal["registry"] = "registry"
    revision: str | None = None
    created_by: UUID
    created_at: datetime
    registration_complete: Literal[False] = False


def student_view(
    row: dict[str, Any], account: dict[str, Any] | None = None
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
    return row | {
        "revision": record_revision(row),
        "account_first_name": account["first_name"] if account else None,
        "account_last_name": account["last_name"] if account else None,
        "account_name_status": status,
    }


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
                student_view(entity.model_dump())
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "registry.student_create", None, apply
        )

    return current.transaction(actor, "registry.manage", action)


@router.get("/students", response_model=list[RegistryStudentRead])
def list_students(
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, "registry_students", RegistryStudent, "registry.manage")

    def read(_fresh: AccessContext) -> list[RegistryStudentRead]:
        table = current.repo.table("registry_students")
        rows = [
            dict(row)
            for row in current.repo.db.execute(
                select(table)
                .order_by(table.c.last_name, table.c.first_name, table.c.id)
                .offset(offset)
                .limit(limit)
            ).mappings()
        ]
        users = current.repo.table("users")
        accounts = {
            row["id"]: dict(row)
            for row in current.repo.db.execute(
                select(users.c.id, users.c.first_name, users.c.last_name).where(
                    users.c.id.in_(
                        [
                            row["linked_user_id"]
                            for row in rows
                            if row["linked_user_id"] is not None
                        ]
                    )
                )
            ).mappings()
        }
        return [
            RegistryStudentRead.model_validate(
                student_view(row, accounts.get(row["linked_user_id"]))
            )
            for row in rows
        ]

    return current.transaction(actor, "registry.manage", read)


class ChangeStudentAccount(RevisionCommand):
    linked_user_id: UUID | None
    reason: str = Field(min_length=1, max_length=1000)


class CorrectStudentName(RevisionCommand):
    first_name: str = Field(min_length=1, max_length=150)
    last_name: str = Field(min_length=1, max_length=150)
    reason: str = Field(min_length=1, max_length=1000)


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
                student_view(entity.model_dump(), account)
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
                current.user_role(payload.linked_user_id, "student")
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
                            membership.c.student_id == payload.linked_user_id,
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
                            membership.c.student_id != payload.linked_user_id,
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
