from datetime import date, datetime, timedelta
from typing import Any, ClassVar, Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from bod_core.access.service import AccessContext
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import authorize, instant, require
from bod_core.domain.workflows import audit, record_revision
from bod_core.media.service import permitted
from bod_core.modules import definitions, hook_results
from bod_core.operations.configuration import school_zone
from bod_core.operations.schemas import IdempotentCommand
from bod_core.operations.service import digest, reject
from bod_core.users.models import utcnow
from bod_school.repository import RosterSnapshot
from fastapi.encoders import jsonable_encoder
from pydantic import Field
from sqlalchemy import select

from .extra_lessons import extra_row
from .models import CalendarTeachingImpact
from .repository import PlanningSnapshot, resolved_lessons, room_label


def before_event_change(
    repo: Any, actor: AccessContext, old: dict[str, Any], proposed: dict[str, Any]
) -> None:
    active = repo.rows(
        "timetable_calendar_impacts", event_id=old["id"], status="applied"
    )
    if not active:
        return
    targets = proposed.get("target_group_ids")
    base_active = any(row.get("occurrence_id") is None for row in active)
    unchanged = not base_active or (
        instant(proposed["starts_at"]) == instant(old["starts_at"])
        and instant(proposed["ends_at"]) == instant(old["ends_at"])
    )
    require(
        unchanged
        and proposed["timezone"] == old["timezone"]
        and proposed.get("status") in {None, old["status"]}
        and (
            targets is None
            or {str(value) for value in targets} == set(old["target_group_ids"])
        )
        and proposed.get("audience_revision") is None
        and (
            proposed.get("teaching") is None
            or jsonable_encoder(proposed["teaching"]) == old.get("teaching")
        ),
        "Před změnou dotčené akce nejprve odvolejte její dopad do výuky.",
        reason="calendar_teaching_impact_active",
        context={"event_id": str(old["id"])},
    )


def before_occurrence_change(
    repo: Any,
    actor: AccessContext,
    event: dict[str, Any],
    old: dict[str, Any],
    proposed: dict[str, Any],
) -> None:
    active = repo.rows(
        "timetable_calendar_impacts",
        event_id=event["id"],
        occurrence_id=old["id"],
        status="applied",
    )
    require(
        not active
        or (
            instant(proposed["starts_at"]) == instant(old["starts_at"])
            and instant(proposed["ends_at"]) == instant(old["ends_at"])
            and proposed["status"] == old["status"]
        ),
        "Před změnou výskytu nejprve odvolejte jeho dopad do výuky.",
        reason="calendar_teaching_impact_active",
        context={"event_id": str(event["id"]), "occurrence_id": str(old["id"])},
    )


def authorized_event(
    current: Any, fresh: AccessContext, event_id: UUID
) -> dict[str, Any]:
    require(
        "calendar" in definitions,
        "Modul kalendáře není dostupný.",
        reason="calendar_module_unavailable",
    )
    event = current.repo.one("school_events", id=event_id)
    authorize(
        "calendar.manage" in fresh.permissions
        or (
            "calendar.write" in fresh.permissions
            and event["organizer_id"] == fresh.user.id
        ),
        "Náhled vyžaduje oprávnění spravovat událost.",
    )
    return dict(event)


class CalendarEventLessonImpact(DomainRead):
    group_name: str
    subject_name: str
    teacher_name: str
    room_name: str | None = None
    selection_blockers: list[str] = Field(default_factory=list)
    timetable_entry_id: UUID
    lesson_occurrence_id: UUID | None
    has_substitution: bool = False
    scheduled_date: date
    starts_at: datetime
    ends_at: datetime
    group_id: UUID
    subject_id: UUID
    teacher_id: UUID
    room_id: UUID | None
    class_id: UUID | None = None
    escort_conflict: bool = False
    room_conflict: bool = False
    directly_targeted_group: bool
    disposition: Literal["keep", "cancel"] = "keep"
    unaffected_student_count: int = 0
    student_ids: list[UUID] = Field(
        description=(
            "Žáci cílových skupin, kteří k datu hodiny patří také do její skupiny."
        )
    )


class CalendarEventExtraLessonImpact(DomainRead):
    group_name: str
    subject_name: str
    teacher_name: str
    room_name: str | None = None
    selection_blockers: list[str] = Field(default_factory=list)
    extra_lesson_id: UUID
    starts_at: datetime
    ends_at: datetime
    group_id: UUID
    subject_id: UUID
    teacher_id: UUID
    room_id: UUID | None
    class_id: UUID | None = None
    escort_conflict: bool = False
    room_conflict: bool = False
    directly_targeted_group: bool
    disposition: Literal["keep", "cancel"] = "keep"
    unaffected_student_count: int = 0
    student_ids: list[UUID]


class CalendarAttendanceImpact(DomainRead):
    lesson_occurrence_id: UUID | None = None
    extra_lesson_id: UUID | None = None
    entry_id: UUID | None = None
    attendance_count: int | None = None
    restricted: bool


