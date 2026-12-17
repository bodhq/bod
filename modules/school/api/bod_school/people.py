from datetime import date
from typing import Any, Literal
from uuid import UUID

from bod_core.access.repository import AccessError
from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import DomainService, require
from bod_core.domain.workflows import service
from bod_core.operations.schemas import RevisionCommand
from bod_core.operations.service import digest, execute, preview_validation, reject
from bod_core.people.accounts import (
    AccountRoleRead,
    AccountRoleWrite,
    apply_assign_account_roles,
)
from bod_core.people.accounts import role_view as account_role_view
from bod_core.users.models import User
from bod_core.validation import RoleCode
from pydantic import EmailStr, Field, StrictBool
from sqlalchemy import Connection, exists, insert, or_, select
from sqlmodel import Session, SQLModel

from .models import SchoolPersonRole


def account_role_added(connection: Connection, account_id: UUID, code: str) -> None:
    scope = code if code in {"student", "teacher", "parent"} else None
    if scope is None:
        scopes = SQLModel.metadata.tables.get("role_school_scopes")
        if scopes is not None:
            scope = connection.execute(
                select(scopes.c.school_role_code).where(scopes.c.role_code == code)
            ).scalar_one_or_none()
    if scope is None:
        return
    users = SQLModel.metadata.tables["users"]
    roles = SQLModel.metadata.tables["school_person_roles"]
    identity = connection.execute(
        select(users.c.person_id).where(users.c.id == account_id)
    ).scalar_one()
    if (
        connection.execute(
            select(roles.c.person_id).where(
                roles.c.person_id == identity, roles.c.role == scope
            )
        ).first()
        is None
    ):
        connection.execute(insert(roles).values(person_id=identity, role=scope))


def role_filter(repo: DomainRepository, people: Any, role: str) -> Any:
    roles = repo.table("school_person_roles")
    accepted = {role, "contact"} if role == "parent" else {role}
    return exists(
        select(1).where(roles.c.person_id == people.c.id, roles.c.role.in_(accepted))
    )


def has_role(repo: DomainRepository, identity: UUID, role: str) -> bool:
    people = repo.people()
    return bool(
        repo.db.execute(
            select(people.c.id).where(
                people.c.id == identity, role_filter(repo, people, role)
            )
        ).first()
    )


class RecordImportRow(DomainInput):
    external_id: str = Field(min_length=1, max_length=200)
    role: Literal["student", "teacher", "parent", "employee", "contact"]
    first_name: str = Field(min_length=1, max_length=150)
    last_name: str = Field(min_length=1, max_length=150)
    record_code: str | None = Field(
        default=None, pattern=r"^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,63}$"
    )
    update_identity: StrictBool = False
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=32)
    gender: Literal["female", "male", "other"] | None = None
    class_id: UUID | None = None
    valid_from: date | None = None
    valid_to: date | None = None
    study_field_id: UUID | None = None
    specialization_id: UUID | None = None


class ImportedPerson(DomainRead):
    row: int
    external_id: str
    person_id: UUID
    registry_student_id: UUID | None = None
    class_enrollment_id: UUID | None = None
    created_person: bool
    change: Literal["added", "changed", "skipped"] | None = None
    role: str


def account_roles(repo: DomainRepository, identity: UUID) -> list[str]:
    roles = {
        row["role"] for row in repo.rows("school_person_roles", person_id=identity)
    }
    if "contact" in roles:
        roles.add("parent")
    scopes = {
        row["role_code"]: row["school_role_code"]
        for row in repo.rows("role_school_scopes")
    }
    scopes.update({code: code for code in ("student", "teacher", "parent")})
    return sorted(
        row["code"]
        for row in repo.rows("roles")
        if row["code"] != "admin"
        and (
            scopes.get(row["code"]) in roles
            or (
                scopes.get(row["code"]) is None
                and bool(roles & {"employee", "teacher"})
            )
        )
    )


def account_issued(repo: DomainRepository, identity: UUID, account_id: UUID) -> None:
    from sqlalchemy import update

    registry = repo.table("registry_students")
    repo.db.execute(
        update(registry)
        .where(registry.c.person_id == identity)
        .values(linked_user_id=account_id)
    )
    identities = repo.table("school_import_identities")
    repo.db.execute(
        update(identities)
        .where(identities.c.person_id == identity, identities.c.user_id.is_(None))
        .values(user_id=account_id)
    )


