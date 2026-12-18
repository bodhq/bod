from datetime import date
from typing import Any, Literal
from uuid import UUID

from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import DomainService, require
from bod_core.domain.workflows import record_revision
from bod_core.operations.schemas import IdempotentCommand
from bod_core.operations.service import digest
from pydantic import Field
from sqlalchemy import exists, func, or_, select


class PreviewInput(DomainInput):
    account_ids: list[UUID] = Field(min_length=1, max_length=100)


class ConfirmInput(IdempotentCommand):
    account_ids: list[UUID] = Field(min_length=1, max_length=100)
    expected_preview_revision: str = Field(pattern=r"^[0-9a-f]{64}$")
    reason: str = Field(min_length=1, max_length=1000)


class Candidate(DomainRead):
    registry_student_id: UUID
    first_name: str
    last_name: str
    linked_user_id: UUID | None
    revision: str


class PreviewEntry(DomainRead):
    account_id: UUID
    first_name: str | None
    last_name: str | None
    status: Literal[
        "ready",
        "inactive",
        "not_student",
        "missing_name",
        "already_linked",
        "historical_identity_conflict",
        "possible_match",
        "duplicate_account_name",
    ]
    existing_registry_student_id: UUID | None
    historical_registry_student_ids: list[UUID]
    candidates: list[Candidate]


class Preview(DomainRead):
    preview_revision: str
    confirmation_available: bool
    name_matching: Literal["suggestion_only"] = "suggestion_only"
    entries: list[PreviewEntry]


class ReconciledStudent(DomainRead):
    account_id: UUID
    registry_student_id: UUID


class Result(DomainRead):
    registry_student_ids: list[UUID]
    students: list[ReconciledStudent]


class StudentAccount(DomainRead):
    account_id: UUID
    username: str
    first_name: str | None
    last_name: str | None
    is_active: bool
    registry_student_id: UUID | None


class SchoolMembership(DomainRead):
    id: UUID
    person_id: UUID
    account_id: UUID | None
    school_year_id: UUID
    target_id: UUID
    target_name: str
    valid_from: date
    valid_to: date | None
    study_field_id: UUID | None = None
    specialization_id: UUID | None = None


class SchoolContext(DomainRead):
    revision: str
    class_enrollments: list[SchoolMembership]
    explicit_group_memberships: list[SchoolMembership]
    derived_class_memberships: list[SchoolMembership]
    derived_class_groups_included: Literal[True] = True
    registry_identity_not_yet_used_for_membership: Literal[False] = False


class RegistryMembershipContext(DomainRead):
    registry_student_id: UUID
    linked_user_id: UUID | None
    revision: str
    class_enrollments: list[SchoolMembership]
    explicit_group_memberships: list[SchoolMembership]
    derived_class_memberships: list[SchoolMembership]


