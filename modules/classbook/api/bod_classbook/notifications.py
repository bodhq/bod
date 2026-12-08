from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from bod_core.access.services import AccessContext
from bod_core.audit.models import AuditEvent
from bod_core.domain.repository import DomainRepository
from bod_core.domain.services import instant
from bod_core.notifications.service import emit
from bod_core.operations.configuration import school_zone
from sqlmodel import Session

from .repository import ClassbookRepository


def audit_recorded(session: Session, event: AuditEvent) -> None:
    data = event.after_data or {}
    submitted = (
        event.entity_type == "absence_excuse_requests" and event.operation == "created"
    )
    decided = (
        event.entity_type == "absence_excuse_items"
        and data.get("decision") in {"approved", "rejected"}
        and (event.before_data or {}).get("decision") != data.get("decision")
    )
    if not submitted and not decided:
        return
    repo = DomainRepository(session)
    request_id = UUID(str(data["id"] if submitted else data["request_id"]))
    request = repo.one("absence_excuse_requests", id=request_id)
    recipients = {request["requested_by"], request["student_id"]}
    recipients.update(
        r["parent_id"]
        for r in repo.rows("parent_students", student_id=request["student_id"])
    )
    records = {r["id"]: r for r in repo.rows("attendance_records")}
    lessons = {r["id"]: r for r in repo.rows("classbook_entries")}
    classes = {r["id"]: r for r in repo.rows("classes")}
    enrollments = repo.rows("class_enrollments", student_id=request["student_id"])
    for item in repo.rows("absence_excuse_items", request_id=request_id):
        lesson = lessons[records[item["attendance_record_id"]]["classbook_entry_id"]]
        day = (
            instant(lesson["starts_at"]).astimezone(ZoneInfo(lesson["timezone"])).date()
        )
        recipients.update(
            classes[e["class_id"]]["class_teacher_id"]
            for e in enrollments
            if e["valid_from"] <= day
            and (e["valid_to"] is None or day < e["valid_to"])
            and classes[e["class_id"]]["class_teacher_id"] is not None
        )
    if not repo.rows("absence_excuse_items", request_id=request_id) and request.get(
        "announced_from"
    ):
        day = instant(request["announced_from"]).astimezone(school_zone(repo)).date()
        recipients.update(
            classes[e["class_id"]]["class_teacher_id"]
            for e in enrollments
            if e["valid_from"] <= day
            and (e["valid_to"] is None or day < e["valid_to"])
            and classes[e["class_id"]]["class_teacher_id"] is not None
        )
    emit(
        repo,
        key="audit:" + str(event.id),
        created_at=event.created_at,
        event_type="classbook.excuse_submitted"
        if submitted
        else "classbook.excuse_decided",
        source_type="absence_excuse_requests",
        source_id=str(request_id),
        parameters={"request_id": str(request_id), "decision": data.get("decision")},
        recipients=recipients,
    )


def notification_authorize(
    repo: DomainRepository, actor: AccessContext, event: dict[str, Any]
) -> bool | None:
    if event["source_type"] != "absence_excuse_requests":
        return None
    rows = repo.rows("absence_excuse_requests", id=UUID(event["source_id"]))
    if not rows:
        return False
    request = rows[0]
    if "classbook.manage" in actor.permissions:
        return True
    from .domain_service import ClassbookDomainService
    from .resources import RESOURCES

    current = ClassbookDomainService(repo.db, RESOURCES[0])
    own = actor.context_type in {"student", "parent"} and current.owns_request(
        actor, request
    )
    if own and "attendance.request" in actor.permissions:
        return True
    if "attendance.excuse" in actor.permissions:
        source = ClassbookRepository(repo.db)
        return source.can_read_notice(actor, request["id"]) or any(
            source.can_decide(actor, r["attendance_record_id"])
            for r in repo.rows("absence_excuse_items", request_id=request["id"])
        )
    return False


def media_authorize(
    repo: DomainRepository,
    actor: AccessContext,
    source_type: str,
    source_id: UUID,
    write: bool,
) -> bool | None:
    if source_type not in {"classbook_entries", "absence_excuse_requests"}:
        return None
    rows = repo.rows(source_type, id=source_id)
    if not rows:
        return False
    if "classbook.manage" in actor.permissions:
        return True
    source = ClassbookRepository(repo.db)
    row = rows[0]
    if source_type == "classbook_entries":
        if write:
            return (
                actor.context_type == "teacher"
                and row["actual_teacher_id"] == actor.user.id
                and "classbook.write" in actor.permissions
                and (
                    row["status"] != "signed"
                    or "classbook.correct" in actor.permissions
                )
            )
        return "classbook.read" in actor.permissions and source.can_read_lesson(
            actor, source_id
        )
    if write:
        return (
            row["requested_by"] == actor.user.id
            and notification_authorize(
                repo, actor, {"source_type": source_type, "source_id": str(source_id)}
            )
            is True
            and "attendance.request" in actor.permissions
            and row["status"] == "open"
        )
    return notification_authorize(
        repo, actor, {"source_type": source_type, "source_id": str(source_id)}
    )
