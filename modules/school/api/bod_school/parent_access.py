from datetime import date, datetime, timedelta
from typing import Any, Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import require
from bod_core.domain.workflows import record_revision
from bod_core.operations.configuration import configuration
from bod_core.operations.schemas import RevisionCommand
from bod_core.operations.service import digest, execute, preview_validation, reject
from bod_core.users.models import utcnow
from pydantic import Field
from sqlalchemy import and_, exists, not_, or_, select, true
from sqlalchemy.sql.elements import ColumnElement
from sqlmodel import Session

from .models import ParentStudents
from .resources import RESOURCES
from .service import SchoolDomainService

Purpose = Literal["read", "request_excuse"]


def school_today(repo: DomainRepository) -> date:
    return utcnow().astimezone(ZoneInfo(configuration(repo)["timezone"])).date()


class ParentAccessSnapshot:
    def __init__(self, repo: DomainRepository, parent_id: UUID) -> None:
        self.today = school_today(repo)
        self.links = {
            r["student_id"] for r in repo.rows("parent_students", parent_id=parent_id)
        }
        table = repo.table("student_access_contexts")
        self.contexts = {
            r["student_id"]: dict(r)
            for r in repo.db.execute(
                select(table).where(table.c.student_id.in_(self.links))
            ).mappings()
        }

        self.grants = repo.rows("parent_access_grants", parent_id=parent_id)

    def students(
        self,
        *,
        day: date | None = None,
        school_year_id: UUID | None = None,
        purpose: Purpose = "read",
    ) -> set[UUID]:
        return {
            grant["student_id"]
            for grant in self.valid_grants(
                day=day, school_year_id=school_year_id, purpose=purpose
            )
        }

    def valid_grants(
        self, *, day: date | None, school_year_id: UUID | None, purpose: Purpose
    ) -> list[dict[str, Any]]:
        result = []
        for grant in self.grants:
            student = grant["student_id"]
            adulthood = self.contexts.get(student, {}).get("adulthood_on")
            if (
                student not in self.links
                or grant["revoked_at"] is not None
                or not grant["access_from"] <= self.today
                or grant["access_until"] is not None
                and self.today >= grant["access_until"]
                or adulthood is not None
                and self.today >= adulthood
                and not grant["adult_consent"]
                or not grant["can_read" if purpose == "read" else "can_request_excuse"]
                or school_year_id is not None
                and grant["school_year_id"] not in {None, school_year_id}
            ):
                continue
            if day is not None:
                if grant["record_from"] is not None and day < grant["record_from"]:
                    continue
                if grant["record_to"] is not None and day >= grant["record_to"]:
                    continue
                if grant["school_year_id"] is not None and school_year_id is None:
                    continue
            result.append(grant)
        return result

    def students_for_interval(
        self,
        repo: DomainRepository,
        date_from: date,
        date_to: date,
        purpose: Purpose,
    ) -> set[UUID]:
        require(
            date_from < date_to <= date_from + timedelta(days=366),
            "Období musí mít jeden den až jeden rok.",
            reason="parent_access_interval_invalid",
        )
        years = repo.rows("school_years")
        result: set[UUID] | None = None
        day = date_from
        while day < date_to:
            year = next(
                (y["id"] for y in years if y["starts_on"] <= day < y["ends_on"]), None
            )
            allowed = self.students(day=day, school_year_id=year, purpose=purpose)
            result = allowed if result is None else result & allowed
            day += timedelta(days=1)
        return result or set()


def student_scope(
    repo: DomainRepository,
    actor: AccessContext,
    student: Any,
    day: Any,
    year: Any = None,
    purpose: Purpose = "read",
) -> ColumnElement[bool]:
    if actor.context_type == "student":
        return student == actor.person_id  # type: ignore[no-any-return]
    if actor.context_type != "parent":
        return not_(true())
    return parent_student_scope(repo, actor.person_id, student, day, year, purpose)


