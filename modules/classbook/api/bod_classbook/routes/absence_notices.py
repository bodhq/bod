from datetime import timedelta
from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import authorize, instant, overlaps, require
from bod_core.operations.service import execute, reject
from bod_core.users.models import utcnow

from ..absence_notices import (
    AbsenceNotice,
    CloseNotice,
    LinkActualLesson,
    LinkExtraLesson,
    notice_close_blockers,
)
from ..models import AbsenceExcuseRequests
from ..resources import RESOURCES
from ..schemas import AbsenceExcuseRequestsRead, ClassbookEntriesRead
from ..service import ClassbookDomainService

router = domain_router("/classbook", "absence notices")


@router.post(
    "/absence-notices", response_model=AbsenceExcuseRequestsRead, status_code=201
)
def announce(
    payload: AbsenceNotice, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = ClassbookDomainService(
        session, next(r for r in RESOURCES if r.name == "absence_excuse_requests")
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        current.repo.lock_records(
            "command:" + str(fresh.user.id) + ":" + str(payload.command_id),
            "student:" + str(payload.student_id),
        )

        authorize(
            current.owns_student(fresh, payload.student_id, purpose="request_excuse"),
            "Oznámit lze vlastní absenci nebo absenci propojeného dítěte.",
        )

        require(
            payload.starts_at.tzinfo is not None
            and payload.ends_at.tzinfo is not None
            and payload.starts_at
            < payload.ends_at
            <= payload.starts_at + timedelta(days=366),
            "Oznámení musí mít platné období nejvýše jednoho roku.",
        )
        from bod_core.operations.configuration import school_zone
        from bod_school.parent_access import ParentAccessSnapshot

        if fresh.context_type == "parent":
            access = ParentAccessSnapshot(current.repo, fresh.person_id)
            first = payload.starts_at.astimezone(school_zone(current.repo)).date()
            last = (
                (payload.ends_at - timedelta(microseconds=1))
                .astimezone(school_zone(current.repo))
                .date()
            )
            authorize(
                payload.student_id
                in access.students_for_interval(
                    current.repo, first, last + timedelta(days=1), "request_excuse"
                ),
                "Pověření nepokrývá celé oznamované období.",
            )

        def apply() -> dict[str, Any]:
            authorize(
                current.owns_student(
                    fresh, payload.student_id, purpose="request_excuse"
                ),
                "Oznámit lze vlastní absenci nebo absenci propojeného dítěte.",
            )
            require(
                utcnow()
                <= payload.starts_at
                < payload.ends_at
                <= payload.starts_at + timedelta(days=366),
                "Oznámení musí být budoucí období nejvýše jednoho roku.",
            )
            for previous in current.repo.rows(
                "absence_excuse_requests", student_id=payload.student_id
            ):
                if (
                    previous["status"] == "open"
                    and previous["announced_from"] is not None
                    and overlaps(
                        payload.starts_at,
                        payload.ends_at,
                        instant(previous["announced_from"]),
                        instant(previous["announced_to"]),
                    )
                ):
                    reject(
                        "absence_notice_overlap",
                        "Období se překrývá s otevřeným oznámením.",
                        request_id=str(previous["id"]),
                    )
            entity = AbsenceExcuseRequests(
                student_id=payload.student_id,
                requested_by=fresh.user.id,
                reason=payload.reason,
                announced_from=payload.starts_at,
                announced_to=payload.ends_at,
            )
            current.repo.add(entity)
            current.repo.flush()
            current.audit(fresh, entity, "created", None)
            return {"id": str(entity.id)}

        result = execute(
            current.repo, fresh, payload, "classbook.absence_notice", None, apply
        )
        return current.submitted_request(fresh, payload.student_id, UUID(result["id"]))

    return current.transaction(actor, "attendance.request", action)


def linked_lesson(
    current: ClassbookDomainService, actor: AccessContext, entry_id: UUID
) -> dict[str, Any]:
    entry = current.repo.one("classbook_entries", id=entry_id)
    current.owns_lesson(actor, entry)
    return ClassbookEntriesRead.model_validate(entry).model_dump(mode="json")


@router.post("/lessons/{entry_id}/link-occurrence", response_model=ClassbookEntriesRead)
def link_actual_lesson(
    entry_id: UUID,
    payload: LinkActualLesson,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    from bod_timetable.repository import resolved_lessons

    from ..models import ClassbookEntries

    current = ClassbookDomainService(
        session, next(r for r in RESOURCES if r.name == "classbook_entries")
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        current.owns_lesson(fresh, current.repo.one("classbook_entries", id=entry_id))

        def apply() -> dict[str, Any]:
            current.repo.lock_records("entry:" + str(entry_id))
            entity = current.repo.entity(ClassbookEntries, {"id": entry_id})
            before = entity.model_dump()
            current.owns_lesson(fresh, before)
            current.signed_guard(fresh, before)
            if instant(entity.updated_at) != instant(payload.expected_updated_at):
                reject(
                    "stale_record",
                    "Zápis se mezitím změnil.",
                    current_updated_at=entity.updated_at.isoformat(),
                )
            require(
                entity.lesson_occurrence_id is None and entity.extra_lesson_id is None,
                "Zápis je již spárovaný s konkrétní hodinou.",
                reason="classbook_lesson_already_linked",
            )
            occurrence = current.repo.one(
                "lesson_occurrences", id=payload.lesson_occurrence_id
            )
            lesson = next(
                (
                    r
                    for r in resolved_lessons(current.repo)
                    if r["lesson_occurrence_id"] == occurrence["id"]
                ),
                None,
            )
            require(
                lesson is not None, "Konkrétní výuka není dostupná nebo byla zrušená."
            )
            assert lesson is not None
            require(
                entity.group_id == lesson["group_id"]
                and entity.subject_id == lesson["subject_id"]
                and entity.actual_teacher_id == lesson["teacher_id"]
                and entity.actual_room_id == lesson["room_id"]
                and instant(entity.starts_at) == lesson["starts_at"]
                and instant(entity.ends_at) == lesson["ends_at"],
                "Zápis neodpovídá účinné konkrétní výuce.",
            )
            participants = {
                r["student_id"]
                for r in current.repo.rows(
                    "classbook_participants", classbook_entry_id=entry_id
                )
            }
            require(
                participants == lesson["students"],
                "Historický seznam účastníků se liší; "
                "docházku nelze automaticky spojit.",
            )
            entity.lesson_occurrence_id = payload.lesson_occurrence_id
            current.touch(entity, fresh)
            current.repo.add(entity)
            current.repo.flush()
            current.audit(fresh, entity, "updated", before)
            current.access.repo.audit(
                fresh,
                "classbook.actual_lesson_linked",
                "classbook_entries",
                str(entry_id),
                after={
                    "lesson_occurrence_id": str(payload.lesson_occurrence_id),
                    "correction_reason": payload.correction_reason,
                },
            )
            return {"id": str(entity.id)}

        execute(current.repo, fresh, payload, "classbook.link_actual", entry_id, apply)
        return linked_lesson(current, fresh, entry_id)

    return current.transaction(actor, "classbook.write", action)


@router.post(
    "/lessons/{entry_id}/link-extra-lesson", response_model=ClassbookEntriesRead
)
def link_extra_lesson(
    entry_id: UUID,
    payload: LinkExtraLesson,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    from zoneinfo import ZoneInfo

    from bod_school.repository import group_students

    from ..models import ClassbookEntries

    current = ClassbookDomainService(
        session, next(r for r in RESOURCES if r.name == "classbook_entries")
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        current.owns_lesson(fresh, current.repo.one("classbook_entries", id=entry_id))

        def apply() -> dict[str, Any]:
            current.repo.lock_records("entry:" + str(entry_id))
            entity = current.repo.entity(ClassbookEntries, {"id": entry_id})
            before = entity.model_dump()
            current.owns_lesson(fresh, before)
            current.signed_guard(fresh, before)
            if instant(entity.updated_at) != instant(payload.expected_updated_at):
                reject(
                    "stale_record",
                    "Zápis se mezitím změnil.",
                    current_updated_at=entity.updated_at.isoformat(),
                )
            require(
                entity.lesson_occurrence_id is None and entity.extra_lesson_id is None,
                "Zápis je již spárovaný s konkrétní hodinou.",
                reason="classbook_lesson_already_linked",
            )
            extra = current.repo.one(
                "timetable_extra_lessons", id=payload.extra_lesson_id
            )
            require(
                extra["status"] == "published"
                and instant(extra["starts_at"]) <= utcnow(),
                "Mimořádná výuka není zveřejněná nebo ještě nezačala.",
                reason="classbook_extra_lesson_unavailable",
            )
            require(
                entity.group_id == extra["group_id"]
                and entity.subject_id == extra["subject_id"]
                and entity.actual_teacher_id == extra["teacher_id"]
                and entity.actual_room_id == extra["room_id"]
                and instant(entity.starts_at) == instant(extra["starts_at"])
                and instant(entity.ends_at) == instant(extra["ends_at"]),
                "Zápis neodpovídá zveřejněné mimořádné výuce.",
                reason="classbook_extra_lesson_mismatch",
            )
            participants = {
                row["student_id"]
                for row in current.repo.rows(
                    "classbook_participants", classbook_entry_id=entry_id
                )
            }
            day = instant(entity.starts_at).astimezone(ZoneInfo(entity.timezone)).date()
            require(
                participants == group_students(current.repo, entity.group_id, day),
                "Historický seznam účastníků se liší; "
                "docházku nelze automaticky spojit.",
                reason="classbook_participants_mismatch",
            )
            if current.repo.rows("classbook_entries", extra_lesson_id=extra["id"]):
                reject(
                    "classbook_extra_lesson_already_linked",
                    "Mimořádná výuka už má zápis v třídnici.",
                )
            entity.extra_lesson_id = payload.extra_lesson_id
            current.touch(entity, fresh)
            current.repo.add(entity)
            current.repo.flush()
            current.audit(fresh, entity, "updated", before)
            current.access.repo.audit(
                fresh,
                "classbook.extra_lesson_linked",
                "classbook_entries",
                str(entry_id),
                after={
                    "extra_lesson_id": str(payload.extra_lesson_id),
                    "correction_reason": payload.correction_reason,
                },
            )
            return {"id": str(entity.id)}

        execute(
            current.repo, fresh, payload, "classbook.link_extra_lesson", entry_id, apply
        )
        return linked_lesson(current, fresh, entry_id)

    return current.transaction(actor, "classbook.write", action)


@router.post(
    "/absence-notices/{request_id}/close", response_model=AbsenceExcuseRequestsRead
)
def close_notice(
    request_id: UUID,
    payload: CloseNotice,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    from ..repository import ClassbookRepository

    current = ClassbookDomainService(
        session, next(r for r in RESOURCES if r.name == "absence_excuse_requests")
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        request = current.repo.one("absence_excuse_requests", id=request_id)
        current.repo.lock_records(
            "command:" + str(fresh.user.id) + ":" + str(payload.command_id),
            "student:" + str(request["student_id"]),
        )
        authorize(
            "classbook.manage" in fresh.permissions
            or ClassbookRepository(session).can_decide_notice(fresh, request_id),
            "Oznámení uzavírá pověřený třídní učitel.",
        )

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(AbsenceExcuseRequests, {"id": request_id})
            before = entity.model_dump()
            authorize(
                "classbook.manage" in fresh.permissions
                or ClassbookRepository(session).can_decide_notice(fresh, request_id),
                "Oznámení uzavírá pověřený třídní učitel.",
            )
            if instant(entity.updated_at) != instant(payload.expected_updated_at):
                reject(
                    "stale_record",
                    "Oznámení se mezitím změnilo.",
                    current_updated_at=entity.updated_at.isoformat(),
                )
            blockers = notice_close_blockers(current.repo, fresh, before)
            require(
                not blockers,
                "Oznámení nelze uzavřít.",
                reason=blockers[0] if blockers else "notice_close_unavailable",
                context={"blockers": blockers},
            )
            entity.status = "closed"
            entity.closed_at = utcnow()
            current.touch(entity, fresh)
            current.repo.add(entity)
            current.repo.flush()
            current.audit(fresh, entity, "updated", before)
            return {"id": str(entity.id)}

        execute(
            current.repo, fresh, payload, "classbook.close_notice", request_id, apply
        )
        notice = current.repo.one("absence_excuse_requests", id=request_id)
        result = AbsenceExcuseRequestsRead.model_validate(notice).model_dump(
            mode="json"
        )
        if not ClassbookRepository(session).can_view_request_reason(fresh, request_id):
            result["reason"] = None
        return result

    return current.transaction(
        actor,
        "classbook.manage"
        if "classbook.manage" in actor.permissions
        else "attendance.excuse",
        action,
    )
