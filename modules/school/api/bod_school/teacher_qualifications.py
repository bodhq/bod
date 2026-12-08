from collections import defaultdict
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
from bod_core.operations.service import RevisionCommand, execute, reject
from bod_core.users.models import utcnow
from fastapi import APIRouter, Depends, Query
from pydantic import Field, StrictBool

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
    close_previous: StrictBool = False


class QualificationRemove(RevisionCommand):
    valid_from: date | None = None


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


def pair_state(
    current: SchoolDomainService, teacher_id: UUID, subject_id: UUID
) -> dict[str, Any]:
    rows = sorted(
        current.repo.rows(
            "teacher_subject_qualifications",
            teacher_id=teacher_id,
            subject_id=subject_id,
        ),
        key=lambda row: row["valid_from"],
    )
    return {"teacher_id": teacher_id, "subject_id": subject_id, "intervals": rows}


def view(
    current: SchoolDomainService,
    teacher_id: UUID,
    subject_id: UUID,
    on_date: date | None = None,
) -> dict[str, Any]:
    state = pair_state(current, teacher_id, subject_id)
    rows = [
        r
        for r in state["intervals"]
        if on_date is None or r["valid_from"] <= on_date < (r["valid_to"] or date.max)
    ]
    row = rows[-1] if rows else {"teacher_id": teacher_id, "subject_id": subject_id}
    return row | {
        "status": row.get("status", "unknown"),
        "revision": record_revision(state),
    }


@router.get("", response_model=list[QualificationRead])
def listing(
    actor: CurrentContextDep,
    session: SessionDep,
    teacher_id: UUID | None = None,
    on_date: date | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def read(_fresh: AccessContext) -> object:
        rows = current.repo.rows(
            "teacher_subject_qualifications",
            **({"teacher_id": teacher_id} if teacher_id else {}),
        )
        grouped: dict[tuple[UUID, UUID], list[dict[str, Any]]] = defaultdict(list)
        for row in rows:
            grouped[(row["teacher_id"], row["subject_id"])].append(row)
        revisions = {
            key: record_revision(
                {
                    "teacher_id": key[0],
                    "subject_id": key[1],
                    "intervals": sorted(values, key=lambda r: r["valid_from"]),
                }
            )
            for key, values in grouped.items()
        }
        return [
            r | {"revision": revisions[(r["teacher_id"], r["subject_id"])]}
            for r in sorted(
                [
                    r
                    for r in rows
                    if on_date is None
                    or r["valid_from"] <= on_date < (r["valid_to"] or date.max)
                ],
                key=lambda r: (
                    str(r["teacher_id"]),
                    str(r["subject_id"]),
                    r["valid_from"],
                ),
            )[offset : offset + limit]
        ]

    return current.transaction(actor, "school.manage", read)


@router.get("/{teacher_id}/{subject_id}", response_model=QualificationRead)
def detail(
    teacher_id: UUID,
    subject_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    on_date: date | None = None,
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def read(_fresh: AccessContext) -> object:
        current.repo.one("users", id=teacher_id)
        current.repo.one("subjects", id=subject_id)
        return view(current, teacher_id, subject_id, on_date)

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
            state = pair_state(current, teacher_id, subject_id)
            check_revision(payload, state)
            rows = state["intervals"]
            old = next((r for r in rows if r["valid_from"] == payload.valid_from), None)
            for row in rows:
                if row is old or not (
                    row["valid_from"] < (payload.valid_to or date.max)
                    and payload.valid_from < (row["valid_to"] or date.max)
                ):
                    continue
                if payload.close_previous and row["valid_from"] < payload.valid_from:
                    previous = current.repo.entity(
                        TeacherSubjectQualifications,
                        key | {"valid_from": row["valid_from"]},
                    )
                    previous.valid_to = payload.valid_from
                    previous.updated_by, previous.updated_at = fresh.user.id, utcnow()
                    current.repo.add(previous)
                    audit(
                        current,
                        fresh,
                        "school.teacher_qualification_closed",
                        previous,
                        row,
                    )
                else:
                    reject(
                        "qualification_overlap",
                        "Platnosti odbornosti se překrývají.",
                        teacher_id=str(teacher_id),
                        subject_id=str(subject_id),
                        valid_from=row["valid_from"].isoformat(),
                    )
            current.repo.flush()
            data = payload.model_dump(
                exclude={"command_id", "expected_revision", "close_previous"}
            )
            entity = (
                current.repo.entity(
                    TeacherSubjectQualifications,
                    key | {"valid_from": payload.valid_from},
                )
                if old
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
                old,
            )
            return view(current, teacher_id, subject_id, payload.valid_from)

        return execute(
            current.repo, fresh, payload, "school.teacher_qualification", key, apply
        )

    return current.transaction(actor, "school.manage", action)


@router.post("/{teacher_id}/{subject_id}/remove", response_model=QualificationRead)
def remove(
    teacher_id: UUID,
    subject_id: UUID,
    payload: QualificationRemove,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])
    key = {"teacher_id": teacher_id, "subject_id": subject_id}

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            state = pair_state(current, teacher_id, subject_id)
            check_revision(payload, state)
            rows = state["intervals"]
            require(bool(rows), "Odbornost nebyla nalezena.")
            if payload.valid_from is None and len(rows) != 1:
                reject(
                    "qualification_interval_required",
                    "Vyber konkrétní interval odbornosti.",
                )
            start = payload.valid_from or rows[0]["valid_from"]
            entity = current.repo.entity(
                TeacherSubjectQualifications, key | {"valid_from": start}
            )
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
