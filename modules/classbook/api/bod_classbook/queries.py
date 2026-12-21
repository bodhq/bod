"""Read authorization and presentation for teachers, pupils and parents."""

from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.service import authorize
from bod_timetable.repository import referenced_people, referenced_rows

from .repository import ClassbookRepository
from .service import ClassbookDomainService


def person_name(user: dict[str, Any]) -> str:
    return (
        user["display_name"]
        or " ".join(p for p in (user["first_name"], user["last_name"]) if p)
        or user["username"]
    )


def public_record(row: dict[str, Any], *, internal: bool = False) -> dict[str, Any]:
    # pristup k duvodu omluvy se posuzuje oddelene od interni poznamky
    return row if internal else row | {"note": None}


def require_lesson_read(current: ClassbookDomainService, actor: AccessContext) -> None:
    if "classbook.manage" in actor.permissions:
        current.access.require(actor, "classbook.manage")
    elif "classbook.read" in actor.permissions:
        current.access.require(actor, "classbook.read")
    else:
        current.access.require(actor, "attendance.mark")
        authorize(
            actor.context_type == "teacher",
            "Přístup k vlastním hodinám je určen učitelům.",
        )


def can_read_internal_notes(actor: AccessContext) -> bool:
    return "classbook.manage" in actor.permissions or (
        actor.context_type == "teacher" and "classbook.read" in actor.permissions
    )


def lesson_detail(
    current: ClassbookDomainService,
    actor: AccessContext,
    entry_id: UUID,
) -> dict[str, Any]:
    require_lesson_read(current, actor)
    repo = ClassbookRepository(current.repo.db)
    lesson = repo.one("classbook_entries", id=entry_id)
    authorize(repo.can_read_lesson(actor, entry_id), "Nemáš přístup k této hodině.")
    staff = "classbook.manage" in actor.permissions or (
        actor.context_type == "teacher"
        and lesson["actual_teacher_id"] == actor.person_id
    )
    internal = staff and can_read_internal_notes(actor)
    participants = repo.rows("classbook_participants", classbook_entry_id=entry_id)
    if not staff:
        students = repo.students(actor)
        participants = [
            row
            for row in participants
            if row["student_id"] in students
            and current.owns_student_lesson(actor, row["student_id"], lesson)
        ]
    records = {
        row["student_id"]: public_record(row, internal=internal)
        for row in repo.lesson_attendance(
            actor, entry_id, {p["student_id"] for p in participants}
        )
    }
    users = referenced_people(repo, {p["student_id"] for p in participants})
    return {
        "lesson": lesson_summaries(repo, [public_record(lesson, internal=internal)])[0],
        "participants": sorted(
            [
                {
                    "student_id": p["student_id"],
                    "name": person_name(users[p["student_id"]]),
                    "attendance": records.get(p["student_id"]),
                }
                for p in participants
            ],
            key=lambda row: (str(row["name"]).casefold(), str(row["student_id"])),
        ),
    }


def excuse_detail(
    current: ClassbookDomainService,
    actor: AccessContext,
    request_id: UUID,
) -> dict[str, Any]:
    repo = ClassbookRepository(current.repo.db)
    request = repo.one("absence_excuse_requests", id=request_id)
    owner = current.owns_student(actor, request["student_id"])
    if actor.context_type == "parent":
        authorize(
            current.owns_request(actor, request),
            "Pověření nepokrývá celé období a všechny položky žádosti.",
        )
    manager = "classbook.manage" in actor.permissions
    current.access.require(
        actor,
        "classbook.manage"
        if manager
        else "attendance.request"
        if owner
        else "attendance.excuse",
    )
    details = []
    for item in repo.rows("absence_excuse_items", request_id=request_id):
        record = repo.one("attendance_records", id=item["attendance_record_id"])
        allowed = "attendance.excuse" in actor.permissions and repo.can_decide(
            actor, record["id"]
        )
        reason_allowed = (
            "attendance.excuse" in actor.permissions
            and repo.can_view_reason(actor, record["id"])
        )
        lesson = repo.one("classbook_entries", id=record["classbook_entry_id"])
        item_owner = owner and current.owns_student_lesson(
            actor, request["student_id"], lesson
        )
        if not (item_owner or manager or allowed or reason_allowed):
            continue
        subject = repo.one("subjects", id=lesson["subject_id"])
        can_view_item_reason = item_owner or manager or reason_allowed
        details.append(
            {
                "item": item
                if can_view_item_reason
                else item | {"decision_note": None},
                "attendance": public_record(record)
                if can_view_item_reason
                else public_record(record) | {"excuse_reason": None},
                "lesson_id": lesson["id"],
                "starts_at": lesson["starts_at"],
                "ends_at": lesson["ends_at"],
                "subject_name": subject["name"],
                "can_decide": "attendance.excuse" in actor.permissions
                and (allowed or manager)
                and request["status"] == "open"
                and item["decision"] == "pending",
            }
        )
    if request.get("announced_from"):
        from zoneinfo import ZoneInfo

        from bod_core.domain.service import instant
        from bod_core.operations.configuration import configuration

        day = (
            instant(request["announced_from"])
            .astimezone(ZoneInfo(configuration(repo)["timezone"]))
            .date()
        )
        year = next(
            (
                y["id"]
                for y in repo.rows("school_years")
                if y["starts_on"] <= day < y["ends_on"]
            ),
            None,
        )
        owner = owner and current.owns_student(
            actor, request["student_id"], day=day, school_year_id=year
        )
    else:
        owner = owner and bool(details)
    authorize(
        owner
        or manager
        or bool(details)
        or repo.can_read_notice(actor, request_id)
        or repo.can_decide_notice(actor, request_id),
        "Nemáš přístup k této žádosti.",
    )
    user = referenced_people(repo, {request["student_id"]})[request["student_id"]]
    reason_visible = owner or manager or repo.can_view_request_reason(actor, request_id)
    notice_visible = (
        owner
        or manager
        or repo.can_read_notice(actor, request_id)
        or repo.can_decide_notice(actor, request_id)
    )
    from .absence_notices import notice_close_blockers

    close_blockers = notice_close_blockers(repo, actor, request)
    return request | {
        "can_close_notice": not close_blockers,
        "close_notice_blockers": close_blockers,
        "reason": request["reason"] if reason_visible else None,
        "can_view_reason": reason_visible,
        "announced_from": request["announced_from"] if notice_visible else None,
        "announced_to": request["announced_to"] if notice_visible else None,
        "student_name": person_name(user),
        "items": details,
    }


def lesson_summaries(
    repo: ClassbookRepository, rows: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    subjects = referenced_rows(repo, "subjects", {r["subject_id"] for r in rows})
    groups = referenced_rows(repo, "teaching_groups", {r["group_id"] for r in rows})
    return [
        r
        | {
            "subject_code": subjects[r["subject_id"]]["code"],
            "subject_name": subjects[r["subject_id"]]["name"],
            "group_name": groups[r["group_id"]]["name"],
        }
        for r in rows
    ]
