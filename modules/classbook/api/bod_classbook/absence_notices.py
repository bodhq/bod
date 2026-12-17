from datetime import datetime
from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.service import instant, overlaps
from bod_core.operations.schemas import IdempotentCommand
from bod_core.users.models import utcnow
from pydantic import Field

from .models import AbsenceExcuseItems
from .service import ClassbookDomainService


def link_notices(
    current: ClassbookDomainService, actor: AccessContext, entry_id: UUID
) -> None:
    lesson = current.repo.one("classbook_entries", id=entry_id)
    if lesson["status"] != "signed":
        return
    records = current.repo.rows("attendance_records", classbook_entry_id=entry_id)
    current.repo.lock_records(*("student:" + str(r["student_id"]) for r in records))
    for record in records:
        if record["status"] == "present" or record["is_excused"]:
            continue
        notices = [
            r
            for r in current.repo.rows(
                "absence_excuse_requests", student_id=record["student_id"]
            )
            if r["status"] == "open"
            and r["announced_from"] is not None
            and overlaps(
                instant(lesson["starts_at"]),
                instant(lesson["ends_at"]),
                instant(r["announced_from"]),
                instant(r["announced_to"]),
            )
        ]
        items = current.repo.rows(
            "absence_excuse_items", attendance_record_id=record["id"]
        )
        if any(
            i["decision"] == "pending"
            and current.repo.one("absence_excuse_requests", id=i["request_id"])[
                "status"
            ]
            == "open"
            for i in items
        ):
            continue
        for notice in sorted(notices, key=lambda r: (r["created_at"], str(r["id"]))):
            if any(i["request_id"] == notice["id"] for i in items):
                continue
            item = AbsenceExcuseItems(
                request_id=notice["id"], attendance_record_id=record["id"]
            )
            current.repo.add(item)
            current.repo.flush()
            current.access.repo.audit(
                actor,
                "classbook.absence_notice_linked",
                "absence_excuse_items",
                str(notice["id"]) + ":" + str(record["id"]),
                after=item.model_dump(mode="json"),
                operation="created",
            )
            break


def notice_close_blockers(
    repo: Any, actor: AccessContext, request: dict[str, Any]
) -> list[str]:
    from .repository import ClassbookRepository

    blockers = []
    if not (
        "classbook.manage" in actor.permissions
        or "attendance.excuse" in actor.permissions
        and ClassbookRepository(repo.db).can_decide_notice(actor, request["id"])
    ):
        blockers.append("notice_close_forbidden")
    if request["announced_to"] is None:
        blockers.append("notice_interval_missing")
    elif instant(request["announced_to"]) > utcnow():
        blockers.append("notice_period_not_ended")
    if request["status"] != "open":
        blockers.append("notice_already_closed")
    if any(
        item["decision"] == "pending"
        for item in repo.rows("absence_excuse_items", request_id=request["id"])
    ):
        blockers.append("notice_pending_items")
    return blockers


class AbsenceNotice(IdempotentCommand):
    student_id: UUID
    starts_at: datetime
    ends_at: datetime
    reason: str = Field(min_length=1, max_length=10000)


class LinkActualLesson(IdempotentCommand):
    lesson_occurrence_id: UUID
    expected_updated_at: datetime
    correction_reason: str = Field(min_length=1, max_length=10000)


class LinkExtraLesson(IdempotentCommand):
    extra_lesson_id: UUID
    expected_updated_at: datetime
    correction_reason: str = Field(min_length=1, max_length=10000)


class CloseNotice(IdempotentCommand):
    expected_updated_at: datetime