def person_has_history(repo: DomainRepository, identity: UUID) -> bool:
    excluded = {
        "persons",
        "users",
        "school_person_roles",
        "registry_students",
        "school_import_identities",
    }
    for table in SQLModel.metadata.tables.values():
        if table.name in excluded:
            continue
        columns = {
            foreign_key.parent
            for foreign_key in table.foreign_keys
            if foreign_key.column.table.name == "persons"
        }
        if (
            columns
            and repo.db.execute(
                select(1)
                .select_from(table)
                .where(or_(*(column == identity for column in columns)))
                .limit(1)
            ).first()
        ):
            return True
    return False


def reconcile_account_person(
    current: Any, actor: Any, registry: Any, account_id: UUID
) -> UUID:
    from bod_core.domain.service import require
    from bod_core.people.models import Person
    from bod_core.users.models import User
    from sqlalchemy import update

    from .models import SchoolPersonRole

    repo = current.repo
    account = repo.entity(User, {"id": account_id})
    assert registry.person_id is not None and account.person_id is not None
    source = UUID(str(registry.person_id))
    target = account.person_id
    if source == target:
        return source
    existing_account = repo.rows("users", person_id=source)
    require(
        not existing_account,
        "Evidenční osoba již má jiný účet.",
        reason="registry_identity_history_conflict",
    )
    source_history, target_history = (
        person_has_history(repo, source),
        person_has_history(repo, target),
    )
    require(
        not (source_history and target_history),
        "Obě identity mají vlastní historii; vyžadují samostatné odborné sloučení.",
        reason="registry_account_history_conflict",
    )
    canonical, retired = (source, target) if source_history else (target, source)
    other = repo.rows("registry_students", person_id=canonical)
    require(
        not other or other[0]["id"] == registry.id,
        "Účet patří jiné matriční identitě.",
        reason="registry_account_already_linked",
    )
    account.person_id = canonical
    repo.add(account)
    registry.person_id = canonical
    for role in repo.rows("school_person_roles", person_id=retired):
        if not repo.rows("school_person_roles", person_id=canonical, role=role["role"]):
            repo.add(
                SchoolPersonRole(
                    person_id=canonical, role=role["role"], created_by=actor.user.id
                )
            )
    identities = repo.table("school_import_identities")
    repo.db.execute(
        update(identities)
        .where(identities.c.person_id == retired)
        .values(person_id=canonical)
    )
    canonical_person = repo.entity(Person, {"id": canonical})
    canonical_person.first_name = registry.first_name
    canonical_person.last_name = registry.last_name
    from bod_core.users.models import utcnow

    canonical_person.updated_at = utcnow()
    repo.add(canonical_person)
    old_person = repo.entity(Person, {"id": retired})
    old_person.redirected_to_id = canonical
    repo.add(old_person)
    current.access.repo.audit(
        actor,
        "registry.person_identity_linked",
        "persons",
        str(canonical),
        after={"account_id": str(account_id), "retired_person_id": str(retired)},
    )
    repo.flush()
    return canonical


SchoolRole = Literal["student", "teacher", "parent", "employee", "contact"]


class PersonRoleRead(DomainRead):
    person_id: UUID
    roles: list[SchoolRole]
    revision: str


class PersonRoleWrite(RevisionCommand):
    roles: list[SchoolRole] = Field(min_length=1, max_length=5)


def role_view(repo: DomainRepository, identity: UUID) -> dict[str, Any]:
    repo.one("persons", id=identity)
    data = {
        "person_id": identity,
        "roles": sorted(
            row["role"] for row in repo.rows("school_person_roles", person_id=identity)
        ),
    }
    return data | {"revision": digest(data)}


def apply_write_roles(
    current: DomainService,
    fresh: AccessContext,
    person_id: UUID,
    payload: PersonRoleWrite,
) -> dict[str, Any]:
    before = role_view(current.repo, person_id)
    if payload.expected_revision != before["revision"]:
        reject(
            "stale_revision",
            "Školní postavení osoby se změnilo.",
            current_revision=before["revision"],
        )
    require(
        len(payload.roles) == len(set(payload.roles)),
        "Postavení je uvedeno vícekrát.",
        reason="person_role_duplicate",
    )
    current.repo.remove_rows("school_person_roles", person_id=person_id)
    for role in payload.roles:
        current.repo.add(
            SchoolPersonRole(person_id=person_id, role=role, created_by=fresh.user.id)
        )
    current.repo.flush()
    after = role_view(current.repo, person_id)
    current.access.repo.audit(
        fresh,
        "school.person_roles_updated",
        "persons",
        str(person_id),
        before=before,
        after=after,
    )
    return PersonRoleRead.model_validate(after).model_dump(mode="json")


