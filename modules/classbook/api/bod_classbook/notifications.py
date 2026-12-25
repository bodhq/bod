from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from bod_core.access.service import AccessContext
from bod_core.audit.models import AuditEvent
from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import instant
from bod_core.notifications.service import emit, missing_notification_events
from bod_core.operations.configuration import school_zone
from bod_core.people.repository import person_id
from sqlalchemy import or_, select
from sqlmodel import Session

from .repository import ClassbookRepository


def backfill(repo: DomainRepository) -> None:
    for event in missing_notification_events(
        repo, "absence_excuse_requests", "absence_excuse_items"
    ):
        audit_recorded(repo.db, event)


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
    if decided and not data.get("attendance_record_id"):
        return
    repo = DomainRepository(session)
    request_id = UUID(str(data["id"] if submitted else data["request_id"]))
    request = repo.one("absence_excuse_requests", id=request_id)
    recipients = {person_id(repo, request["requested_by"]), request["student_id"]}
    recipients.update(
        r["parent_id"]
        for r in repo.rows("parent_students", student_id=request["student_id"])
    )
    enrollments = repo.rows("class_enrollments", student_id=request["student_id"])
    classes_table = repo.table("classes")
    classes = {
        row["id"]: dict(row)
        for row in repo.db.execute(
            select(classes_table.c.id, classes_table.c.class_teacher_id).where(
                classes_table.c.id.in_({item["class_id"] for item in enrollments})
            )
        ).mappings()
    }
    all_items = repo.rows("absence_excuse_items", request_id=request_id)
    relevant_items = [
        item
        for item in all_items
        if not decided
        or str(item["attendance_record_id"]) == str(data["attendance_record_id"])
    ]
    records_table = repo.table("attendance_records")
    records = {
        row["id"]: dict(row)
        for row in repo.db.execute(
            select(records_table.c.id, records_table.c.classbook_entry_id).where(
                records_table.c.id.in_(
                    {item["attendance_record_id"] for item in relevant_items}
                )
            )
        ).mappings()
    }
    lessons_table = repo.table("classbook_entries")
    lessons = {
        row["id"]: dict(row)
        for row in repo.db.execute(
            select(
                lessons_table.c.id, lessons_table.c.starts_at, lessons_table.c.timezone
            ).where(
                lessons_table.c.id.in_(
                    {record["classbook_entry_id"] for record in records.values()}
                )
            )
        ).mappings()
    }
    relevant_classes: set[UUID] = set()
    for item in relevant_items:
        lesson = lessons[records[item["attendance_record_id"]]["classbook_entry_id"]]
        day = (
            instant(lesson["starts_at"]).astimezone(ZoneInfo(lesson["timezone"])).date()
        )
        relevant_classes.update(
            e["class_id"]
            for e in enrollments
            if e["valid_from"] <= day and (e["valid_to"] is None or day < e["valid_to"])
        )
        recipients.update(
            classes[e["class_id"]]["class_teacher_id"]
            for e in enrollments
            if e["valid_from"] <= day
            and (e["valid_to"] is None or day < e["valid_to"])
            and classes[e["class_id"]]["class_teacher_id"] is not None
        )
    if not all_items and request.get("announced_from"):
        day = instant(request["announced_from"]).astimezone(school_zone(repo)).date()
        relevant_classes.update(
            e["class_id"]
            for e in enrollments
            if e["valid_from"] <= day and (e["valid_to"] is None or day < e["valid_to"])
        )
        recipients.update(
            classes[e["class_id"]]["class_teacher_id"]
            for e in enrollments
            if e["valid_from"] <= day
            and (e["valid_to"] is None or day < e["valid_to"])
            and classes[e["class_id"]]["class_teacher_id"] is not None
        )
    event_time = instant(event.created_at)
    grants = repo.table("classbook_teacher_delegations")
    recipients.update(
        repo.db.execute(
            select(grants.c.delegate_id).where(
                grants.c.class_id.in_(relevant_classes),
                grants.c.revoked_at.is_(None),
                grants.c.starts_at <= event_time,
                grants.c.ends_at > event_time,
                or_(grants.c.can_view_reason.is_(True), grants.c.can_decide.is_(True)),
            )
        ).scalars()
    )
    emit(
        repo,
        recipient_kind="person",
        key="audit:" + str(event.id),
        created_at=event.created_at,
        event_type="classbook.excuse_submitted"
        if submitted
        else "classbook.excuse_decided",
        source_type="absence_excuse_requests",
        source_id=str(request_id),
        parameters={
            "request_id": str(request_id),
            "decision": data.get("decision"),
            "attendance_record_id": str(data["attendance_record_id"])
            if decided
            else None,
        },
        recipients=recipients,
    )


