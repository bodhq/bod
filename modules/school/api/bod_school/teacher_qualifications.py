from datetime import date, datetime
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
from bod_core.domain.workflows import audit, check_revision, record_revision
from bod_core.operations.service import RevisionCommand, execute
from bod_core.users.models import utcnow
from fastapi import APIRouter, Depends, Query
from pydantic import Field

from .domain_service import SchoolDomainService
from .models import TeacherSubjectQualifications
from .resources import RESOURCES

router = APIRouter(
    prefix="/school/teacher-qualifications",
    tags=["teacher qualifications"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class QualificationWrite(RevisionCommand):
    status: Literal["qualified", "not_qualified"]
    valid_from: date
    valid_to: date | None = None
    source: str = Field(min_length=1, max_length=1000)


class QualificationRead(DomainRead):
    teacher_id: UUID
    subject_id: UUID
    status: Literal["qualified", "not_qualified", "unknown"]
    valid_from: date | None = None
    valid_to: date | None = None
    source: str | None = None
    updated_at: datetime | None = None
    updated_by: UUID | None = None
    revision: str


def view(
    current: SchoolDomainService, teacher_id: UUID, subject_id: UUID
) -> dict[str, Any]:
    rows = current.repo.rows(
        "teacher_subject_qualifications", teacher_id=teacher_id, subject_id=subject_id
    )
    row = rows[0] if rows else {"teacher_id": teacher_id, "subject_id": subject_id}
    return row | {
        "status": row.get("status", "unknown"),
        "revision": record_revision(row),
    }


@router.get("", response_model=list[QualificationRead])
def listing(
    actor: CurrentContextDep,
    session: SessionDep,
    teacher_id: UUID | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def read(_fresh: AccessContext) -> object:
        rows = current.repo.rows(
            "teacher_subject_qualifications",
            **({"teacher_id": teacher_id} if teacher_id else {}),
        )
        return [
            r | {"revision": record_revision(r)}
            for r in sorted(
                rows, key=lambda r: (str(r["teacher_id"]), str(r["subject_id"]))
            )[offset : offset + limit]
        ]

    return current.transaction(actor, "school.manage", read)


@router.get("/{teacher_id}/{subject_id}", response_model=QualificationRead)
def detail(
    teacher_id: UUID, subject_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def read(_fresh: AccessContext) -> object:
        current.repo.one("users", id=teacher_id)
        current.repo.one("subjects", id=subject_id)
        return view(current, teacher_id, subject_id)

    return current.transaction(actor, "school.manage", read)


@router.put("/{teacher_id}/{subject_id}", response_model=QualificationRead)
def save(
    teacher_id: UUID,
    subject_id: UUID,
    payload: QualificationWrite,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])
    key = {"teacher_id": teacher_id, "subject_id": subject_id}

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            require(
                payload.valid_to is None or payload.valid_from < payload.valid_to,
                "Neplatná platnost údaje.",
            )
            require(bool(payload.source.strip()), "Uveď zdroj ověření odbornosti.")
            current.user_role(teacher_id, "teacher")
            current.repo.one("subjects", id=subject_id)
            rows = current.repo.rows("teacher_subject_qualifications", **key)
            check_revision(payload, rows[0] if rows else key)
            data = payload.model_dump(exclude={"command_id", "expected_revision"})
            entity = (
                current.repo.entity(TeacherSubjectQualifications, key)
                if rows
                else TeacherSubjectQualifications(
                    **key, **data, updated_by=fresh.user.id
                )
            )
            for name, value in data.items():
                setattr(entity, name, value)
            entity.updated_by, entity.updated_at = fresh.user.id, utcnow()
            current.repo.add(entity)
            current.repo.flush()
            audit(
                current,
                fresh,
                "school.teacher_qualification_updated",
                entity,
                rows[0] if rows else None,
            )
            return view(current, teacher_id, subject_id)

        return execute(
            current.repo, fresh, payload, "school.teacher_qualification", key, apply
        )

    return current.transaction(actor, "school.manage", action)


@router.post("/{teacher_id}/{subject_id}/remove", response_model=QualificationRead)
def remove(
    teacher_id: UUID,
    subject_id: UUID,
    payload: RevisionCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])
    key = {"teacher_id": teacher_id, "subject_id": subject_id}

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            entity = current.repo.entity(TeacherSubjectQualifications, key)
            check_revision(payload, entity.model_dump())
            audit(
                current,
                fresh,
                "school.teacher_qualification_removed",
                entity,
                entity.model_dump(),
            )
            current.repo.remove(entity)
            current.repo.flush()
            return view(current, teacher_id, subject_id)

        return execute(
            current.repo,
            fresh,
            payload,
            "school.teacher_qualification_remove",
            key,
            apply,
        )

    return current.transaction(actor, "school.manage", action)
