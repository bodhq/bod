from datetime import date, timedelta
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.service import authorize, instant, overlaps, require
from bod_core.operations.configuration import school_zone
from bod_core.users.models import utcnow
from bod_school.parent_access import ParentAccessSnapshot
from bod_school.repository import RosterSnapshot
from fastapi import Query

from ..extra_lessons import (
    ExtraDecision,
    ExtraDecisionRead,
    ExtraLessonContext,
    ExtraLessonRead,
    ExtraProposal,
    ExtraPublicRead,
    extra_findings,
)
from ..lesson_classes import LessonClasses
from ..models import ExtraLessonDecisions, ExtraLessonRequests
from ..planning import command, fail, service
from ..repository import PlanningSnapshot, referenced_rows
from ._shared import planning_router

router = planning_router("extra lessons")


@router.post(
    "/extra-lesson-requests", response_model=ExtraLessonContext, status_code=201
)
def propose_extra(
    payload: ExtraProposal, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session)

    def apply(fresh: AccessContext, snapshot: PlanningSnapshot) -> ExtraLessonContext:
        group = snapshot.one("teaching_groups", id=payload.group_id)
        year = snapshot.one("school_years", id=group["school_year_id"])
        snapshot.one("subjects", id=payload.subject_id)
        current.user_role(payload.teacher_id, "teacher")
        start, end = instant(payload.starts_at), instant(payload.ends_at)
        if start <= utcnow():
            fail(
                "extra_lesson_not_future", "Návrh mimořádné výuky musí být v budoucnu."
            )
        zone = school_zone(snapshot)
        day = start.astimezone(zone).date()
        if not (start < end and end.astimezone(zone).date() == day):
            fail(
                "extra_lesson_interval_invalid",
                "Výuka musí začít a skončit ve stejný den.",
            )
        if not year["starts_on"] <= day < year["ends_on"]:
            fail(
                "extra_lesson_outside_school_year", "Výuka je mimo školní rok skupiny."
            )
        if payload.room_id is not None:
            snapshot.one("rooms", id=payload.room_id)
        if payload.required_room_type_code is not None:
            snapshot.one("room_types", code=payload.required_room_type_code)
        entity = ExtraLessonRequests.model_validate(
            payload.model_dump(exclude={"command_id", "expected_revision"})
            | {"school_year_id": year["id"], "created_by": fresh.user.id}
        )
        current.repo.add(entity)
        current.repo.flush()
        current.access.repo.audit(
            fresh,
            "timetable.extra_lesson_proposed",
            "timetable_extra_lessons",
            str(entity.id),
            after={
                "group_id": str(entity.group_id),
                "subject_id": str(entity.subject_id),
                "starts_at": entity.starts_at.isoformat(),
            },
            operation="created",
        )
        fresh_snapshot = PlanningSnapshot(current.repo)
        return ExtraLessonContext(
            request=ExtraLessonRead.model_validate(entity),
            revision=fresh_snapshot.revision(),
            findings=extra_findings(fresh_snapshot, entity.model_dump()),
        )

    return command(
        current,
        actor,
        payload,
        "extra_lesson_proposal",
        UUID(int=0),
        apply,
        permission="timetable.extra.request",
    )


@router.get(
    "/extra-lesson-requests/{request_id}/context", response_model=ExtraLessonContext
)
def extra_request_context(
    request_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, readonly=True)
    permission = (
        "timetable.extra.review"
        if "timetable.extra.review" in actor.permissions
        else "timetable.extra.request"
    )

    def read(fresh: AccessContext) -> ExtraLessonContext:
        row = current.repo.one("timetable_extra_lessons", id=request_id)
        authorize(
            row["created_by"] == fresh.user.id
            or "timetable.extra.review" in fresh.permissions,
            "Návrh patří jinému uživateli.",
        )
        snapshot = PlanningSnapshot(current.repo)
        return ExtraLessonContext(
            request=ExtraLessonRead.model_validate(row),
            revision=snapshot.revision(),
            findings=extra_findings(snapshot, row)
            if row["status"] == "proposed"
            else [],
            history=sorted(
                (
                    ExtraDecisionRead.model_validate(item)
                    for item in current.repo.rows(
                        "timetable_extra_lesson_decisions", extra_lesson_id=request_id
                    )
                ),
                key=lambda item: (item.created_at, str(item.id)),
            ),
        )

    return current.transaction(actor, permission, read)