def _owns_excuse_request(
    repo: DomainRepository,
    actor: AccessContext,
    request: dict[str, Any],
    *,
    purpose: str = "read",
) -> bool:
    from .resources import RESOURCES
    from .service import ClassbookDomainService

    return (
        actor.context_type in {"student", "parent"}
        and "attendance.request" in actor.permissions
        and ClassbookDomainService(repo.db, RESOURCES[0]).owns_request(
            actor, request, purpose=purpose
        )
    )


def notification_authorize(
    repo: DomainRepository, actor: AccessContext, event: dict[str, Any]
) -> bool | None:
    if event["event_type"] == "classbook.absence_reminder":
        from .resources import RESOURCES
        from .service import ClassbookDomainService

        records = repo.rows("attendance_records", id=UUID(event["source_id"]))
        if not records or "attendance.request" not in actor.permissions:
            return False
        record = records[0]
        lesson = repo.one("classbook_entries", id=record["classbook_entry_id"])
        current = ClassbookDomainService(repo.db, RESOURCES[0])
        return lesson["status"] == "signed" and all(
            current.owns_student_lesson(actor, record["student_id"], lesson, purpose)
            for purpose in ("read", "request_excuse")
        )
    if event["source_type"] != "absence_excuse_requests":
        return None
    rows = repo.rows("absence_excuse_requests", id=UUID(event["source_id"]))
    if not rows:
        return False
    request = rows[0]
    if "classbook.manage" in actor.permissions:
        return True
    if _owns_excuse_request(repo, actor, request):
        return True
    if "attendance.excuse" in actor.permissions:
        source = ClassbookRepository(repo.db)
        if event.get("event_type") == "classbook.excuse_decided":
            parameters = event.get("parameters") or {}
            if not isinstance(parameters, dict):
                return False
            identity = parameters.get("attendance_record_id")
            if identity is None:
                return source.can_view_request_reason(actor, request["id"])
            try:
                record_id = UUID(str(identity))
            except (TypeError, ValueError):
                return False
            if not repo.rows(
                "absence_excuse_items",
                request_id=request["id"],
                attendance_record_id=record_id,
            ):
                return False
            return source.can_decide(actor, record_id) or source.can_view_reason(
                actor, record_id
            )
        return (
            source.can_read_notice(actor, request["id"])
            or source.can_decide_notice(actor, request["id"])
            or any(
                source.can_decide(actor, r["attendance_record_id"])
                or source.can_view_reason(actor, r["attendance_record_id"])
                for r in repo.rows("absence_excuse_items", request_id=request["id"])
            )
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
                and row["actual_teacher_id"] == actor.person_id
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
            and row["status"] == "open"
            and _owns_excuse_request(repo, actor, row, purpose="request_excuse")
        )
    if actor.context_type == "teacher" and "attendance.excuse" in actor.permissions:
        return source.can_view_request_reason(actor, source_id)
    return _owns_excuse_request(repo, actor, row)


def reminder_types() -> set[str]:
    return {"classbook.absence_reminder"}
