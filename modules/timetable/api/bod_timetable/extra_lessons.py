from datetime import date, datetime, timedelta
from typing import Any, Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainRead
from bod_core.domain.services import authorize, instant, overlaps, require
from bod_core.modules import hook_results
from bod_core.operations.configuration import school_zone
from bod_core.users.models import utcnow
from bod_school.parent_access import ParentAccessSnapshot
from bod_school.repository import RosterSnapshot
from fastapi import APIRouter, Query
from pydantic import Field

from .checks import COLLISION_MESSAGES, TimetableIssue, collision_codes
from .models import ExtraLessonDecisions, ExtraLessonRequests
from .planning import command, fail
from .planning_router import router as base_router
from .planning_router import service
from .planning_schemas import PlanningCommand
from .repository import PlanningSnapshot, referenced_rows, resolved_lessons

router = APIRouter(
    prefix=base_router.prefix,
    tags=["extra lessons"],
    dependencies=base_router.dependencies,
    responses=base_router.responses,
)


class ExtraProposal(PlanningCommand):
    group_id: UUID
    subject_id: UUID
    teacher_id: UUID
    room_id: UUID | None = None
    required_room_type_code: str | None = Field(default=None, max_length=50)
    starts_at: datetime
    ends_at: datetime
    note: str | None = Field(default=None, max_length=10000)


class ExtraDecision(PlanningCommand):
    decision: Literal["publish", "reject", "withdraw", "cancel"]
    note: str | None = Field(default=None, max_length=10000)


class ExtraLessonRead(DomainRead):
    id: UUID
    school_year_id: UUID
    group_id: UUID
    subject_id: UUID
    teacher_id: UUID
    room_id: UUID | None
    required_room_type_code: str | None
    starts_at: datetime
    ends_at: datetime
    note: str | None
    status: Literal["proposed", "published", "rejected", "withdrawn", "cancelled"]
    created_by: UUID
    decided_by: UUID | None
    decision_note: str | None
    created_at: datetime
    decided_at: datetime | None


class ExtraDecisionRead(DomainRead):
    id: UUID
    extra_lesson_id: UUID
    actor_id: UUID
    decision: Literal["publish", "reject", "withdraw", "cancel"]
    note: str | None
    created_at: datetime


class ExtraLessonContext(DomainRead):
    request: ExtraLessonRead
    revision: str
    findings: list[TimetableIssue]
    history: list[ExtraDecisionRead] = Field(default_factory=list)


class ExtraPublicRead(DomainRead):
    id: UUID
    school_year_id: UUID
    group_id: UUID
    group_name: str
    subject_id: UUID
    subject_name: str
    teacher_id: UUID
    teacher_name: str
    room_id: UUID | None
    room_name: str | None
    starts_at: datetime
    ends_at: datetime
    status: Literal["published", "cancelled"]
    unresolved_reasons: list[Literal["teacher_unavailable", "room_unavailable"]] = (
        Field(default_factory=list)
    )


def extra_row(
    repo: DomainRepository,
    row: dict[str, Any],
    *,
    roster: RosterSnapshot | None = None,
    zone: ZoneInfo | None = None,
) -> dict[str, Any]:
    zone = zone or school_zone(repo)
    start = instant(row["starts_at"]).astimezone(zone)
    end = instant(row["ends_at"]).astimezone(zone)
    day = start.date()
    return row | {
        "timetable_entry_id": row["id"],
        "extra_lesson_id": row["id"],
        "starts_at": start,
        "ends_at": end,
        "students": (roster or RosterSnapshot(repo)).students(row["group_id"], day),
    }