def person_changed(repo: DomainRepository, person: dict[str, Any]) -> None:
    from sqlalchemy import update

    registry = repo.table("registry_students")
    repo.db.execute(
        update(registry)
        .where(registry.c.person_id == person["id"])
        .values(first_name=person["first_name"], last_name=person["last_name"])
    )


class SchoolRoleDelta(DomainInput):
    person_id: UUID
    add: list[SchoolRole] = Field(default_factory=list, max_length=5)
    remove: list[SchoolRole] = Field(default_factory=list, max_length=5)


class AccountRoleDelta(DomainInput):
    account_id: UUID
    add: list[RoleCode] = Field(default_factory=list, max_length=20)
    remove: list[RoleCode] = Field(default_factory=list, max_length=20)


class RoleChanges(DomainInput):
    changes: list[SchoolRoleDelta | AccountRoleDelta] = Field(
        min_length=1, max_length=500
    )


class ConfirmRoleChanges(RoleChanges, RevisionCommand):
    pass


class RolePlan(DomainRead):
    preview_revision: str
    confirmation_available: bool
    blocked_row: int | None = None
    reason: str | None = None
    results: list[PersonRoleRead | AccountRoleRead]


def role_changes(
    payload: RoleChanges, actor: AccessContext, session: Session
) -> object:
    school = any(isinstance(row, SchoolRoleDelta) for row in payload.changes)
    accounts = any(isinstance(row, AccountRoleDelta) for row in payload.changes)
    account_permission = (
        "roles.manage"
        if "roles.manage" in actor.permissions
        else "accounts.roles.assign"
    )
    permission = "school.manage" if school else account_permission
    current = service(session, "school_person_roles", SchoolPersonRole, permission)
    repo = current.repo

    def action(fresh: AccessContext) -> dict[str, Any]:
        if accounts:
            current.access.require(fresh, account_permission)

        def plan() -> dict[str, Any]:
            command = payload if isinstance(payload, ConfirmRoleChanges) else None
            results: list[dict[str, Any]] = []
            before: list[dict[str, Any]] = []
            row_number = 0
            seen: set[tuple[str, UUID]] = set()

            def apply() -> None:
                nonlocal row_number
                for row in payload.changes:
                    row_number += 1
                    account = isinstance(row, AccountRoleDelta)
                    target = (
                        ("account", row.account_id)
                        if isinstance(row, AccountRoleDelta)
                        else ("person", row.person_id)
                    )
                    require(
                        target not in seen
                        and bool(row.add or row.remove)
                        and not set(row.add).intersection(row.remove),
                        "Zkontrolujte výběr rolí.",
                        reason="role_change_invalid",
                    )
                    seen.add(target)
                    state = (
                        account_role_view(current, repo.entity(User, {"id": target[1]}))
                        if account
                        else role_view(repo, target[1])
                    )
                    before.append(state)
                    roles = sorted(
                        (
                            set(state["role_codes" if account else "roles"])
                            | set(row.add)
                        )
                        - set(row.remove)
                    )
                    require(
                        len(roles) <= 20 and (account or bool(roles)),
                        "Zkontrolujte počet rolí.",
                        reason="role_count_invalid",
                    )
                    data = {
                        "expected_revision": state["revision"],
                        "command_id": command.command_id if command else UUID(int=0),
                    }
                    if account:
                        result = apply_assign_account_roles(
                            current,
                            fresh,
                            target[1],
                            AccountRoleWrite.model_validate(
                                data | {"role_codes": roles}
                            ),
                        )
                    else:
                        result = apply_write_roles(
                            current,
                            fresh,
                            target[1],
                            PersonRoleWrite.model_validate(data | {"roles": roles}),
                        )
                    results.append(result)

            if command:
                try:
                    apply()
                except AccessError as error:
                    reject(
                        "role_batch_blocked",
                        "Změnu rolí nelze provést.",
                        row=row_number,
                        reason_code=error.reason,
                    )
                error_result = None
            else:
                error_result = preview_validation(repo, apply)
            revision = digest(
                [
                    fresh.user.id,
                    [r.model_dump() for r in payload.changes],
                    before,
                    results,
                ]
            )
            if command and command.expected_revision != revision:
                reject("stale_revision", "Obnovte náhled rolí.")
            return RolePlan.model_validate(
                dict(
                    preview_revision=revision,
                    confirmation_available=error_result is None,
                    blocked_row=row_number if error_result else None,
                    reason=(error_result.reason or "role_batch_blocked")
                    if error_result
                    else None,
                    results=results if error_result is None else [],
                )
            ).model_dump(mode="json")

        if isinstance(payload, ConfirmRoleChanges):
            return execute(repo, fresh, payload, "school.role_changes", None, plan)
        return plan()

    return current.transaction(actor, permission, action)
