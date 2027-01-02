from datetime import date
from typing import Annotated, Any, Literal
from uuid import UUID

from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.schemas import Pagination
from bod_core.domain.service import authorize, require
from fastapi import Depends

from ..actions import (
    Decision,
    DecisionBatch,
    ExcuseRequest,
    MarkAttendance,
    MarkAttendanceBatch,
    ReminderRead,
    SendReminder,
    attendance_reminders,
    service,
)
from ..queries import (
    can_read_internal_notes,
    excuse_detail,
    lesson_detail,
    lesson_summaries,
    person_name,
    public_record,
    require_lesson_read,
)
from ..repository import ClassbookRepository
from ..schemas import (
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
    OwnAttendanceRead,
)

router = domain_router("/classbook", "classbook workflows")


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


@router.get("/my-attendance", response_model=list[OwnAttendanceRead])
def my_attendance(
    actor: CurrentContextDep,
    session: SessionDep,
    page: Annotated[Pagination, Depends()],
    student_id: UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> object:
    current = service(session, "attendance_records")

    def read(fresh: Any) -> list[dict[str, Any]]:
        from bod_core.users.models import utcnow

        from ..deadlines import deadline_projection, policy_rows

        target = student_id or fresh.person_id
        authorize(current.owns_student(fresh, target), "Nemáš přístup k docházce žáka.")
        require(
            date_from is None or date_to is None or date_from < date_to,
            "Začátek musí být před koncem.",
        )
        rows = ClassbookRepository(session).attendance(
            target, page.offset, page.limit, date_from, date_to, fresh
        )
        policies = policy_rows(current.repo)
        now = utcnow()
        return [
            public_record(row) | deadline_projection(row, policies, now) for row in rows
        ]

    return current.transaction(actor, "classbook.read", read)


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

    def read(fresh: Any) -> list[dict[str, Any]]:
        from bod_timetable.repository import referenced_people

        repo = ClassbookRepository(session)
        requests = repo.requests(fresh, page.offset, page.limit, inbox=True)
        students = referenced_people(repo, {row["student_id"] for row in requests})
        result = []
        for row in requests:
            reason_visible = repo.can_view_request_reason(fresh, row["id"])
            notice_visible = repo.can_read_notice(
                fresh, row["id"]
            ) or repo.can_decide_notice(fresh, row["id"])
            result.append(
                row
                | {
                    "student_name": person_name(students[row["student_id"]]),
                    "can_view_reason": reason_visible,
                    "reason": row["reason"] if reason_visible else None,
                    "announced_from": row["announced_from"] if notice_visible else None,
                    "announced_to": row["announced_to"] if notice_visible else None,
                }
            )
        return result

    return current.transaction(actor, "attendance.excuse", read)


@router.get("/excuse-requests/{request_id}", response_model=ExcuseDetail)
def read_excuse(
    request_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "absence_excuse_requests")
    permission = (
        "classbook.manage"
        if "classbook.manage" in actor.permissions
        else "attendance.request"
        if actor.context_type in {"student", "parent"}
        else "attendance.excuse"
    )
    return current.transaction(
        actor, permission, lambda fresh: excuse_detail(current, fresh, request_id)
    )


@router.get("/my-children", response_model=list[ChildRead])
def my_children(
    actor: CurrentContextDep,
    session: SessionDep,
    purpose: Literal["read", "request_excuse"] = "read",
    date_from: date | None = None,
    date_to: date | None = None,
) -> object:
    from bod_school.parent_access import ParentAccessSnapshot
    from bod_timetable.repository import referenced_rows

    current = service(session, "classbook_entries")
    permission = (
        "attendance.request" if purpose == "request_excuse" else "classbook.read"
    )

    def read(fresh: Any) -> object:
        authorize(fresh.context_type == "parent", "Přehled je určen rodičům.")
        require(
            (date_from is None) == (date_to is None),
            "Zadej oba konce období.",
            reason="parent_access_interval_required",
        )
        require(
            purpose != "request_excuse" or date_from is not None,
            "Omlouvání vyžaduje celé období.",
            reason="parent_access_interval_required",
        )
        snapshot = ParentAccessSnapshot(current.repo, fresh.person_id)
        identities = (
            snapshot.students_for_interval(current.repo, date_from, date_to, purpose)
            if date_from is not None and date_to is not None
            else snapshot.students(purpose=purpose)
        )
        people = referenced_rows(current.repo, "people", identities)
        return sorted(
            [
                {"student_id": identity, "name": person_name(person)}
                for identity, person in people.items()
            ],
            key=lambda row: str(row["name"]).casefold(),
        )

    return current.transaction(actor, permission, read)


@router.get("/attendance-review", response_model=list[AttendanceReviewRead])
def attendance_review(
    actor: CurrentContextDep,
    session: SessionDep,
    page: Annotated[Pagination, Depends()],
    date_from: date,
    date_to: date,
    review_filter: Literal[
        "all",
        "awaiting_submission",
        "overdue",
        "decision_required",
        "late_submission",
        "reminder_due",
        "escalation_due",
    ] = "all",
) -> object:
    """Vrátí oprávněnou docházku; filtr se uplatní před stránkováním."""
    current = service(session, "attendance_records")

    def read(fresh: Any) -> list[dict[str, Any]]:
        from bod_core.users.models import utcnow

        from ..deadlines import deadline_projection, policy_rows

        require(date_from < date_to, "Začátek musí být před koncem.")
        repo = ClassbookRepository(session)
        policies = policy_rows(current.repo)
        now = utcnow()

        def project(row: dict[str, Any]) -> dict[str, Any]:
            public = public_record(row)
            if not row["_can_view_reason"]:
                public = public | {"excuse_reason": None}
            return (
                public
                | deadline_projection(row, policies, now)
                | {
                    "student_name": person_name(row),
                    "can_view_reason": bool(row["_can_view_reason"]),
                    "can_decide": bool(row["_can_decide"])
                    and "attendance.excuse" in fresh.permissions,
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
            )

        if review_filter == "all":
            rows = repo.attendance_review(
                fresh, page.offset, page.limit, date_from, date_to
            )
            return [project(row) for row in rows]
        require(
            (date_to - date_from).days <= 366,
            "Filtrovaný přehled může pokrývat nejvýše jeden rok.",
            reason="attendance_review_range_invalid",
        )
        result: list[dict[str, Any]] = []
        cursor = matched = 0
        while len(result) < page.limit:
            batch = repo.attendance_review(fresh, cursor, 100, date_from, date_to)
            if not batch:
                break
            for row in batch:
                item = project(row)
                matches = (
                    item["excuse_state"] in {"unresolved", "rejected"}
                    if review_filter == "awaiting_submission"
                    else item["deadline_passed"]
                    if review_filter == "overdue"
                    else item["submitted_after_deadline"] is True
                    if review_filter == "late_submission"
                    else item[review_filter]
                )
                if matches:
                    if matched >= page.offset:
                        result.append(item)
                        if len(result) >= page.limit:
                            break
                    matched += 1
            cursor += len(batch)
            if len(batch) < 100:
                break
        return result

    permission = (
        "attendance.excuse"
        if "attendance.excuse" in actor.permissions
        else "classbook.manage"
    )
    return current.transaction(actor, permission, read)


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


@router.get("/attendance/{record_id}/reminders", response_model=list[ReminderRead])
def reminders(record_id: UUID, actor: CurrentContextDep, session: SessionDep) -> object:
    return attendance_reminders(record_id, actor, session)


@router.post("/attendance/{record_id}/reminders", response_model=list[ReminderRead])
def remind(
    record_id: UUID,
    payload: SendReminder,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return attendance_reminders(record_id, actor, session, payload)
