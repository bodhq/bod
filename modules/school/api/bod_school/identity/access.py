from dataclasses import dataclass
from datetime import date
from typing import Any, cast
from uuid import UUID

from bod_core.access.repository import AccessError
from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import DomainService

from ..models import IdentityRequest
from ..parent_access import school_today
from ..people import identity_conflict
from .schemas import FieldName

FIELDS: tuple[FieldName, ...] = ("national_id", "legal_name")
VERIFY = "school.identity.verify"
REVEAL = "school.identity.reveal"
SELF = "profile.self.read"


@dataclass(frozen=True)
class Rights:
    check: bool
    propose: bool
    version: UUID | None = None


def grant_active(repo: DomainRepository, grant: dict[str, Any], today: date) -> bool:
    if (
        grant["legacy"]
        or grant["revoked_at"]
        or grant["relationship"] not in {"legal_guardian", "authorized_contact"}
    ):
        return False
    if not repo.rows(
        "parent_students", parent_id=grant["parent_id"], student_id=grant["student_id"]
    ):
        return False
    if grant["school_year_id"]:
        year = repo.one("school_years", id=grant["school_year_id"])
        if not year["starts_on"] <= today < year["ends_on"]:
            return False
    return all(
        (not grant[start] or grant[start] <= today)
        and (not grant[end] or today < grant[end])
        for start, end in (
            ("access_from", "access_until"),
            ("record_from", "record_to"),
        )
    )


def rights(
    repo: DomainRepository,
    student: dict[str, Any],
    field: FieldName,
    person: UUID,
    role: str | None,
) -> Rights | None:
    child = student["person_id"]
    if (
        (not student["linked_user_id"] and repo.rows("users", person_id=child))
        or identity_conflict(repo, child)
        or identity_conflict(repo, person)
    ):
        return None
    contexts = repo.rows("student_access_contexts", student_id=child)
    majority = contexts[0]["adulthood_on"] if contexts else None
    if not majority:
        return None
    today = school_today(repo)
    if child == person and role == "student":
        return Rights(today >= majority, today >= majority)
    if role != "parent" or child == person or today >= majority:
        return None
    verified = []
    for grant in repo.rows("parent_access_grants", student_id=child, parent_id=person):
        if not grant_active(repo, grant, today):
            continue
        for scope in repo.rows(
            "school_identity_authorities", grant_id=grant["id"], field=field
        ):
            if today < scope["valid_until"]:
                verified.append(Rights(True, scope["can_propose"], scope["version"]))
    return verified[0] if len(verified) == 1 else None


def family_record(repo: DomainRepository, sid: UUID) -> dict[str, Any]:
    rows = repo.rows("registry_students", id=sid)
    if not rows:
        raise AccessError(
            "forbidden", "Obraťte se na školu.", reason="identity_contact_school"
        )
    return rows[0]


def allowed(
    repo: DomainRepository,
    student: dict[str, Any],
    field: FieldName,
    actor: AccessContext,
) -> Rights:
    access = rights(repo, student, field, actor.person_id, actor.active_role_code)
    if access is None:
        raise AccessError(
            "forbidden", "Obraťte se na školu.", reason="identity_contact_school"
        )
    return access


def still_allowed(current: DomainService, item: IdentityRequest) -> bool:
    repo = current.repo
    user = repo.one("users", id=item.applicant_id)
    if not user["is_active"] or user["person_id"] != item.applicant_person_id:
        return False
    role = "parent" if item.authority_version else "student"
    if role not in current.access.repo.role_codes(
        item.applicant_id
    ) or SELF not in current.access.repo.permission_codes(role):
        return False
    student = repo.one("registry_students", id=item.student_id)
    access = rights(
        repo, student, cast(FieldName, item.field), item.applicant_person_id, role
    )
    return bool(
        access
        and access.version == item.authority_version
        and (not item.encrypted_proposal or access.propose)
    )