def parent_student_scope(
    repo: DomainRepository,
    parent: Any,
    student: Any,
    day: Any,
    year: Any = None,
    purpose: Purpose = "read",
) -> ColumnElement[bool]:
    """Apply the same record window to one parent or a query of recipients."""
    grants, links, contexts = (
        repo.table(n)
        for n in ("parent_access_grants", "parent_students", "student_access_contexts")
    )
    today = school_today(repo)
    age_allows = or_(
        grants.c.adult_consent.is_(True),
        not_(
            exists(
                select(1).where(
                    contexts.c.student_id == student,
                    contexts.c.adulthood_on.is_not(None),
                    contexts.c.adulthood_on <= today,
                )
            ).correlate_except(contexts)
        ),
    )
    year_allows = (
        grants.c.school_year_id.is_(None)
        if year is None
        else or_(grants.c.school_year_id.is_(None), grants.c.school_year_id == year)
    )
    return and_(
        exists(
            select(1)
            .where(links.c.parent_id == parent, links.c.student_id == student)
            .correlate_except(links)
        ),
        exists(
            select(1)
            .where(
                grants.c.parent_id == parent,
                grants.c.student_id == student,
                grants.c.revoked_at.is_(None),
                grants.c.access_from <= today,
                or_(grants.c.access_until.is_(None), today < grants.c.access_until),
                or_(grants.c.record_from.is_(None), grants.c.record_from <= day),
                or_(grants.c.record_to.is_(None), day < grants.c.record_to),
                grants.c.can_read.is_(True)
                if purpose == "read"
                else grants.c.can_request_excuse.is_(True),
                year_allows,
                age_allows,
            )
            .correlate_except(grants)
        ),
    )


def grant_revision(
    current: SchoolDomainService, parent_id: UUID, student_id: UUID
) -> str:
    return digest(
        {
            "link": current.repo.one(
                "parent_students", parent_id=parent_id, student_id=student_id
            ),
            "grants": sorted(
                current.repo.rows(
                    "parent_access_grants", parent_id=parent_id, student_id=student_id
                ),
                key=lambda r: str(r["id"]),
            ),
            "student_context": current.repo.rows(
                "student_access_contexts", student_id=student_id
            ),
        }
    )


def view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {
        "revision": record_revision(row),
        "review_required": bool(row.get("legacy") and not row.get("revoked_at")),
    }


def validate_grant(repo: DomainRepository, data: Any, field_prefix: str = "") -> None:
    def check(condition: bool, message: str, field: str) -> None:
        require(
            condition,
            message,
            reason="parent_grant_invalid",
            context={"field": field_prefix + field},
        )

    check(bool(data.source.strip()), "Uveď podklad oprávnění.", "source")
    check(
        not data.can_request_excuse or data.can_read,
        "Podání omluvenek vyžaduje čtení.",
        "can_request_excuse",
    )
    check(
        data.can_read or data.can_request_excuse,
        "Pověření musí povolovat alespoň jeden úkon.",
        "can_read",
    )
    check(
        data.access_until is None or data.access_from < data.access_until,
        "Neplatné období přístupu.",
        "access_until",
    )
    check(
        data.record_from is None
        or data.record_to is None
        or data.record_from < data.record_to,
        "Neplatné období záznamů.",
        "record_to",
    )
    if data.school_year_id:
        year = repo.one("school_years", id=data.school_year_id)
        check(
            data.record_from is None
            or year["starts_on"] <= data.record_from < year["ends_on"],
            "Počátek záznamů je mimo školní rok.",
            "record_from",
        )
        check(
            data.record_to is None
            or year["starts_on"] < data.record_to <= year["ends_on"],
            "Konec záznamů je mimo školní rok.",
            "record_to",
        )


class FamilyLinkChange(DomainInput):
    parent_id: UUID
    student_id: UUID
    operation: Literal["link", "unlink"]


class FamilyLinks(DomainInput):
    changes: list[FamilyLinkChange] = Field(min_length=1, max_length=500)


class ConfirmFamilyLinks(FamilyLinks, RevisionCommand):
    pass


class FamilyImpact(DomainRead):
    parent_id: UUID
    student_id: UUID
    revoked_grants: int
    retained_grants: int
    review_required: bool
    created_grants: Literal[0] = 0


class FamilyPlan(DomainRead):
    impacts: list[FamilyImpact]
    preview_revision: str
    confirmation_available: bool
    blocked_row: int | None = None
    reason: str | None = None
    changes: list[FamilyLinkChange]
    revoked_grants: int