@router.get("/extra-lesson-requests", response_model=list[ExtraLessonRead])
def extra_requests(
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(session, readonly=True)
    permission = (
        "timetable.extra.review"
        if "timetable.extra.review" in actor.permissions
        else "timetable.extra.request"
    )
    return current.transaction(
        actor,
        permission,
        lambda fresh: sorted(
            [
                row
                for row in current.repo.rows("timetable_extra_lessons")
                if row["created_by"] == fresh.user.id
                or "timetable.extra.review" in fresh.permissions
            ],
            key=lambda row: (row["created_at"], str(row["id"])),
            reverse=True,
        )[offset : offset + limit],
    )


@router.post(
    "/extra-lesson-requests/{request_id}/decision", response_model=ExtraLessonRead
)
def decide_extra(
    request_id: UUID,
    payload: ExtraDecision,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session)
    permission = (
        "timetable.extra.request"
        if payload.decision == "withdraw"
        else "timetable.extra.review"
    )

    def apply(fresh: AccessContext, snapshot: PlanningSnapshot) -> ExtraLessonRead:
        entity = current.repo.entity(ExtraLessonRequests, {"id": request_id})
        old = entity.model_dump()
        if payload.decision == "withdraw":
            authorize(entity.created_by == fresh.user.id, "Stáhnout lze vlastní návrh.")
        if entity.status != (
            "published" if payload.decision == "cancel" else "proposed"
        ):
            fail(
                "extra_lesson_decision_invalid",
                "Stav návrhu neumožňuje toto rozhodnutí.",
                status=entity.status,
                decision=payload.decision,
            )
        if (
            payload.decision in {"publish", "cancel"}
            and instant(entity.starts_at) <= utcnow()
        ):
            fail(
                "extra_lesson_started", "Zahájenou mimořádnou výuku nelze takto změnit."
            )
        if payload.decision == "publish":
            current.user_role(entity.teacher_id, "teacher")
            group = snapshot.one("teaching_groups", id=entity.group_id)
            year = snapshot.one("school_years", id=entity.school_year_id)
            day = instant(entity.starts_at).astimezone(school_zone(snapshot)).date()
            if not (
                group["school_year_id"] == entity.school_year_id
                and year["starts_on"] <= day < year["ends_on"]
            ):
                fail(
                    "extra_lesson_school_year_changed",
                    "Skupina nebo školní rok se změnily.",
                )
            if instant(entity.ends_at).astimezone(school_zone(snapshot)).date() != day:
                fail(
                    "extra_lesson_interval_invalid",
                    "Výuka musí začít a skončit ve stejný den.",
                )
            if entity.required_room_type_code is not None:
                snapshot.one("room_types", code=entity.required_room_type_code)
            findings = extra_findings(snapshot, old)
            if findings:
                fail(
                    "extra_lesson_conflict",
                    "Mimořádná výuka má kolize.",
                    findings=[finding.model_dump(mode="json") for finding in findings],
                )
        entity.status = {
            "publish": "published",
            "reject": "rejected",
            "withdraw": "withdrawn",
            "cancel": "cancelled",
        }[payload.decision]
        entity.decided_by = fresh.user.id
        entity.decided_at = utcnow()
        entity.decision_note = payload.note
        current.repo.add(entity)
        current.repo.add(
            ExtraLessonDecisions(
                extra_lesson_id=entity.id,
                actor_id=fresh.user.id,
                decision=payload.decision,
                note=payload.note,
                created_at=entity.decided_at,
            )
        )
        current.repo.flush()
        current.access.repo.audit(
            fresh,
            "timetable.extra_lesson_decided",
            "timetable_extra_lessons",
            str(entity.id),
            before={"status": old["status"]},
            after={"status": entity.status},
            operation="updated",
        )
        return ExtraLessonRead.model_validate(entity)

    return command(
        current,
        actor,
        payload,
        "extra_lesson_decision",
        request_id,
        apply,
        permission=permission,
    )


@router.get("/extra-lessons", response_model=list[ExtraPublicRead])
def public_extra_lessons(
    actor: CurrentContextDep,
    session: SessionDep,
    date_from: date,
    date_to: date,
    student_id: UUID | None = None,
    include_cancelled: bool = False,
) -> object:
    current = service(session, readonly=True)
    permission = next(
        (
            code
            for code in (
                "timetable.extra.review",
                "timetable.substitute",
                "timetable.edit",
                "timetable.read",
            )
            if code in actor.permissions
        ),
        "timetable.read",
    )

    def read(fresh: AccessContext) -> list[ExtraPublicRead]:
        require(
            date_from < date_to <= date_from + timedelta(days=93), "Neplatné období."
        )
        manager = bool(
            {"timetable.extra.review", "timetable.substitute", "timetable.edit"}
            & fresh.permissions
        )
        if student_id is not None and not manager:
            authorize(
                (fresh.context_type == "student" and fresh.person_id == student_id)
                or fresh.context_type == "parent",
                "Nemáš přístup k rozvrhu žáka.",
            )
        snapshot = PlanningSnapshot(current.repo)
        roster = RosterSnapshot(snapshot)
        classes = LessonClasses(snapshot)
        parent = (
            ParentAccessSnapshot(current.repo, fresh.person_id)
            if fresh.context_type == "parent"
            else None
        )
        zone = school_zone(snapshot)
        visible = []
        for row in snapshot.rows("timetable_extra_lessons"):
            if row["status"] not in (
                {"published", "cancelled"} if include_cancelled else {"published"}
            ):
                continue
            day = instant(row["starts_at"]).astimezone(zone).date()
            if not date_from <= day < date_to:
                continue
            students = roster.students(row["group_id"], day)
            children = (
                parent.students(day=day, school_year_id=row["school_year_id"])
                if parent
                else set()
            )
            if student_id is not None:
                allowed = student_id in students and (
                    manager
                    or (
                        fresh.context_type == "student"
                        and student_id == fresh.person_id
                    )
                    or student_id in children
                )
            else:
                allowed = (
                    manager
                    or (
                        fresh.context_type == "teacher"
                        and row["teacher_id"] == fresh.person_id
                    )
                    or (fresh.context_type == "student" and fresh.person_id in students)
                    or bool(children & students)
                )
            if not allowed:
                continue
            full_group = manager or fresh.context_type == "teacher"
            if not full_group:
                scope = (
                    {fresh.person_id} if fresh.context_type == "student" else children
                )
                if student_id is not None:
                    scope = scope & {student_id}
                students = students & scope
            group = roster.groups[row["group_id"]]
            visible.append(
                row
                | {
                    "classes": classes.for_day(
                        students, day, group, include_source=full_group
                    )
                }
            )
        subjects = referenced_rows(
            current.repo, "subjects", {r["subject_id"] for r in visible}
        )
        teacher_ids = {r["teacher_id"] for r in visible}
        teachers = referenced_rows(snapshot, "people", teacher_ids)
        # sloucene osoby v projekci people chybi, hodina si ponechava puvodni osobu
        teachers.update(
            referenced_rows(current.repo, "persons", teacher_ids - teachers.keys())
        )
        rooms = referenced_rows(
            current.repo, "rooms", {r["room_id"] for r in visible if r["room_id"]}
        )
        output = []
        teacher_absences = snapshot.rows("teacher_unavailability")
        room_absences = snapshot.rows("room_unavailability")
        for row in visible:
            teacher = teachers[row["teacher_id"]]
            unresolved = []
            if row["status"] == "published":
                for code, field, absences in (
                    ("teacher_unavailable", "teacher_id", teacher_absences),
                    ("room_unavailable", "room_id", room_absences),
                ):
                    if row[field] is not None and any(
                        a[field] == row[field]
                        and overlaps(
                            instant(row["starts_at"]),
                            instant(row["ends_at"]),
                            instant(a["starts_at"]),
                            instant(a["ends_at"]),
                        )
                        for a in absences
                    ):
                        unresolved.append(code)
            output.append(
                ExtraPublicRead.model_validate(
                    row
                    | {
                        "group_name": roster.groups[row["group_id"]]["name"],
                        "subject_name": subjects[row["subject_id"]]["name"],
                        "teacher_name": teacher["display_name"]
                        or " ".join(
                            p
                            for p in (teacher["first_name"], teacher["last_name"])
                            if p
                        )
                        or teacher.get("username")
                        or teacher["record_code"],
                        "room_name": rooms.get(row["room_id"], {}).get("name"),
                        "unresolved_reasons": unresolved,
                    }
                )
            )
        return sorted(output, key=lambda row: (row.starts_at, str(row.id)))

    return current.transaction(actor, permission, read)
