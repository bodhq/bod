from dataclasses import replace
from datetime import date
from typing import Annotated, Any, Literal
from uuid import UUID

from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.router import ERROR_RESPONSES, Pagination
from bod_core.domain.schemas import DomainInput
from bod_core.domain.services import authorize, require
from fastapi import APIRouter, Depends
from pydantic import Field

from .domain_service import ClassbookDomainService
from .queries import (
    can_read_internal_notes,
    excuse_detail,
    lesson_detail,
    lesson_summaries,
    person_name,
    public_record,
    require_lesson_read,
)
from .repository import ClassbookRepository
from .resources import RESOURCES
from .schemas import (
    AbsenceExcuseItemsRead,
    AbsenceExcuseRequestsRead,
    AttendanceRecordsRead,
    AttendanceResolutionBatch,
    AttendanceReviewRead,
    ChildRead,
    ClassbookEntriesCreate,
    ClassbookEntriesPatch,
    ClassbookEntriesRead,
    ExcuseDetail,
    ExcuseInboxRead,
    LessonDetail,
    LessonSummary,
)

router = APIRouter(
    prefix="/classbook",
    tags=["classbook workflows"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class MarkAttendance(DomainInput):
    student_id: UUID
    status: Literal["present", "absent", "late", "released_early"]
    late_minutes: int | None = Field(default=None, ge=0, strict=True)
    missed_minutes: int | None = Field(default=None, ge=0, strict=True)
    note: str | None = Field(default=None, max_length=10000)


class ExcuseRequest(DomainInput):
    command_id: UUID | None = None
    student_id: UUID
    reason: str = Field(min_length=1, max_length=10000)
    attendance_record_ids: list[UUID] = Field(min_length=1, max_length=100)


class MarkAttendanceBatch(DomainInput):
    records: list[MarkAttendance] = Field(min_length=1, max_length=500)


class Decision(DomainInput):
    command_id: UUID | None = None
    decision: Literal["approved", "rejected"]
    note: str | None = Field(default=None, max_length=10000)


class DecisionBatch(Decision):
    record_ids: list[UUID] = Field(min_length=1, max_length=100)


def service(
    session: Any, name: str, permission: str | None = None
) -> ClassbookDomainService:
    resource = next(r for r in RESOURCES if r.name == name)
    if permission:
        resource = replace(resource, permission=permission)
    return ClassbookDomainService(session, resource)


@router.post("/lessons", response_model=ClassbookEntriesRead, status_code=201)
def create_lesson(
    payload: ClassbookEntriesCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    return service(session, "classbook_entries", "classbook.write").create(
        actor, payload
    )


@router.patch("/lessons/{entry_id}", response_model=ClassbookEntriesRead)
def patch_lesson(
    entry_id: UUID,
    payload: ClassbookEntriesPatch,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return service(session, "classbook_entries", "classbook.write").patch(
        actor, {"id": entry_id}, payload
    )


@router.post("/classbook-entries/{entry_id}/sign", response_model=ClassbookEntriesRead)
def sign(entry_id: UUID, actor: CurrentContextDep, session: SessionDep) -> object:
    return service(session, "classbook_entries").sign(actor, entry_id)


@router.put(
    "/classbook-entries/{entry_id}/attendance", response_model=AttendanceRecordsRead
)
def mark(
    entry_id: UUID,
    payload: MarkAttendance,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return service(session, "attendance_records").mark(actor, entry_id, payload)


@router.put(
    "/lessons/{entry_id}/attendance",
    response_model=list[AttendanceRecordsRead],
)
def mark_batch(
    entry_id: UUID,
    payload: MarkAttendanceBatch,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return service(session, "attendance_records").mark_many(
        actor, entry_id, list(payload.records)
    )


@router.post(
    "/excuse-requests", response_model=AbsenceExcuseRequestsRead, status_code=201
)
def request_excuse(
    payload: ExcuseRequest, actor: CurrentContextDep, session: SessionDep
) -> object:
    return service(session, "absence_excuse_requests").request_excuse(
        actor,
        payload.student_id,
        payload.reason,
        payload.attendance_record_ids,
        payload.command_id,
    )


@router.post(
    "/excuse-requests/{request_id}/items/{record_id}/decide",
    response_model=AbsenceExcuseItemsRead,
)
def decide(
    request_id: UUID,
    record_id: UUID,
    payload: Decision,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return service(session, "absence_excuse_items").decide(
        actor, request_id, record_id, payload.decision, payload.note, payload.command_id
    )


@router.post(
    "/excuse-requests/{request_id}/decide",
    response_model=list[AbsenceExcuseItemsRead],
)
def decide_batch(
    request_id: UUID,
    payload: DecisionBatch,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return service(session, "absence_excuse_items").decide_many(
        actor,
        request_id,
        payload.record_ids,
        payload.decision,
        payload.note,
        payload.command_id,
    )


@router.post(
    "/excuse-requests/{request_id}/withdraw", response_model=AbsenceExcuseRequestsRead
)
def withdraw(request_id: UUID, actor: CurrentContextDep, session: SessionDep) -> object:
    return service(session, "absence_excuse_requests").withdraw(actor, request_id)


@router.get("/my-attendance", response_model=list[AttendanceRecordsRead])
def my_attendance(
    actor: CurrentContextDep,
    session: SessionDep,
    page: Annotated[Pagination, Depends()],
    student_id: UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> object:
    current = service(session, "attendance_records")
    current.access.require(actor, "classbook.read")
    student_id = student_id or actor.user.id
    authorize(current.owns_student(actor, student_id), "Nemáš přístup k docházce žáka.")
    require(
        date_from is None or date_to is None or date_from < date_to,
        "Začátek musí být před koncem.",
    )
    return [
        public_record(row)
        for row in ClassbookRepository(session).attendance(
            student_id, page.offset, page.limit, date_from, date_to, actor
        )
    ]


@router.get("/my-excuse-requests", response_model=list[AbsenceExcuseRequestsRead])
def my_excuses(
    actor: CurrentContextDep,
    session: SessionDep,
    page: Annotated[Pagination, Depends()],
    status: Literal["open", "closed", "withdrawn"] | None = None,
) -> object:
    current = service(session, "absence_excuse_requests")
    current.access.require(actor, "attendance.request")
    return ClassbookRepository(session).requests(
        actor,
        page.offset,
        page.limit,
        status=status,
    )


@router.get("/my-lessons", response_model=list[LessonSummary])
def my_lessons(
    actor: CurrentContextDep,
    session: SessionDep,
    page: Annotated[Pagination, Depends()],
    date_from: date | None = None,
    date_to: date | None = None,
) -> object:
    current = service(session, "classbook_entries")
    require_lesson_read(current, actor)
    require(
        date_from is None or date_to is None or date_from < date_to,
        "Začátek musí být před koncem.",
    )
    internal = can_read_internal_notes(actor)
    repo = ClassbookRepository(session)
    return lesson_summaries(
        repo,
        [
            public_record(row, internal=internal)
            for row in repo.lessons(actor, page.offset, page.limit, date_from, date_to)
        ],
    )


@router.get("/lessons/{entry_id}", response_model=LessonDetail)
def read_lesson(
    entry_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    return lesson_detail(service(session, "classbook_entries"), actor, entry_id)


@router.delete("/lessons/{entry_id}", status_code=204)
def delete_lesson(
    entry_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> None:
    service(session, "classbook_entries", "classbook.write").delete(
        actor, {"id": entry_id}
    )


@router.get("/excuse-inbox", response_model=list[ExcuseInboxRead])
def excuse_inbox(
    actor: CurrentContextDep,
    session: SessionDep,
    page: Annotated[Pagination, Depends()],
) -> object:
    current = service(session, "absence_excuse_requests")
    current.access.require(actor, "attendance.excuse")
    repo = ClassbookRepository(session)
    requests = repo.requests(actor, page.offset, page.limit, inbox=True)
    from bod_timetable.repository import referenced_rows

    users = referenced_rows(repo, "users", {row["student_id"] for row in requests})
    return [
        row | {"student_name": person_name(users[row["student_id"]])}
        for row in requests
    ]


@router.get("/excuse-requests/{request_id}", response_model=ExcuseDetail)
def read_excuse(
    request_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    return excuse_detail(service(session, "absence_excuse_requests"), actor, request_id)


@router.get("/my-children", response_model=list[ChildRead])
def my_children(actor: CurrentContextDep, session: SessionDep) -> object:
    current = service(session, "classbook_entries")
    current.access.require(actor, "classbook.read")
    authorize(actor.context_type == "parent", "Přehled je určen rodičům.")
    from bod_timetable.repository import referenced_rows

    users = referenced_rows(
        current.repo, "users", ClassbookRepository(session).students(actor)
    )
    return sorted(
        [
            {"student_id": identity, "name": person_name(user)}
            for identity, user in users.items()
        ],
        key=lambda row: str(row["name"]).casefold(),
    )


@router.get("/attendance-review", response_model=list[AttendanceReviewRead])
def attendance_review(
    actor: CurrentContextDep,
    session: SessionDep,
    page: Annotated[Pagination, Depends()],
    date_from: date,
    date_to: date,
) -> object:
    current = service(session, "attendance_records")
    current.access.require(actor, "attendance.excuse")
    require(date_from < date_to, "Začátek musí být před koncem.")
    rows = ClassbookRepository(session).attendance_review(
        actor, page.offset, page.limit, date_from, date_to
    )
    return [
        public_record(row)
        | {
            "student_name": person_name(row),
            "excuse_state": "excused"
            if row["is_excused"]
            else "pending"
            if row["request_id"]
            else "unexcused"
            if row["unexcused_at"]
            else "rejected"
            if row["latest_decision"] == "rejected"
            else "unresolved",
        }
        for row in rows
    ]


@router.post("/attendance-resolution", response_model=list[AttendanceRecordsRead])
def resolve_attendance(
    payload: AttendanceResolutionBatch,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return [
        public_record(record)
        for record in service(session, "attendance_records").resolve_attendance(
            actor, payload
        )
    ]
