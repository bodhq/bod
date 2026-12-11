from datetime import date, datetime
from typing import Any, Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.repository import DomainRepository
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainRead
from bod_core.domain.services import require
from bod_core.domain.workflows import audit, check_revision, record_revision
from bod_core.operations.configuration import configuration
from bod_core.operations.service import RevisionCommand, digest, execute, reject
from bod_core.users.models import utcnow
from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import and_, exists, not_, or_, select, true
from sqlalchemy.sql.elements import ColumnElement

from .domain_service import SchoolDomainService
from .models import ParentAccessGrants, StudentAccessContexts
from .resources import RESOURCES

Purpose = Literal["read", "request_excuse"]
router = APIRouter(
    prefix="/school",
    tags=["parent access"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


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
        result = set()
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
            result.add(student)
        return result


def student_scope(
    repo: DomainRepository,
    actor: AccessContext,
    student: Any,
    day: Any,
    year: Any = None,
    purpose: Purpose = "read",
) -> ColumnElement[bool]:
    if actor.context_type == "student":
        return student == actor.user.id  # type: ignore[no-any-return]
    if actor.context_type != "parent":
        return not_(true())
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
            .where(links.c.parent_id == actor.user.id, links.c.student_id == student)
            .correlate_except(links)
        ),
        exists(
            select(1)
            .where(
                grants.c.parent_id == actor.user.id,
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


class ParentAccessContextRead(DomainRead):
    parent_id: UUID
    student_id: UUID
    revision: str
    adulthood_known: bool
    unrevoked_grant_count: int
    legacy_grant_count: int


@router.get(
    "/parent-access-grants/context/{parent_id}/{student_id}",
    response_model=ParentAccessContextRead,
)
def access_context(
    parent_id: UUID, student_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def read(_fresh: AccessContext) -> ParentAccessContextRead:
        revision = grant_revision(current, parent_id, student_id)
        rows = current.repo.rows(
            "parent_access_grants", parent_id=parent_id, student_id=student_id
        )
        contexts = current.repo.rows("student_access_contexts", student_id=student_id)
        return ParentAccessContextRead(
            parent_id=parent_id,
            student_id=student_id,
            revision=revision,
            adulthood_known=bool(contexts and contexts[0]["adulthood_on"] is not None),
            unrevoked_grant_count=sum(r["revoked_at"] is None for r in rows),
            legacy_grant_count=sum(
                r["legacy"] and r["revoked_at"] is None for r in rows
            ),
        )

    return current.transaction(actor, "school.manage", read)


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
    legacy: bool
    created_by: UUID | None
    created_at: datetime
    revoked_by: UUID | None
    revoked_at: datetime | None
    revocation_reason: str | None
    revision: str


def view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {"revision": record_revision(row)}


@router.get("/parent-access-grants", response_model=list[AccessGrantRead])
def listing(
    actor: CurrentContextDep,
    session: SessionDep,
    parent_id: UUID | None = None,
    student_id: UUID | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def read(_fresh: AccessContext) -> object:
        filters = {
            k: v
            for k, v in {"parent_id": parent_id, "student_id": student_id}.items()
            if v is not None
        }
        return [
            view(r)
            for r in sorted(
                current.repo.rows("parent_access_grants", **filters),
                key=lambda r: (r["created_at"], str(r["id"])),
                reverse=True,
            )[offset : offset + limit]
        ]

    return current.transaction(actor, "school.manage", read)


@router.post("/parent-access-grants", response_model=AccessGrantRead, status_code=201)
def create(
    payload: AccessGrantCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            current.user_role(payload.parent_id, "parent")
            current.user_role(payload.student_id, "student")
            require(
                payload.parent_id != payload.student_id, "Rodič a žák se musí lišit."
            )
            current_revision = grant_revision(
                current, payload.parent_id, payload.student_id
            )
            if payload.expected_revision != current_revision:
                reject(
                    "stale_revision",
                    "Pověření se mezitím změnila. Načti aktuální kontext.",
                    expected_revision=payload.expected_revision,
                    current_revision=current_revision,
                )
            require(
                bool(payload.source.strip()),
                "Uveď podklad oprávnění a případného souhlasu zletilého žáka.",
            )
            require(
                not payload.can_request_excuse or payload.can_read,
                "Podání omluvenek vyžaduje také čtení dotčených záznamů.",
            )
            require(
                payload.can_read or payload.can_request_excuse,
                "Pověření musí povolovat alespoň jeden úkon.",
            )
            require(
                payload.access_until is None
                or payload.access_from < payload.access_until,
                "Neplatné období přístupu.",
            )
            require(
                payload.record_from is None
                or payload.record_to is None
                or payload.record_from < payload.record_to,
                "Neplatné období záznamů.",
            )
            if payload.school_year_id:
                year = current.repo.one("school_years", id=payload.school_year_id)
                require(
                    payload.record_from is None
                    or year["starts_on"] <= payload.record_from < year["ends_on"],
                    "Počátek záznamů je mimo školní rok.",
                )
                require(
                    payload.record_to is None
                    or year["starts_on"] < payload.record_to <= year["ends_on"],
                    "Konec záznamů je mimo školní rok.",
                )
            if payload.replace_existing:
                for row in current.repo.rows(
                    "parent_access_grants",
                    parent_id=payload.parent_id,
                    student_id=payload.student_id,
                ):
                    if row["revoked_at"] is None:
                        old = current.repo.entity(ParentAccessGrants, {"id": row["id"]})
                        old.revoked_at, old.revoked_by = utcnow(), fresh.user.id
                        old.revocation_reason = "replaced_by_explicit_grant"
                        current.repo.add(old)
                        audit(current, fresh, "school.parent_access_revoked", old, row)
            entity = ParentAccessGrants(
                **payload.model_dump(
                    exclude={"command_id", "expected_revision", "replace_existing"}
                ),
                created_by=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "school.parent_access_granted", entity)
            return view(entity.model_dump())

        return execute(
            current.repo,
            fresh,
            payload,
            "school.parent_access_grant",
            payload.student_id,
            apply,
        )

    return current.transaction(actor, "school.manage", action)


class RevokeGrant(RevisionCommand):
    reason: str = Field(min_length=1, max_length=1000)


@router.post("/parent-access-grants/{grant_id}/revoke", response_model=AccessGrantRead)
def revoke(
    grant_id: UUID, payload: RevokeGrant, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            entity = current.repo.entity(ParentAccessGrants, {"id": grant_id})
            before = entity.model_dump()
            check_revision(payload, before)
            require(entity.revoked_at is None, "Pověření je již odvolané.")
            entity.revoked_at, entity.revoked_by = utcnow(), fresh.user.id
            entity.revocation_reason = payload.reason
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "school.parent_access_revoked", entity, before)
            return view(entity.model_dump())

        return execute(
            current.repo, fresh, payload, "school.parent_access_revoke", grant_id, apply
        )

    return current.transaction(actor, "school.manage", action)


class StudentAccessWrite(RevisionCommand):
    adulthood_on: date | None
    source: str = Field(min_length=1, max_length=1000)


class StudentAccessRead(DomainRead):
    student_id: UUID
    adulthood_on: date | None = None
    source: str | None = None
    revision: str


@router.get("/student-access-contexts/{student_id}", response_model=StudentAccessRead)
def context(student_id: UUID, actor: CurrentContextDep, session: SessionDep) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def read(_fresh: AccessContext) -> object:
        current.repo.one("users", id=student_id)
        rows = current.repo.rows("student_access_contexts", student_id=student_id)
        return view(rows[0] if rows else {"student_id": student_id})

    return current.transaction(actor, "school.manage", read)


@router.put("/student-access-contexts/{student_id}", response_model=StudentAccessRead)
def configure(
    student_id: UUID,
    payload: StudentAccessWrite,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            current.user_role(student_id, "student")
            rows = current.repo.rows("student_access_contexts", student_id=student_id)
            check_revision(payload, rows[0] if rows else {"student_id": student_id})
            require(bool(payload.source.strip()), "Uveď zdroj ověření zletilosti.")
            entity = (
                current.repo.entity(StudentAccessContexts, {"student_id": student_id})
                if rows
                else StudentAccessContexts(
                    student_id=student_id,
                    source=payload.source,
                    updated_by=fresh.user.id,
                )
            )
            entity.adulthood_on, entity.source = payload.adulthood_on, payload.source
            entity.updated_by, entity.updated_at = fresh.user.id, utcnow()
            current.repo.add(entity)
            current.repo.flush()
            audit(
                current,
                fresh,
                "school.student_access_context_updated",
                entity,
                rows[0] if rows else None,
            )
            return view(entity.model_dump())

        return execute(
            current.repo,
            fresh,
            payload,
            "school.student_access_context",
            student_id,
            apply,
        )

    return current.transaction(actor, "school.manage", action)