def membership_lists(
    current: DomainService,
    *,
    account_ids: list[UUID],
    registry_student_id: UUID | None = None,
) -> tuple[list[SchoolMembership], list[SchoolMembership], list[SchoolMembership]]:
    accounts = current.repo.table("users")
    person_ids = (
        current.repo.db.execute(
            select(accounts.c.person_id).where(accounts.c.id.in_(account_ids))
        )
        .scalars()
        .all()
    )
    classes = current.repo.table("classes")
    enrollments = current.repo.table("class_enrollments")
    groups = current.repo.table("teaching_groups")
    memberships = current.repo.table("teaching_group_memberships")
    years = current.repo.table("school_years")
    class_condition = (
        enrollments.c.registry_student_id == registry_student_id
        if registry_student_id is not None
        else enrollments.c.student_id.in_(person_ids)
    )
    group_condition = (
        memberships.c.registry_student_id == registry_student_id
        if registry_student_id is not None
        else memberships.c.student_id.in_(person_ids)
    )
    class_rows = current.repo.db.execute(
        select(
            enrollments.c.id,
            enrollments.c.student_id.label("person_id"),
            accounts.c.id.label("account_id"),
            classes.c.school_year_id,
            classes.c.id.label("target_id"),
            classes.c.name.label("target_name"),
            enrollments.c.valid_from,
            enrollments.c.valid_to,
            enrollments.c.study_field_id,
            enrollments.c.specialization_id,
        )
        .join(classes, enrollments.c.class_id == classes.c.id)
        .outerjoin(accounts, accounts.c.person_id == enrollments.c.student_id)
        .where(class_condition)
        .order_by(enrollments.c.student_id, enrollments.c.valid_from, enrollments.c.id)
    ).mappings()
    class_list = [SchoolMembership.model_validate(dict(row)) for row in class_rows]
    group_rows = current.repo.db.execute(
        select(
            memberships.c.id,
            memberships.c.student_id.label("person_id"),
            accounts.c.id.label("account_id"),
            groups.c.school_year_id,
            groups.c.id.label("target_id"),
            groups.c.name.label("target_name"),
            memberships.c.valid_from,
            memberships.c.valid_to,
        )
        .join(groups, memberships.c.group_id == groups.c.id)
        .outerjoin(accounts, accounts.c.person_id == memberships.c.student_id)
        .where(group_condition)
        .order_by(memberships.c.student_id, memberships.c.valid_from, memberships.c.id)
    ).mappings()
    group_list = [SchoolMembership.model_validate(dict(row)) for row in group_rows]
    derived_rows = current.repo.db.execute(
        select(
            enrollments.c.id,
            enrollments.c.student_id.label("person_id"),
            accounts.c.id.label("account_id"),
            groups.c.school_year_id,
            groups.c.id.label("target_id"),
            groups.c.name.label("target_name"),
            enrollments.c.study_field_id,
            enrollments.c.specialization_id,
            func.greatest(enrollments.c.valid_from, years.c.starts_on).label(
                "valid_from"
            ),
            func.least(
                func.coalesce(enrollments.c.valid_to, years.c.ends_on),
                years.c.ends_on,
            ).label("valid_to"),
        )
        .select_from(enrollments)
        .outerjoin(accounts, accounts.c.person_id == enrollments.c.student_id)
        .join(groups, groups.c.source_class_id == enrollments.c.class_id)
        .join(years, years.c.id == groups.c.school_year_id)
        .where(
            class_condition,
            groups.c.membership_mode == "class_enrollment",
            enrollments.c.valid_from < years.c.ends_on,
            or_(
                enrollments.c.valid_to.is_(None),
                enrollments.c.valid_to > years.c.starts_on,
            ),
        )
        .order_by(
            enrollments.c.student_id,
            enrollments.c.valid_from,
            enrollments.c.id,
            groups.c.id,
        )
    ).mappings()
    derived_list = [SchoolMembership.model_validate(dict(row)) for row in derived_rows]
    return class_list, group_list, derived_list


def name_key(first: str | None, last: str | None) -> tuple[str, str] | None:
    if not first or not last or not first.strip() or not last.strip():
        return None
    return " ".join(first.split()).casefold(), " ".join(last.split()).casefold()