def regular_extra_collisions(
    repo: DomainRepository,
    lessons: list[dict[str, Any]],
    extras: list[dict[str, Any]] | None = None,
) -> list[TimetableIssue]:
    extras = (
        extras
        if extras is not None
        else repo.rows("timetable_extra_lessons", status="published")
    )
    if not extras or not lessons:
        return []
    zone = school_zone(repo)
    roster = RosterSnapshot(repo)
    ordered_lessons = sorted(lessons, key=lambda row: instant(row["starts_at"]))
    active: list[dict[str, Any]] = []
    index = 0
    result = []
    for extra in sorted(extras, key=lambda row: instant(row["starts_at"])):
        candidate = extra_row(repo, extra, roster=roster, zone=zone)
        while index < len(ordered_lessons) and instant(
            ordered_lessons[index]["starts_at"]
        ) < instant(candidate["ends_at"]):
            active.append(ordered_lessons[index])
            index += 1
        active = [
            lesson
            for lesson in active
            if instant(lesson["ends_at"]) > instant(candidate["starts_at"])
        ]
        for lesson in active:
            if not overlaps(
                instant(lesson["starts_at"]),
                instant(lesson["ends_at"]),
                instant(candidate["starts_at"]),
                instant(candidate["ends_at"]),
            ):
                continue
            shared = len(lesson["students"] & candidate["students"])
            for code in collision_codes(lesson, candidate, shared):
                result.append(
                    TimetableIssue(
                        code=code,
                        message=COLLISION_MESSAGES[code],
                        entry_ids=[lesson["timetable_entry_id"]],
                        extra_lesson_ids=[candidate["id"]],
                        teacher_id=candidate["teacher_id"]
                        if code == "teacher_collision"
                        else None,
                        room_id=candidate["room_id"]
                        if code == "room_collision"
                        else None,
                        shared_student_count=shared,
                        first_date=candidate["starts_at"].date(),
                    )
                )
    return result