class CalendarReservationImpact(DomainRead):
    reservation_id: UUID | None = None
    room_id: UUID
    restricted: bool


class SelectedEventLesson(DomainInput):
    timetable_entry_id: UUID
    scheduled_date: date


class SourceLesson(DomainRead):
    timetable_version_id: UUID
    timetable_entry_id: UUID
    scheduled_date: date
    starts_at: datetime
    ends_at: datetime
    group_id: UUID
    subject_id: UUID
    teacher_id: UUID
    room_id: UUID | None


class CalendarEventTeachingImpact(DomainRead):
    teaching_mode: str | None = None
    activity: str | None = None
    institution_id: UUID | None = None
    workplace_id: UUID | None = None
    escort_ids: list[UUID] = Field(default_factory=list)
    room_ids: list[UUID] = Field(default_factory=list)
    source_date: date | None = None
    source_total: int = 0
    source_lessons: list[SourceLesson] = Field(default_factory=list)
    target_scope: Literal["base_event", "occurrence"]
    occurrence_id: UUID | None = None
    event_title: str
    starts_at: datetime
    ends_at: datetime
    event_status: str
    confirmation_blockers: list[str] = Field(default_factory=list)
    eligibility_available: bool = False
    selection_checked: bool = False
    selection_revision: str | None = None
    selection_issues: list[dict[str, Any]] = Field(default_factory=list)
    selected_lessons: list[SelectedEventLesson] = Field(default_factory=list)
    selected_extra_lesson_ids: list[UUID] = Field(default_factory=list)
    event_id: UUID
    impact_revision: str = Field(description="Otisk náhledu; není potvrzením změny.")
    matching_scope: Literal[
        "target_groups_and_their_students", "groups_students_and_resources"
    ] = "target_groups_and_their_students"
    audience_basis: Literal["group_membership_on_lesson_date"] = (
        "group_membership_on_lesson_date"
    )
    extra_lessons_included: Literal[True] = True
    timetable_coverage: Literal["complete", "incomplete"]
    uncovered_group_ids: list[UUID] = Field(default_factory=list)
    series_id: UUID | None = None
    outcome: Literal["unavailable", "no_lessons", "affected"]
    preserved_count: int
    cancellation_count: int = 0
    attendance_access: Literal["unavailable", "restricted", "available"]
    reservation_access: Literal["unavailable", "restricted", "available"]
    attendance_included: bool
    reservations_included: bool
    attendance: list[CalendarAttendanceImpact] = Field(default_factory=list)
    reservations: list[CalendarReservationImpact] = Field(default_factory=list)
    confirmation_available: bool = False
    total: int
    offset: int
    limit: int
    lessons: list[CalendarEventLessonImpact]
    extra_total: int
    extra_lessons: list[CalendarEventExtraLessonImpact] = Field(
        description="Samostatná stránka mimořádné výuky používá stejné offset a limit."
    )