def change_family_links(
    payload: FamilyLinks, actor: AccessContext, session: Session
) -> object:
    current = SchoolDomainService(
        session, next(item for item in RESOURCES if item.name == "parent_students")
    )
    repo = current.repo

    def action(fresh: AccessContext) -> dict[str, Any]:
        def plan() -> dict[str, Any]:
            impacts = []
            changed = []
            evidence: list[Any] = []
            revoked = 0
            seen: set[tuple[UUID, UUID]] = set()
            for item in payload.changes:
                pair = (item.parent_id, item.student_id)
                require(
                    pair not in seen,
                    "Vazba je uvedená vícekrát.",
                    reason="family_link_duplicate",
                    context={"row": len(evidence) + 1},
                )
                seen.add(pair)
                key = item.model_dump(exclude={"operation"})
                links = repo.rows("parent_students", **key)
                grants = sorted(
                    repo.rows("parent_access_grants", **key),
                    key=lambda grant: grant["id"],
                )
                active = [g for g in grants if g["revoked_at"] is None]
                remove = bool(links) and item.operation == "unlink"
                impacts.append(
                    FamilyImpact(
                        **key,
                        revoked_grants=len(active) if remove else 0,
                        retained_grants=0 if remove else len(active),
                        review_required=any(g["legacy"] for g in active),
                    )
                )
                evidence.append([item.model_dump(), links, grants])
                if bool(links) != (item.operation == "link"):
                    changed.append(item)
                    if links:
                        revoked += sum(grant["revoked_at"] is None for grant in grants)
            revision = digest([fresh.user.id, evidence])
            row_number = 0

            def apply() -> None:
                nonlocal row_number
                for item in changed:
                    row_number = payload.changes.index(item) + 1
                    key = item.model_dump(exclude={"operation"})
                    if item.operation == "link":
                        current.validate(key, None, fresh)
                        entity = ParentStudents.model_validate(key)
                        repo.add(entity)
                        repo.flush()
                        current.after_write(key, None, fresh)
                        current.audit(fresh, entity, "created", None)
                    else:
                        entity = repo.entity(ParentStudents, key)
                        current.validate_delete(key, fresh)
                        current.audit(fresh, entity, "deleted", key)
                        repo.remove(entity)
                        repo.flush()
                        current.after_write(None, key, fresh)

            if isinstance(payload, ConfirmFamilyLinks):
                if payload.expected_revision != revision:
                    reject("stale_revision", "Obnovte náhled vazeb.")
                apply()
                error = None
            else:
                error = preview_validation(repo, apply)
            return FamilyPlan(
                preview_revision=revision,
                confirmation_available=error is None,
                blocked_row=row_number if error else None,
                reason=(error.reason or "family_link_invalid") if error else None,
                changes=changed,
                revoked_grants=revoked,
                impacts=impacts,
            ).model_dump(mode="json")

        if isinstance(payload, ConfirmFamilyLinks):
            return execute(repo, fresh, payload, "school.family_links", None, plan)
        return plan()

    return current.transaction(actor, "school.manage", action)


class ParentAccessContextRead(DomainRead):
    parent_id: UUID
    student_id: UUID
    revision: str
    adulthood_known: bool
    unrevoked_grant_count: int
    legacy_grant_count: int


class AccessGrantCreate(RevisionCommand):
    parent_id: UUID
    student_id: UUID
    school_year_id: UUID | None = None
    relationship: Literal["parent", "legal_guardian", "authorized_contact"]
    access_from: date
    access_until: date | None = None
    record_from: date | None = None
    record_to: date | None = None
    can_read: bool = True
    can_request_excuse: bool = False
    adult_consent: bool = False
    source: str = Field(min_length=1, max_length=1000)
    replace_existing: bool = True


class AccessGrantRead(DomainRead):
    id: UUID
    parent_id: UUID
    student_id: UUID
    school_year_id: UUID | None
    relationship: str
    access_from: date
    access_until: date | None
    record_from: date | None
    record_to: date | None
    can_read: bool
    can_request_excuse: bool
    adult_consent: bool
    source: str
    review_required: bool = False
    legacy: bool
    created_by: UUID | None
    created_at: datetime
    revoked_by: UUID | None
    revoked_at: datetime | None
    revocation_reason: str | None
    revision: str


class RevokeGrant(RevisionCommand):
    reason: str = Field(min_length=1, max_length=1000)


class StudentAccessWrite(RevisionCommand):
    adulthood_on: date | None
    source: str = Field(min_length=1, max_length=1000)


class StudentAccessRead(DomainRead):
    student_id: UUID
    adulthood_on: date | None = None
    source: str | None = None
    revision: str