def extra_findings(repo: DomainRepository, row: dict[str, Any]) -> list[TimetableIssue]:
    from .lunch import lunch_results
    from .mobility import transfer_issues

    zone = school_zone(repo)
    roster = RosterSnapshot(repo)
    candidate = extra_row(repo, row, roster=roster, zone=zone)
    day = candidate["starts_at"].date()
    lessons = resolved_lessons(
        repo, date_from=day - timedelta(days=1), date_to=day + timedelta(days=2)
    )
    issues = regular_extra_collisions(repo, lessons, [row])
    other_extras = [
        extra_row(repo, other, roster=roster, zone=zone)
        for other in repo.rows("timetable_extra_lessons", status="published")
        if other["id"] != row["id"]
        and instant(other["starts_at"]).astimezone(zone).date() == day
    ]
    for other_row in other_extras:
        if overlaps(
            instant(candidate["starts_at"]),
            instant(candidate["ends_at"]),
            instant(other_row["starts_at"]),
            instant(other_row["ends_at"]),
        ):
            shared = len(candidate["students"] & other_row["students"])
            for code in collision_codes(candidate, other_row, shared):
                issues.append(
                    TimetableIssue(
                        code=code,
                        message=COLLISION_MESSAGES[code],
                        extra_lesson_ids=sorted([row["id"], other_row["id"]], key=str),
                        first_date=day,
                        shared_student_count=shared,
                    )
                )
    issues.extend(
        issue
        for issue in transfer_issues(
            repo, [*lessons, *other_extras, candidate], include_warnings=False
        )
        if row["id"] in issue.extra_lesson_ids
    )
    snapshot = repo if isinstance(repo, PlanningSnapshot) else PlanningSnapshot(repo)
    simulated = snapshot.with_entries(snapshot.rows("timetable_entries"))
    simulated.data = simulated.data | {
        "timetable_extra_lessons": [
            item
            for item in snapshot.rows("timetable_extra_lessons")
            if item["id"] != row["id"]
        ]
        + [row | {"status": "published"}]
    }
    plans = {plan["id"]: plan for plan in simulated.rows("teaching_plans")}
    versions = [
        version
        for version in simulated.rows("timetable_versions")
        if version["status"] in {"published", "archived"}
        and not version.get("is_fully_replaced", False)
        and plans[version["teaching_plan_id"]]["school_year_id"]
        == row["school_year_id"]
    ]
    scoped_lessons = resolved_lessons(
        simulated,
        versions,
        date_from=day - timedelta(days=1),
        date_to=day + timedelta(days=2),
    )
    lunch_issues, _breaks, _results = lunch_results(
        simulated,
        scoped_lessons,
        scoped_versions=versions,
        date_from=day - timedelta(days=1),
        date_to=day + timedelta(days=2),
    )
    issues.extend(
        issue for issue in lunch_issues if row["id"] in issue.extra_lesson_ids
    )
    for table, field, code in (
        ("teacher_unavailability", "teacher_id", "teacher_unavailable"),
        ("room_unavailability", "room_id", "room_unavailable"),
    ):
        if candidate[field] is not None and any(
            item[field] == candidate[field]
            and overlaps(
                instant(candidate["starts_at"]),
                instant(candidate["ends_at"]),
                instant(item["starts_at"]),
                instant(item["ends_at"]),
            )
            for item in repo.rows(table)
        ):
            issues.append(
                TimetableIssue(
                    code=code,
                    message=code,
                    extra_lesson_ids=[row["id"]],
                    first_date=day,
                )
            )
    if candidate["room_id"] is not None:
        room = repo.one("rooms", id=candidate["room_id"])
        if not room["is_active"]:
            issues.append(
                TimetableIssue(
                    code="room_inactive",
                    message="room_inactive",
                    extra_lesson_ids=[row["id"]],
                    room_id=room["id"],
                )
            )
        if room["capacity"] < len(candidate["students"]):
            issues.append(
                TimetableIssue(
                    code="room_capacity",
                    message="room_capacity",
                    extra_lesson_ids=[row["id"]],
                    room_id=room["id"],
                    room_capacity=room["capacity"],
                    student_count=len(candidate["students"]),
                )
            )
        if (
            candidate["required_room_type_code"] is not None
            and room["room_type_code"] != candidate["required_room_type_code"]
        ):
            issues.append(
                TimetableIssue(
                    code="room_type",
                    message="room_type",
                    extra_lesson_ids=[row["id"]],
                    room_id=room["id"],
                    required_room_type_code=candidate["required_room_type_code"],
                    actual_room_type_code=room["room_type_code"],
                )
            )
    elif candidate["required_room_type_code"] is not None:
        issues.append(
            TimetableIssue(
                code="room_missing",
                message="room_missing",
                extra_lesson_ids=[row["id"]],
            )
        )
    for findings in hook_results("timetable.additional_issues", repo, [candidate]):
        for finding in findings:
            issues.append(
                TimetableIssue.model_validate(
                    finding | {"entry_ids": [], "extra_lesson_ids": [row["id"]]}
                )
            )
    return [issue.model_copy(update={"student_ids": []}) for issue in issues]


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
                (fresh.context_type == "student" and fresh.user.id == student_id)
                or fresh.context_type == "parent",
                "Nemáš přístup k rozvrhu žáka.",
            )
        snapshot = PlanningSnapshot(current.repo)
        roster = RosterSnapshot(snapshot)
        parent = (
            ParentAccessSnapshot(current.repo, fresh.user.id)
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
                    or (fresh.context_type == "student" and student_id == fresh.user.id)
                    or student_id in children
                )
            else:
                allowed = (
                    manager
                    or (
                        fresh.context_type == "teacher"
                        and row["teacher_id"] == fresh.user.id
                    )
                    or (fresh.context_type == "student" and fresh.user.id in students)
                    or bool(children & students)
                )
            if allowed:
                visible.append(row)
        groups = referenced_rows(
            current.repo, "teaching_groups", {r["group_id"] for r in visible}
        )
        subjects = referenced_rows(
            current.repo, "subjects", {r["subject_id"] for r in visible}
        )
        users = referenced_rows(
            current.repo, "users", {r["teacher_id"] for r in visible}
        )
        rooms = referenced_rows(
            current.repo, "rooms", {r["room_id"] for r in visible if r["room_id"]}
        )
        output = []
        teacher_absences = snapshot.rows("teacher_unavailability")
        room_absences = snapshot.rows("room_unavailability")
        for row in visible:
            user = users[row["teacher_id"]]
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
                        "group_name": groups[row["group_id"]]["name"],
                        "subject_name": subjects[row["subject_id"]]["name"],
                        "teacher_name": user["display_name"]
                        or " ".join(
                            p for p in (user["first_name"], user["last_name"]) if p
                        )
                        or user["username"],
                        "room_name": rooms.get(row["room_id"], {}).get("name"),
                        "unresolved_reasons": unresolved,
                    }
                )
            )
        return sorted(output, key=lambda row: (row.starts_at, str(row.id)))

    return current.transaction(actor, permission, read)