class ApplyTeachingImpact(IdempotentCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset(
        {"occurrence_id", "expected_selection_revision"}
    )
    occurrence_id: UUID | None = None
    expected_selection_revision: str | None = Field(
        default=None, pattern=r"^[0-9a-f]{64}$"
    )
    expected_impact_revision: str = Field(pattern=r"^[0-9a-f]{64}$")
    lessons: list[SelectedEventLesson] = Field(default_factory=list, max_length=100)
    extra_lesson_ids: list[UUID] = Field(default_factory=list, max_length=100)
    reason: str = Field(min_length=1, max_length=1000)


class AppliedTeachingChange(DomainRead):
    kind: Literal["lesson", "extra_lesson"]
    record_id: UUID


class TeachingImpactDecision(DomainRead):
    occurrence_id: UUID | None = None
    target_scope: Literal["base_event", "occurrence"] = "base_event"
    id: UUID
    event_id: UUID
    impact_revision: str
    reason: str
    status: Literal["applied", "reverted"]
    changes: list[AppliedTeachingChange]
    created_by: UUID
    created_at: datetime
    reverted_by: UUID | None
    reverted_at: datetime | None


def decision_view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {
        "target_scope": "occurrence" if row.get("occurrence_id") else "base_event",
        "changes": [
            {"kind": item["kind"], "record_id": item["record_id"]}
            for item in row["changes"]
        ],
    }


def calculate_impact(
    current: Any,
    fresh: AccessContext,
    event_id: UUID,
    offset: int,
    limit: int,
    occurrence_id: UUID | None = None,
    *,
    proposal: "EventMovePreview | None" = None,
) -> CalendarEventTeachingImpact:
    base_event = authorized_event(current, fresh, event_id)
    event = dict(base_event)
    occurrence = None
    if occurrence_id is not None:
        occurrence = current.repo.one("school_event_occurrences", id=occurrence_id)
        require(
            occurrence["event_id"] == event_id,
            "Výskyt nepatří k události.",
            reason="calendar_occurrence_event_mismatch",
            context={"field": "occurrence_id"},
        )
        event.update(starts_at=occurrence["starts_at"], ends_at=occurrence["ends_at"])
        if occurrence["status"] != "scheduled":
            event["status"] = "cancelled"
    if proposal:
        event.update(starts_at=proposal.starts_at, ends_at=proposal.ends_at)
    start, end = instant(event["starts_at"]), instant(event["ends_at"])
    require(
        start < end <= start + timedelta(days=31),
        "Náhled podporuje události dlouhé nejvýše 31 dní.",
        reason="calendar_teaching_impact_interval_invalid",
    )
    groups = {UUID(identity) for identity in event["target_group_ids"]}
    context = event.get("teaching") or {}
    escorts = {UUID(identity) for identity in context.get("escort_ids", [])}
    event_rooms = {UUID(identity) for identity in context.get("room_ids", [])}
    group_rows = [
        current.repo.one("teaching_groups", id=identity) for identity in groups
    ]
    year_ids = {row["school_year_id"] for row in group_rows}
    plans = {
        row["id"]: row
        for row in current.repo.rows("teaching_plans")
        if row["school_year_id"] in year_ids
    }
    versions = [
        row
        for row in current.repo.rows("timetable_versions")
        if row["teaching_plan_id"] in plans
        and row["status"] in {"published", "archived"}
        and not row.get("is_fully_replaced", False)
    ]
    coverage_days: set[date] = set()
    source: list[SourceLesson] = []
    if context.get("source_date"):
        source_day = date.fromisoformat(context["source_date"])
        coverage_days.add(source_day)
        source = [
            SourceLesson.model_validate(row)
            for row in resolved_lessons(
                current.repo,
                versions,
                date_from=source_day,
                date_to=source_day + timedelta(days=1),
            )
            if row["group_id"] in groups
        ]
        source.sort(
            key=lambda lesson: (lesson.starts_at, str(lesson.timetable_entry_id))
        )
    roster = RosterSnapshot(current.repo)
    audience_by_day: dict[date, set[UUID]] = {}
    groups_by_id = {row["id"]: row for row in current.repo.rows("teaching_groups")}
    subjects = {row["id"]: row for row in current.repo.rows("subjects")}
    people = {row["id"]: row for row in current.repo.rows("people")}
    rooms_by_id = {row["id"]: row for row in current.repo.rows("rooms")}

    def names(
        group_id: UUID, subject_id: UUID, teacher_id: UUID, room_id: UUID | None
    ) -> dict[str, Any]:
        person = people[teacher_id]
        return {
            "group_name": groups_by_id[group_id]["name"],
            "class_id": groups_by_id[group_id]["source_class_id"],
            "escort_conflict": teacher_id in escorts,
            "room_conflict": room_id in event_rooms,
            "subject_name": subjects[subject_id]["name"],
            "teacher_name": person["display_name"]
            or " ".join(filter(None, [person["first_name"], person["last_name"]]))
            or person["username"],
            "room_name": room_label(rooms_by_id.get(room_id)),
        }

    lessons: list[CalendarEventLessonImpact] = []
    for version in versions:
        zone = ZoneInfo(plans[version["teaching_plan_id"]]["timezone"])
        first = start.astimezone(zone).date()
        last = (end - timedelta(microseconds=1)).astimezone(zone).date()
        for row in resolved_lessons(
            current.repo,
            [version],
            date_from=first,
            date_to=last + timedelta(days=1),
        ):
            if not (
                instant(row["starts_at"]) < end and start < instant(row["ends_at"])
            ):
                continue
            day = row["starts_at"].date()
            if day not in audience_by_day:
                audience_by_day[day] = set().union(
                    *(roster.students(group_id, day) for group_id in groups)
                )
            affected = row["students"] & audience_by_day[day]
            directly_targeted = row["group_id"] in groups
            if not (
                directly_targeted
                or affected
                or row["teacher_id"] in escorts
                or row["room_id"] in event_rooms
            ):
                continue
            lessons.append(
                CalendarEventLessonImpact(
                    **names(
                        row["group_id"],
                        row["subject_id"],
                        row["teacher_id"],
                        row["room_id"],
                    ),
                    timetable_entry_id=row["timetable_entry_id"],
                    lesson_occurrence_id=row["lesson_occurrence_id"],
                    scheduled_date=row["scheduled_date"],
                    has_substitution=row["change_type"] is not None,
                    starts_at=row["starts_at"],
                    ends_at=row["ends_at"],
                    group_id=row["group_id"],
                    subject_id=row["subject_id"],
                    teacher_id=row["teacher_id"],
                    room_id=row["room_id"],
                    directly_targeted_group=directly_targeted,
                    unaffected_student_count=len(row["students"] - affected),
                    student_ids=sorted(affected, key=str),
                )
            )
    lessons.sort(key=lambda item: (item.starts_at, str(item.timetable_entry_id)))
    extras: list[CalendarEventExtraLessonImpact] = []
    extra_table = current.repo.table("timetable_extra_lessons")
    extra_rows = current.repo.db.execute(
        select(extra_table).where(
            extra_table.c.status == "published",
            extra_table.c.school_year_id.in_(year_ids),
            extra_table.c.starts_at < end,
            extra_table.c.ends_at > start,
        )
    ).mappings()
    for extra in extra_rows:
        row = extra_row(current.repo, dict(extra), roster=roster)
        day = row["starts_at"].date()
        if day not in audience_by_day:
            audience_by_day[day] = set().union(
                *(roster.students(group_id, day) for group_id in groups)
            )
        affected = row["students"] & audience_by_day[day]
        directly_targeted = row["group_id"] in groups
        if (
            directly_targeted
            or affected
            or row["teacher_id"] in escorts
            or row["room_id"] in event_rooms
        ):
            extras.append(
                CalendarEventExtraLessonImpact(
                    **names(
                        row["group_id"],
                        row["subject_id"],
                        row["teacher_id"],
                        row["room_id"],
                    ),
                    extra_lesson_id=row["id"],
                    starts_at=row["starts_at"],
                    ends_at=row["ends_at"],
                    group_id=row["group_id"],
                    subject_id=row["subject_id"],
                    teacher_id=row["teacher_id"],
                    room_id=row["room_id"],
                    directly_targeted_group=directly_targeted,
                    unaffected_student_count=len(row["students"] - affected),
                    student_ids=sorted(affected, key=str),
                )
            )
    extras.sort(key=lambda item: (item.starts_at, str(item.extra_lesson_id)))
    all_lessons: list[CalendarEventLessonImpact | CalendarEventExtraLessonImpact] = [
        *lessons,
        *extras,
    ]
    event_zone = school_zone(current.repo)
    first_day = start.astimezone(event_zone).date()
    last_day = (end - timedelta(microseconds=1)).astimezone(event_zone).date()
    coverage_days.update(
        first_day + timedelta(days=index)
        for index in range((last_day - first_day).days + 1)
    )
    assignments = current.repo.rows("teaching_assignments")
    uncovered: set[UUID] = set()
    for group in group_rows:
        group_plan_ids = {
            row["teaching_plan_id"]
            for row in assignments
            if row["group_id"] == group["id"]
        }
        group_versions = [
            row for row in versions if row["teaching_plan_id"] in group_plan_ids
        ]
        year = current.repo.one("school_years", id=group["school_year_id"])
        if any(
            not (year["starts_on"] <= day < year["ends_on"])
            or not any(
                version["valid_from"] <= day
                and (version["valid_to"] is None or day < version["valid_to"])
                for version in group_versions
            )
            for day in coverage_days
        ):
            uncovered.add(group["id"])
    attendance: list[CalendarAttendanceImpact] = []
    attendance_inputs: list[dict[str, Any]] = []
    occurrence_ids = {
        row.lesson_occurrence_id
        for row in lessons
        if row.lesson_occurrence_id is not None
    }
    changes = current.repo.table("lesson_changes")
    substitutions = current.repo.db.execute(
        select(changes)
        .where(changes.c.lesson_occurrence_id.in_(occurrence_ids))
        .order_by(changes.c.id)
    ).mappings()
    if "classbook" in definitions:
        extra_ids = {row.extra_lesson_id for row in extras}
        for entry in current.repo.rows("classbook_entries"):
            if (
                entry["lesson_occurrence_id"] not in occurrence_ids
                and entry["extra_lesson_id"] not in extra_ids
            ):
                continue
            can_read = permitted(
                current, fresh, "classbook_entries", entry["id"], False
            )
            can_count = "classbook.manage" in fresh.permissions or (
                fresh.context_type == "teacher"
                and "attendance.mark" in fresh.permissions
                and entry["actual_teacher_id"] == fresh.person_id
            )
            records = current.repo.rows(
                "attendance_records", classbook_entry_id=entry["id"]
            )
            attendance_inputs.append(
                {
                    "entry_id": entry["id"],
                    "updated_at": entry["updated_at"],
                    "records": sorted(
                        ((row["id"], row["updated_at"]) for row in records),
                        key=lambda pair: str(pair[0]),
                    ),
                }
            )
            attendance.append(
                CalendarAttendanceImpact(
                    lesson_occurrence_id=entry["lesson_occurrence_id"],
                    extra_lesson_id=entry["extra_lesson_id"],
                    entry_id=entry["id"] if can_read else None,
                    attendance_count=len(records) if can_count else None,
                    restricted=not (can_read and can_count),
                )
            )
    reservations: list[CalendarReservationImpact] = []
    reservation_inputs: list[dict[str, Any]] = []
    can_check_rooms = bool(
        fresh.permissions & {"reservations.use", "reservations.manage"}
    )
    if "reservations" in definitions and can_check_rooms:
        rooms = event_rooms | {
            row.room_id for row in all_lessons if row.room_id is not None
        }
        resources = {
            row["id"]: row["room_id"]
            for row in current.repo.rows("reservable_resources")
            if row["room_id"] in rooms
        }
        for row in current.repo.rows("resource_reservations", status="active"):
            if (
                row["resource_id"] in resources
                and instant(row["starts_at"]) < end
                and start < instant(row["ends_at"])
            ):
                reservation_inputs.append(
                    {
                        "id": row["id"],
                        "resource_id": row["resource_id"],
                        "starts_at": row["starts_at"],
                        "ends_at": row["ends_at"],
                        "status": row["status"],
                    }
                )
                visible = permitted(
                    current, fresh, "resource_reservations", row["id"], False
                )
                reservations.append(
                    CalendarReservationImpact(
                        reservation_id=row["id"] if visible else None,
                        room_id=resources[row["resource_id"]],
                        restricted=not visible,
                    )
                )
    attendance.sort(
        key=lambda row: (
            str(row.lesson_occurrence_id or row.extra_lesson_id),
            str(row.entry_id or ""),
        )
    )
    reservations.sort(key=lambda row: (str(row.room_id), str(row.reservation_id or "")))
    recorded = {a.lesson_occurrence_id for a in attendance if a.lesson_occurrence_id}
    recorded_extras = {a.extra_lesson_id for a in attendance if a.extra_lesson_id}
    for lesson in all_lessons:
        if not lesson.directly_targeted_group:
            lesson.selection_blockers.append("calendar_teaching_impact_indirect_group")
        if instant(lesson.starts_at) <= utcnow():
            lesson.selection_blockers.append(
                "calendar_teaching_impact_lesson_not_future"
            )
        if isinstance(lesson, CalendarEventExtraLessonImpact):
            if "timetable.extra.review" not in fresh.permissions:
                lesson.selection_blockers.append(
                    "calendar_teaching_impact_extra_permission"
                )
            if lesson.extra_lesson_id in recorded_extras:
                lesson.selection_blockers.append(
                    "calendar_teaching_impact_classbook_conflict"
                )
        elif lesson.lesson_occurrence_id in recorded:
            lesson.selection_blockers.append(
                "calendar_teaching_impact_classbook_conflict"
            )
    blockers = []
    if context.get("mode") in {"information", "extra_day"}:
        blockers.append("calendar_teaching_impact_no_cancellation")
    if event["status"] != "active":
        blockers.append(
            "calendar_occurrence_cancelled"
            if occurrence and occurrence["status"] != "scheduled"
            else "calendar_event_not_active"
        )
    if uncovered:
        blockers.append("calendar_teaching_impact_coverage_incomplete")
    if "timetable.substitute" not in fresh.permissions:
        blockers.append("calendar_teaching_impact_permission")
    impacts = current.repo.table("timetable_calendar_impacts")
    decisions = (
        current.repo.db.execute(
            select(impacts.c.id, impacts.c.status)
            .where(
                impacts.c.event_id == event_id, impacts.c.occurrence_id == occurrence_id
            )
            .order_by(impacts.c.id)
        )
        .tuples()
        .all()
    )
    if any(status == "applied" for _, status in decisions):
        blockers.append("calendar_teaching_impact_already_applied")
    if not any(not row.selection_blockers for row in all_lessons):
        blockers.append("calendar_teaching_impact_no_applicable_lessons")
    revision = digest(
        {
            "event": base_event,
            "decisions": [tuple(row) for row in decisions],
            "source": [row.model_dump(mode="json") for row in source],
            "actor": fresh.user.id,
            "substitutions": [dict(change) for change in substitutions],
            "permissions": sorted(fresh.permissions),
            "modules": sorted(definitions),
            "occurrence": occurrence,
            "lessons": [row.model_dump(mode="json") for row in lessons],
            "extra_lessons": [row.model_dump(mode="json") for row in extras],
            "uncovered_groups": sorted(uncovered, key=str),
            "attendance": sorted(
                attendance_inputs, key=lambda row: str(row["entry_id"])
            ),
            "reservations": sorted(reservation_inputs, key=lambda row: str(row["id"])),
        }
    )
    return CalendarEventTeachingImpact(
        event_id=event_id,
        impact_revision=revision,
        timetable_coverage="incomplete" if uncovered else "complete",
        uncovered_group_ids=sorted(uncovered, key=str),
        series_id=occurrence["series_id"] if occurrence else None,
        outcome="unavailable"
        if uncovered
        else "affected"
        if all_lessons
        else "no_lessons",
        preserved_count=len(all_lessons),
        attendance_access="unavailable"
        if "classbook" not in definitions
        else "restricted"
        if not (fresh.permissions & {"classbook.manage", "attendance.mark"})
        or any(item.restricted for item in attendance)
        else "available",
        reservation_access="unavailable"
        if "reservations" not in definitions
        else "restricted"
        if not can_check_rooms or any(booking.restricted for booking in reservations)
        else "available",
        attendance_included="classbook" in definitions,
        reservations_included="reservations" in definitions and can_check_rooms,
        attendance=attendance,
        reservations=reservations,
        target_scope="occurrence" if occurrence_id else "base_event",
        occurrence_id=occurrence_id,
        matching_scope="groups_students_and_resources"
        if escorts or event_rooms
        else "target_groups_and_their_students",
        teaching_mode=context.get("mode"),
        activity=context.get("activity"),
        institution_id=context.get("institution_id"),
        workplace_id=context.get("workplace_id"),
        escort_ids=sorted(escorts, key=str),
        room_ids=sorted(event_rooms, key=str),
        source_date=context.get("source_date"),
        source_total=len(source),
        source_lessons=source[offset : offset + limit],
        event_title=event["title"],
        starts_at=event["starts_at"],
        ends_at=event["ends_at"],
        event_status=event["status"],
        eligibility_available=not blockers,
        confirmation_available=False,
        confirmation_blockers=blockers
        or ["calendar_teaching_impact_selection_required"],
        total=len(lessons),
        offset=offset,
        limit=limit,
        lessons=lessons[offset : offset + limit],
        extra_total=len(extras),
        extra_lessons=extras[offset : offset + limit],
    )


def selected_revision(payload: Any, impact_revision: str) -> str:
    return digest(
        {
            "impact_revision": impact_revision,
            "occurrence_id": payload.occurrence_id,
            "lessons": sorted(
                [
                    (row.timetable_entry_id, row.scheduled_date)
                    for row in payload.lessons
                ],
                key=lambda row: (str(row[0]), row[1]),
            ),
            "extra_lesson_ids": sorted(payload.extra_lesson_ids, key=str),
            "reason": payload.reason,
        }
    )


def persist_selected_impact(
    current: Any,
    fresh: AccessContext,
    event_id: UUID,
    payload: ApplyTeachingImpact,
) -> dict[str, Any]:
    from bod_core.modules import hook_results

    from .models import ExtraLessonDecisions, ExtraLessonRequests
    from .schemas import LessonChangesCreate
    from .substitution import BatchLessonChanges, persist_changes

    preview = calculate_impact(
        current, fresh, event_id, 0, 10000, payload.occurrence_id
    )
    if preview.impact_revision != payload.expected_impact_revision:
        reject(
            "calendar_teaching_impact_stale",
            "Podklady akce nebo výuky se změnily.",
            current_revision=preview.impact_revision,
        )
    if (
        payload.expected_selection_revision is not None
        and payload.expected_selection_revision
        != selected_revision(payload, preview.impact_revision)
    ):
        reject(
            "calendar_teaching_impact_selection_stale",
            "Vybraný plán neodpovídá ověřenému náhledu.",
        )
    require(
        preview.eligibility_available,
        "Dopad nelze nyní potvrdit.",
        reason="calendar_teaching_impact_unavailable",
        context={"blockers": preview.confirmation_blockers},
    )
    require(
        preview.total <= 10000 and preview.extra_total <= 10000,
        "Rozsah dopadu je příliš velký.",
        reason="calendar_teaching_impact_limit",
        context={"field": "lessons", "limit": 10000},
    )
    selected = {(row.timetable_entry_id, row.scheduled_date) for row in payload.lessons}
    extras = set(payload.extra_lesson_ids)
    require(
        len(selected) == len(payload.lessons)
        and len(extras) == len(payload.extra_lesson_ids)
        and 0 < len(selected) + len(extras) <= 100,
        "Vyberte různé hodiny v rozsahu nejvýše 100.",
        reason="calendar_teaching_impact_selection_invalid",
        context={"field": "lessons", "limit": 100},
    )
    available = {
        (row.timetable_entry_id, row.scheduled_date): row for row in preview.lessons
    }
    extra_available = {row.extra_lesson_id: row for row in preview.extra_lessons}
    require(
        selected <= set(available) and extras <= set(extra_available),
        "Výběr obsahuje hodinu mimo náhled.",
        reason="calendar_teaching_impact_selection_invalid",
        context={
            "field": "lessons" if not selected <= set(available) else "extra_lesson_ids"
        },
    )
    require(
        all(
            available[key].directly_targeted_group
            and instant(available[key].starts_at) > utcnow()
            for key in selected
        )
        and all(
            extra_available[key].directly_targeted_group
            and instant(extra_available[key].starts_at) > utcnow()
            for key in extras
        ),
        "Zrušit lze pouze budoucí výuku přímo cílových skupin.",
        reason="calendar_teaching_impact_scope_invalid",
    )
    require(
        not any(
            "calendar_teaching_impact_classbook_conflict"
            in available[key].selection_blockers
            for key in selected
        ),
        "Výuka již má zápis v třídnici.",
        reason="calendar_teaching_impact_classbook_conflict",
    )
    if extras:
        require(
            "timetable.extra.review" in fresh.permissions,
            "Chybí oprávnění rozhodnout o mimořádné výuce.",
            reason="calendar_teaching_impact_extra_permission",
            context={"field": "extra_lesson_ids"},
        )
        current.access.require(fresh, "timetable.extra.review")
    for identity in extras:
        if "classbook" in definitions:
            require(
                not current.repo.rows("classbook_entries", extra_lesson_id=identity),
                "Mimořádná výuka již má zápis v třídnici.",
                reason="calendar_teaching_impact_classbook_conflict",
            )
    if payload.expected_selection_revision is None:
        reject(
            "calendar_teaching_impact_selection_stale",
            "Před potvrzením ověřte výběr hodin v náhledu.",
        )
    changes = []
    old_by_occurrence: dict[UUID, dict[str, Any] | None] = {}
    requested: list[LessonChangesCreate] = []
    for key in sorted(selected, key=lambda value: (str(value[0]), value[1])):
        lesson = available[key]
        occurrence_id = lesson.lesson_occurrence_id
        if occurrence_id is None:
            resolved = hook_results(
                "school.resolve_lesson_reference",
                current.repo,
                fresh,
                {"group_id": lesson.group_id, "subject_id": lesson.subject_id},
                None,
                lesson.timetable_entry_id,
                lesson.scheduled_date,
            )
            require(
                len(resolved) == 1 and isinstance(resolved[0], UUID),
                "Hodinu nelze připravit.",
                reason="calendar_teaching_impact_lesson_unavailable",
                context={
                    "field": "lessons",
                    "timetable_entry_id": str(lesson.timetable_entry_id),
                },
            )
            occurrence_id = resolved[0]
        old = current.repo.rows("lesson_changes", lesson_occurrence_id=occurrence_id)
        old_by_occurrence[occurrence_id] = old[0] if old else None
        requested.append(
            LessonChangesCreate(
                lesson_occurrence_id=occurrence_id,
                change_type="cancelled",
                note="Školní akce.",
            )
        )
    if requested:
        snapshot = PlanningSnapshot(current.repo)
        result = persist_changes(
            current,
            fresh,
            snapshot,
            BatchLessonChanges(
                command_id=payload.command_id,
                expected_revision=snapshot.revision(),
                changes=requested,
            ),
        )
        for item in result.changes:
            row = current.repo.one("lesson_changes", id=item.id)
            changes.append(
                {
                    "kind": "lesson",
                    "record_id": item.lesson_occurrence_id,
                    "change_id": item.id,
                    "before": old_by_occurrence[item.lesson_occurrence_id],
                    "after_revision": record_revision(row),
                }
            )
    for identity in sorted(extras, key=str):
        entity = current.repo.entity(ExtraLessonRequests, {"id": identity})
        before = entity.model_dump()
        require(
            entity.status == "published" and instant(entity.starts_at) > utcnow(),
            "Mimořádná výuka již není dostupná.",
            reason="calendar_teaching_impact_extra_unavailable",
            context={"field": "extra_lesson_ids", "extra_lesson_id": str(identity)},
        )
        (
            entity.status,
            entity.decided_by,
            entity.decided_at,
            entity.decision_note,
        ) = "cancelled", fresh.user.id, utcnow(), "Školní akce."
        current.repo.add(entity)
        current.repo.add(
            ExtraLessonDecisions(
                extra_lesson_id=identity,
                actor_id=fresh.user.id,
                decision="cancel",
                note="Školní akce.",
                created_at=entity.decided_at,
            )
        )
        current.repo.flush()
        current.access.repo.audit(
            fresh,
            "timetable.extra_lesson_decided",
            "timetable_extra_lessons",
            str(identity),
            before={"status": before["status"]},
            after={"status": "cancelled"},
            operation="updated",
        )
        changes.append(
            {
                "kind": "extra_lesson",
                "record_id": identity,
                "before": before,
                "after_revision": record_revision(entity.model_dump()),
            }
        )
    decision = CalendarTeachingImpact(
        event_id=event_id,
        occurrence_id=payload.occurrence_id,
        impact_revision=preview.impact_revision,
        reason=payload.reason,
        changes=jsonable_encoder(changes),
        created_by=fresh.user.id,
    )
    current.repo.add(decision)
    current.repo.flush()
    audit(current, fresh, "timetable.calendar_impact_applied", decision)
    return TeachingImpactDecision.model_validate(
        decision_view(decision.model_dump())
    ).model_dump(mode="json")


class RevertTeachingImpact(IdempotentCommand):
    reason: str = Field(min_length=1, max_length=1000)


class TeachingImpactSelectionPreview(DomainInput):
    occurrence_id: UUID | None = None
    lessons: list[SelectedEventLesson] = Field(default_factory=list, max_length=100)
    extra_lesson_ids: list[UUID] = Field(default_factory=list, max_length=100)
    expected_impact_revision: str | None = Field(
        default=None, pattern=r"^[0-9a-f]{64}$"
    )
    reason: str = Field(min_length=1, max_length=1000)


class EventMovePreview(DomainInput):
    occurrence_id: UUID | None = None
    starts_at: datetime
    ends_at: datetime
    room_ids: list[UUID] = Field(default_factory=list, max_length=100)


class LinkedReservationMove(DomainRead):
    reservation_id: UUID
    revision: str
    proposed_start: datetime
    proposed_end: datetime
    available_quantity: int
    verified: bool
    reasons: list[str]
    can_move: bool


class EventMovePlan(DomainRead):
    reservation_moves: list[LinkedReservationMove]
    event_revision: str
    occurrence_revision: str | None
    proposal_revision: str
    teaching: CalendarEventTeachingImpact | None
    timetable_decision: Literal["substitution_review", "permission_required", "blocked"]
    reservation_decision: Literal[
        "disabled", "permission_required", "conflict", "review", "not_requested"
    ]
    reservation_revisions: dict[UUID, str]
    conflicting_rooms: list[UUID]
    event_owner: Literal["calendar.write", "calendar.manage"]
    teaching_owner: Literal["timetable.substitute"] = "timetable.substitute"
    reservation_owner: Literal["reservations.manage"] = "reservations.manage"
    applied: Literal[False] = False


def move_plan(
    current: Any, fresh: AccessContext, event_id: UUID, payload: EventMovePreview
) -> EventMovePlan:
    event = authorized_event(current, fresh, event_id)
    start, end = payload.starts_at, payload.ends_at
    require(
        start.tzinfo is not None
        and end.tzinfo is not None
        and start < end <= start + timedelta(days=31),
        "Neplatné období přesunu.",
        reason="calendar_teaching_impact_interval_invalid",
    )
    occurrence = None
    if payload.occurrence_id:
        occurrence = current.repo.one(
            "school_event_occurrences", id=payload.occurrence_id
        )
        require(
            occurrence["event_id"] == event_id,
            "Výskyt nepatří k události.",
            reason="calendar_occurrence_event_mismatch",
        )
    teaching = None
    if fresh.permissions & {"timetable.edit", "timetable.substitute"}:
        teaching = calculate_impact(
            current, fresh, event_id, 0, 100, payload.occurrence_id, proposal=payload
        )
    conflicts = set()
    revisions: dict[UUID, str] = {}
    moves: list[LinkedReservationMove] = []
    decision: Literal[
        "disabled", "permission_required", "conflict", "review", "not_requested"
    ]
    if "reservations" not in definitions:
        decision = "disabled"
    elif not fresh.permissions & {"reservations.use", "reservations.manage"}:
        decision = "permission_required"
    else:
        resources = {
            r["id"]: r["room_id"]
            for r in current.repo.rows("reservable_resources")
            if r["room_id"] is not None
        }
        if payload.occurrence_id:
            for batch in hook_results(
                "calendar.reservation_moves",
                current.repo,
                fresh,
                payload.occurrence_id,
                start,
                end,
            ):
                for item in batch:
                    moves.append(LinkedReservationMove.model_validate(item))
                    revisions[item.reservation_id] = item.revision
                    if not item.can_move and item.resource_id in resources:
                        conflicts.add(resources[item.resource_id])
        rooms = set(payload.room_ids)
        if rooms:
            for booking in current.repo.rows("resource_reservations", status="active"):
                room = resources.get(booking["resource_id"])
                if room not in rooms or (
                    occurrence
                    and booking["event_occurrence_id"] == payload.occurrence_id
                ):
                    continue
                if instant(booking["starts_at"]) < end and start < instant(
                    booking["ends_at"]
                ):
                    conflicts.add(room)
        decision = (
            "conflict"
            if conflicts or any(not item.can_move for item in moves)
            else "review"
            if rooms or moves
            else "not_requested"
        )
    return EventMovePlan(
        reservation_moves=moves,
        event_revision=record_revision(event),
        occurrence_revision=record_revision(occurrence) if occurrence else None,
        proposal_revision=digest(
            [
                event,
                occurrence,
                payload.model_dump(),
                teaching.impact_revision if teaching else None,
                sorted(conflicts),
                [item.model_dump() for item in moves],
                decision,
            ]
        ),
        teaching=teaching,
        timetable_decision="permission_required"
        if teaching is None
        else "blocked"
        if teaching.confirmation_blockers
        else "substitution_review",
        reservation_decision=decision,
        reservation_revisions=revisions,
        conflicting_rooms=sorted(conflicts),
        event_owner="calendar.manage"
        if "calendar.manage" in fresh.permissions
        else "calendar.write",
    )