def calculate_preview(current: DomainService, account_ids: list[UUID]) -> Preview:
    require(
        len(account_ids) == len(set(account_ids)),
        "Účet smí být v náhledu pouze jednou.",
        reason="registry_duplicate_account",
    )
    users = current.repo.table("users")
    registry = current.repo.table("registry_students")
    roles = current.repo.table("user_roles")
    accounts = {
        row["id"]: dict(row)
        for row in current.repo.db.execute(
            select(
                users.c.id,
                users.c.person_id,
                users.c.first_name,
                users.c.last_name,
                users.c.is_active,
            ).where(users.c.id.in_(account_ids))
        ).mappings()
    }
    account_by_person = {row["person_id"]: row["id"] for row in accounts.values()}
    role_contexts = {
        row["role_code"]: current.access.repo.role_context(row["role_code"])
        for row in current.repo.db.execute(
            select(roles.c.role_code).distinct()
        ).mappings()
    }
    student_role_codes = [
        code for code, context in role_contexts.items() if context == "student"
    ]
    student_ids = {
        row["user_id"]
        for row in current.repo.db.execute(
            select(roles.c.user_id, roles.c.role_code).where(
                roles.c.user_id.in_(account_ids),
                roles.c.role_code.in_(student_role_codes),
            )
        ).mappings()
    }
    require(
        set(account_ids) <= set(accounts),
        "Některý účet neexistuje.",
        reason="registry_account_not_found",
    )
    candidates_by_name: dict[tuple[str, str], list[dict[str, Any]]] = {}
    conflicting: set[UUID] = set()
    linked: dict[UUID, UUID] = {}
    wanted_names = {
        key
        for row in accounts.values()
        if (key := name_key(row["first_name"], row["last_name"])) is not None
    }
    for row in current.repo.db.execute(
        select(registry).execution_options(yield_per=500)
    ).mappings():
        key = name_key(row["first_name"], row["last_name"])
        if key is not None and key in wanted_names:
            candidates_by_name.setdefault(key, []).append(dict(row))
        uid = row["linked_user_id"]
        actual = account_by_person.get(row["person_id"])
        if uid is not None and uid != actual:
            conflicting.add(uid)
            if actual:
                conflicting.add(actual)
        if row["person_id"] in account_by_person:
            linked[account_by_person[row["person_id"]]] = row["id"]
    accounts_by_name: dict[tuple[str, str], set[UUID]] = {}
    for row in current.repo.db.execute(
        select(users.c.id, users.c.first_name, users.c.last_name)
        .where(
            users.c.is_active.is_(True),
            exists(
                select(1).where(
                    roles.c.user_id == users.c.id,
                    roles.c.role_code.in_(student_role_codes),
                )
            ),
        )
        .execution_options(yield_per=500)
    ).mappings():
        key = name_key(row["first_name"], row["last_name"])
        if key is not None and key in wanted_names:
            accounts_by_name.setdefault(key, set()).add(row["id"])
    historical: dict[UUID, set[UUID]] = {}
    for table in ("class_enrollments", "teaching_group_memberships"):
        membership = current.repo.table(table)
        for row in current.repo.db.execute(
            select(membership.c.student_id, membership.c.registry_student_id).where(
                membership.c.student_id.in_(account_by_person),
                membership.c.registry_student_id.is_not(None),
            )
        ).mappings():
            historical.setdefault(account_by_person[row["student_id"]], set()).add(
                row["registry_student_id"]
            )
    output = []
    for account_id in account_ids:
        user = accounts[account_id]
        key = name_key(user["first_name"], user["last_name"])
        possible = (
            sorted(candidates_by_name.get(key, []), key=lambda row: str(row["id"]))
            if key
            else []
        )
        status: Literal[
            "ready",
            "inactive",
            "not_student",
            "missing_name",
            "already_linked",
            "historical_identity_conflict",
            "possible_match",
            "duplicate_account_name",
        ] = "ready"
        if not user["is_active"]:
            status = "inactive"
        elif account_id not in student_ids:
            status = "not_student"
        elif key is None:
            status = "missing_name"
        elif account_id in conflicting:
            status = "historical_identity_conflict"
        elif account_id in linked:
            status = "already_linked"
        elif historical.get(account_id):
            status = "historical_identity_conflict"
        elif possible:
            status = "possible_match"
        elif len(accounts_by_name.get(key, set())) > 1:
            status = "duplicate_account_name"
        output.append(
            PreviewEntry(
                account_id=account_id,
                first_name=user["first_name"],
                last_name=user["last_name"],
                status=status,
                existing_registry_student_id=linked.get(account_id),
                historical_registry_student_ids=sorted(
                    historical.get(account_id, set()), key=str
                ),
                candidates=[
                    Candidate(
                        registry_student_id=row["id"],
                        first_name=row["first_name"],
                        last_name=row["last_name"],
                        linked_user_id=row["linked_user_id"],
                        revision=record_revision(row),
                    )
                    for row in possible
                ],
            )
        )
    revision = digest([entry.model_dump(mode="json") for entry in output])
    return Preview(
        preview_revision=revision,
        confirmation_available=all(entry.status == "ready" for entry in output),
        entries=output,
    )
