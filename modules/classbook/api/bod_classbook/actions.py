from dataclasses import replace
from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import authorize, require
from bod_core.operations.schemas import IdempotentCommand
from bod_core.people.cards import account_card
from pydantic import Field
from sqlalchemy import select
from sqlmodel import Session

from .repository import ClassbookRepository
from .resources import RESOURCES
from .service import ClassbookDomainService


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


class SendReminder(IdempotentCommand):
    recipient_id: UUID


class ReminderRead(DomainRead):
    display_label: str
    relationship: Literal["student", "legal_guardian", "parent", "authorized_contact"]
    recipient_id: UUID
    sent_at: datetime | None
    read_at: datetime | None
    deadline_at: datetime | None
    deadline_passed: bool
    reminder_due: bool


def attendance_reminders(
    record_id: UUID,
    actor: AccessContext,
    session: Session,
    payload: SendReminder | None = None,
) -> object:
    from zoneinfo import ZoneInfo

    from bod_core.domain.service import instant
    from bod_core.notifications.service import emit
    from bod_core.operations.service import execute
    from bod_core.users.models import utcnow
    from bod_school.parent_access import ParentAccessSnapshot

    from .deadlines import deadline_projection, policy_rows

    current = service(session, "attendance_records")
    repo = current.repo

    def action(fresh: AccessContext) -> list[ReminderRead]:
        source = ClassbookRepository(session)
        authorize(
            source.can_decide(fresh, record_id), "Připomenutí spravuje třídní učitel."
        )
        record = repo.one("attendance_records", id=record_id)
        lesson = repo.one("classbook_entries", id=record["classbook_entry_id"])
        require(
            lesson["status"] == "signed"
            and record["status"] != "present"
            and not record["is_excused"]
            and not record["unexcused_at"]
            and not source.has_pending_excuse(record_id),
            "Tuto absenci nelze připomenout.",
            reason="attendance_reminder_unavailable",
        )
        student = record["student_id"]
        year = repo.one("teaching_groups", id=lesson["group_id"])["school_year_id"]
        day = (
            instant(lesson["starts_at"]).astimezone(ZoneInfo(lesson["timezone"])).date()
        )
        recipients = {student}
        relationships: dict[UUID, Any] = {student: "student"}
        for link in repo.rows("parent_students", student_id=student):
            parent = link["parent_id"]
            grants = ParentAccessSnapshot(repo, parent)
            if student in grants.students(
                day=day, school_year_id=year, purpose="read"
            ) and student in grants.students(
                day=day, school_year_id=year, purpose="request_excuse"
            ):
                recipients.add(parent)
                kinds = {
                    g["relationship"]
                    for g in grants.valid_grants(
                        day=day, school_year_id=year, purpose="request_excuse"
                    )
                    if g["student_id"] == student
                }
                relationships[parent] = next(
                    role
                    for role in ("legal_guardian", "parent", "authorized_contact")
                    if role in kinds
                )
        users = repo.table("users")
        accounts = {
            row["id"]: row
            for row in repo.db.execute(
                select(users).where(
                    users.c.person_id.in_(recipients), users.c.is_active.is_(True)
                )
            ).mappings()
        }
        allowed = set(accounts)
        allowed = {
            uid
            for uid, roles in current.access.repo.roles_for_users(list(allowed)).items()
            if any(
                "attendance.request" in current.access.repo.permission_codes(role)
                for role in roles
            )
        }
        if payload:
            authorize(
                payload.recipient_id in allowed, "Příjemce nemá přístup k absenci."
            )

            def send() -> dict[str, Any]:
                emit(
                    repo,
                    key=f"attendance:{fresh.user.id}:{payload.command_id}",
                    event_type="classbook.absence_reminder",
                    source_type="attendance_records",
                    source_id=str(record_id),
                    parameters={"attendance_record_id": str(record_id)},
                    recipients={payload.recipient_id},
                )
                current.access.repo.audit(
                    fresh,
                    "classbook.reminder_sent",
                    "attendance_records",
                    str(record_id),
                    after={"recipient_id": str(payload.recipient_id)},
                )
                return {"recipient_id": str(payload.recipient_id)}

            execute(repo, fresh, payload, "classbook.reminder", record_id, send)
        status = deadline_projection(
            lesson | record | {"request_id": None}, policy_rows(repo), utcnow()
        )
        notifications = repo.table("notifications")
        events = repo.table("notification_events")
        query = (
            select(notifications)
            .join(events, events.c.id == notifications.c.event_id)
            .where(
                events.c.event_type == "classbook.absence_reminder",
                events.c.source_id == str(record_id),
            )
            .order_by(notifications.c.sequence)
        )
        latest = {row["user_id"]: row for row in repo.db.execute(query).mappings()}
        return [
            ReminderRead(
                display_label=account_card(
                    accounts[uid], fresh.user.id, show_avatar=False
                )["display_label"],
                relationship=relationships[accounts[uid]["person_id"]],
                recipient_id=uid,
                sent_at=latest[uid]["created_at"] if uid in latest else None,
                read_at=latest[uid]["read_at"] if uid in latest else None,
                deadline_at=status["deadline_at"],
                deadline_passed=status["deadline_passed"],
                reminder_due=status["reminder_due"],
            )
            for uid in sorted(allowed)
        ]

    return current.transaction(actor, "attendance.excuse", action)
