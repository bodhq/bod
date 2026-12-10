from collections import defaultdict
from dataclasses import replace
from datetime import date, datetime, time, timedelta
from typing import Annotated, Any, Literal
from uuid import UUID

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.services import authorize, instant, overlaps, require
from bod_core.operations.service import digest, reject
from bod_school.bulk_enrollment import EnrollmentTransferPreviewRequest
from fastapi import APIRouter, Depends, Query
from pydantic import Field

from .models import LessonChanges
from .publication import PublicationErrorResponse
from .repository import referenced_rows, resolved_lessons
from .resources import RESOURCES
from .schemas import (
    LessonChangesCreate,
    LessonChangesRead,
    LessonOccurrencesCreate,
    LessonOccurrencesRead,
    TeachingCycleStepsRead,
    TeachingCycleWeeksRead,
    TeachingPlanCalendarWeeksRead,
    TimeSlotsRead,
    TimetableEntriesRead,
    TimetableVersionsRead,
)
from .services import TimetableService

router = APIRouter(
    prefix="/timetable",
    tags=["timetable workflows"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class CloseVersion(DomainInput):
    valid_to: date


class CloneVersion(DomainInput):
    name: str = Field(min_length=1, max_length=150)
    plan_name: str = Field(min_length=1, max_length=150)


class EnrollmentTeachingImpactRequest(EnrollmentTransferPreviewRequest):
    expected_preview_revision: str = Field(pattern=r"^[0-9a-f]{64}$")
    date_from: date
    date_to: date


class EnrollmentTeachingImpactItem(DomainRead):
    timetable_entry_id: UUID
    lesson_occurrence_id: UUID | None
    scheduled_date: date
    starts_at: datetime
    ends_at: datetime
    group_id: UUID
    group_name: str
    subject_id: UUID
    subject_name: str
    leaving_student_ids: list[UUID]
    joining_student_ids: list[UUID]


class EnrollmentTeachingImpactRead(DomainRead):
    preview_revision: str
    preview_confirmation_available: bool
    teaching_revision: str = Field(
        description=(
            "Otisk rozvrhu pro tento náhled; potvrzení přesunu jej "
            "samostatně neověřuje."
        )
    )
    date_from: date
    date_to: date
    coverage_complete: bool = Field(
        description="Zda publikované nebo archivované verze pokrývají celé období."
    )
    total: int
    offset: int
    limit: int
    lessons: list[EnrollmentTeachingImpactItem]


@router.post("/enrollment-teaching-impact", response_model=EnrollmentTeachingImpactRead)
def enrollment_teaching_impact(
    payload: EnrollmentTeachingImpactRequest,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    from bod_school.bulk_enrollment import calculate_preview
    from bod_school.domain_service import SchoolDomainService
    from bod_school.resources import RESOURCES as SCHOOL_RESOURCES

    current = service(session, "timetable_versions")

    def read(fresh: AccessContext) -> EnrollmentTeachingImpactRead:
        authorize(
            bool({"timetable.edit", "timetable.substitute"} & fresh.permissions),
            "Dopad vyžaduje oprávnění k celoškolnímu rozvrhu.",
        )
        require(
            payload.effective_on
            <= payload.date_from
            < payload.date_to
            <= payload.date_from + timedelta(days=93),
            "Období musí začít nejdříve dnem přesunu a trvat nejvýše 93 dní.",
            reason="school_bulk_teaching_interval_invalid",
        )
        request = EnrollmentTransferPreviewRequest.model_validate(
            payload.model_dump(
                exclude={"expected_preview_revision", "date_from", "date_to"}
            )
        )
        school = SchoolDomainService(session, SCHOOL_RESOURCES[0])
        preview = calculate_preview(school, request)
        if preview.preview_revision != payload.expected_preview_revision:
            reject(
                "stale_preview",
                "Podklady se změnily; zkontroluj nový náhled přesunů.",
                expected_revision=payload.expected_preview_revision,
                current_revision=preview.preview_revision,
            )
        require(
            payload.date_to <= preview.planned_until,
            "Období musí skončit nejpozději s daným školním rokem.",
            reason="school_bulk_teaching_interval_invalid",
        )
        leaving: dict[UUID, list[tuple[UUID, date, date]]] = defaultdict(list)
        joining: dict[UUID, list[tuple[UUID, date, date]]] = defaultdict(list)
        for transfer in preview.rows:
            for group in transfer.leaving_groups:
                leaving[group.group_id].append(
                    (transfer.student_id, group.valid_from, group.valid_to)
                )
            for group in transfer.joining_groups:
                joining[group.group_id].append(
                    (transfer.student_id, group.valid_from, group.valid_to)
                )
        group_ids = set(leaving) | set(joining)
        groups = {row["id"]: row for row in current.repo.rows("teaching_groups")}
        subjects = {row["id"]: row for row in current.repo.rows("subjects")}
        plans = {
            row["id"]
            for row in current.repo.rows(
                "teaching_plans", school_year_id=request.school_year_id
            )
        }
        versions = [
            row
            for row in current.repo.rows("timetable_versions")
            if row["teaching_plan_id"] in plans
            and row["status"] in {"published", "archived"}
            and not row.get("is_fully_replaced", False)
        ]
        year = current.repo.one("school_years", id=request.school_year_id)
        windows = sorted(
            (
                max(version["valid_from"] or year["starts_on"], year["starts_on"]),
                min(version["valid_to"] or year["ends_on"], year["ends_on"]),
            )
            for version in versions
            if version["valid_from"] is not None
        )
        covered_until = payload.date_from
        for start, end in windows:
            if end <= covered_until:
                continue
            if start > covered_until:
                break
            covered_until = end
            if covered_until >= payload.date_to:
                break
        lessons = []
        for row in resolved_lessons(
            current.repo,
            versions,
            date_from=payload.date_from,
            date_to=payload.date_to,
        ):
            if row["group_id"] not in group_ids:
                continue
            day = row["starts_at"].date()
            leaving_ids = sorted(
                {
                    identity
                    for identity, valid_from, valid_to in leaving[row["group_id"]]
                    if valid_from <= day < valid_to
                },
                key=str,
            )
            joining_ids = sorted(
                {
                    identity
                    for identity, valid_from, valid_to in joining[row["group_id"]]
                    if valid_from <= day < valid_to
                },
                key=str,
            )
            if not leaving_ids and not joining_ids:
                continue
            lessons.append(
                EnrollmentTeachingImpactItem(
                    timetable_entry_id=row["timetable_entry_id"],
                    lesson_occurrence_id=row["lesson_occurrence_id"],
                    scheduled_date=row["scheduled_date"],
                    starts_at=row["starts_at"],
                    ends_at=row["ends_at"],
                    group_id=row["group_id"],
                    group_name=groups[row["group_id"]]["name"],
                    subject_id=row["subject_id"],
                    subject_name=subjects[row["subject_id"]]["name"],
                    leaving_student_ids=leaving_ids,
                    joining_student_ids=joining_ids,
                )
            )
        lessons.sort(key=lambda item: (item.starts_at, str(item.timetable_entry_id)))
        return EnrollmentTeachingImpactRead(
            preview_revision=preview.preview_revision,
            preview_confirmation_available=preview.confirmation_available,
            teaching_revision=digest([row.model_dump(mode="json") for row in lessons]),
            date_from=payload.date_from,
            date_to=payload.date_to,
            coverage_complete=covered_until >= payload.date_to,
            total=len(lessons),
            offset=offset,
            limit=limit,
            lessons=lessons[offset : offset + limit],
        )

    return current.transaction(actor, "school.manage", read)


class ScheduleClass(DomainRead):
    id: UUID
    name: str


class ScheduleLesson(DomainRead):
    timetable_entry_id: UUID
    lesson_occurrence_id: UUID | None
    timetable_version_id: UUID
    scheduled_date: date
    group_id: UUID
    subject_id: UUID
    teacher_id: UUID
    room_id: UUID | None
    starts_at: datetime
    ends_at: datetime
    group_name: str
    classes: list[ScheduleClass] = Field(default_factory=list)
    group_source_class_id: UUID | None = None
    subject_code: str
    subject_name: str
    teacher_name: str
    room_code: str | None
    room_name: str | None
    change_type: Literal["modified", "cancelled"] | None
    original_teacher_id: UUID
    original_room_id: UUID | None
    original_starts_at: datetime
    original_ends_at: datetime
    unresolved_reasons: list[Literal["teacher_unavailable", "room_unavailable"]]


class ScheduleBellSchedule(DomainRead):
    timetable_version_id: UUID
    time_slots: list[TimeSlotsRead]


class TemplateEntry(TimetableEntriesRead):
    group_id: UUID
    group_name: str
    group_source_class_id: UUID | None
    group_division_id: UUID | None
    subject_id: UUID
    subject_code: str
    subject_name: str
    teacher_id: UUID
    teacher_name: str
    room_code: str | None
    room_name: str | None
    visible_dates: list[date]


class PublishedTemplate(DomainRead):
    version: TimetableVersionsRead
    timezone: str
    cycle_anchor_monday: date
    cycle_weeks: list[TeachingCycleWeeksRead]
    cycle_steps: list[TeachingCycleStepsRead]
    calendar_weeks: list[TeachingPlanCalendarWeeksRead]
    time_slots: list[TimeSlotsRead]
    entries: list[TemplateEntry]


@router.get("/published-templates", response_model=list[PublishedTemplate])
def published_templates(
    actor: CurrentContextDep,
    session: SessionDep,
    date_from: date,
    date_to: date,
    student_id: UUID | None = None,
) -> object:
    from bod_school.parent_access import ParentAccessSnapshot

    from .repository import PlanningSnapshot

    current = service(session, "timetable_versions")
    permission = next(
        (
            p
            for p in ("timetable.edit", "timetable.substitute", "timetable.read")
            if p in actor.permissions
        ),
        "timetable.read",
    )

    def read(fresh: Any) -> list[PublishedTemplate]:
        from .read_grants import active_grants, grant_allows

        require(
            date_from < date_to <= date_from + timedelta(days=370), "Neplatné období."
        )
        manager = bool(
            {"timetable.edit", "timetable.substitute"} & set(fresh.permissions)
        )
        grants = active_grants(current.repo, fresh)
        if student_id is not None and not manager:
            authorize(
                (fresh.context_type == "student" and fresh.user.id == student_id)
                or fresh.context_type == "parent"
                or bool(grants),
                "Nemáš přístup k rozvrhu žáka.",
            )
        snapshot = PlanningSnapshot(current.repo)
        snapshot.data["lesson_changes"] = []
        snapshot.data["lesson_occurrences"] = []
        versions = [
            v
            for v in snapshot.rows("timetable_versions")
            if v["status"] in {"published", "archived"}
        ]
        plans = {p["id"]: p for p in snapshot.rows("teaching_plans")}
        version_by_id = {v["id"]: v for v in versions}
        parent = (
            ParentAccessSnapshot(current.repo, fresh.user.id)
            if fresh.context_type == "parent"
            else None
        )
        dates: dict[UUID, set[date]] = defaultdict(set)
        for lesson in resolved_lessons(
            snapshot, versions, date_from=date_from, date_to=date_to
        ):
            day = lesson["scheduled_date"]
            version = version_by_id[lesson["timetable_version_id"]]
            children = (
                parent.students(
                    day=day,
                    school_year_id=plans[version["teaching_plan_id"]]["school_year_id"],
                )
                if parent
                else set()
            )
            if student_id is not None:
                visible = student_id in lesson["students"] and (
                    manager
                    or (fresh.context_type == "student" and student_id == fresh.user.id)
                    or student_id in children
                    or grant_allows(grants, lesson["group_id"], day)
                )
            else:
                visible = (
                    manager
                    or (
                        fresh.context_type == "teacher"
                        and lesson["teacher_id"] == fresh.user.id
                    )
                    or (
                        fresh.context_type == "student"
                        and fresh.user.id in lesson["students"]
                    )
                    or bool(children & lesson["students"])
                    or grant_allows(grants, lesson["group_id"], day)
                )
            if visible:
                dates[lesson["timetable_entry_id"]].add(day)
        entries = [e for e in snapshot.rows("timetable_entries") if e["id"] in dates]
        assignments = {a["id"]: a for a in snapshot.rows("teaching_assignments")}
        groups = referenced_rows(
            current.repo,
            "teaching_groups",
            {assignments[e["teaching_assignment_id"]]["group_id"] for e in entries},
        )
        subjects = referenced_rows(
            current.repo,
            "subjects",
            {assignments[e["teaching_assignment_id"]]["subject_id"] for e in entries},
        )
        teachers = referenced_rows(
            current.repo,
            "users",
            {assignments[e["teaching_assignment_id"]]["teacher_id"] for e in entries},
        )
        rooms = referenced_rows(
            current.repo, "rooms", {e["room_id"] for e in entries if e["room_id"]}
        )
        output = []
        for version in versions:
            own_entries = [
                entry
                for entry in entries
                if entry["timetable_version_id"] == version["id"]
            ]
            if not own_entries:
                continue
            plan = plans[version["teaching_plan_id"]]
            named = []
            for entry in own_entries:
                assignment = assignments[entry["teaching_assignment_id"]]
                teacher = teachers[assignment["teacher_id"]]
                subject = subjects[assignment["subject_id"]]
                room = rooms.get(entry["room_id"], {})
                named.append(
                    TemplateEntry.model_validate(
                        entry
                        | {
                            "group_id": assignment["group_id"],
                            "group_name": groups[assignment["group_id"]]["name"],
                            "group_source_class_id": groups[assignment["group_id"]][
                                "source_class_id"
                            ],
                            "group_division_id": groups[assignment["group_id"]][
                                "division_id"
                            ],
                            "subject_id": assignment["subject_id"],
                            "subject_name": subject["name"],
                            "subject_code": subject["code"],
                            "teacher_id": assignment["teacher_id"],
                            "teacher_name": teacher["display_name"]
                            or " ".join(
                                p
                                for p in (teacher["first_name"], teacher["last_name"])
                                if p
                            )
                            or teacher["username"],
                            "room_code": room.get("code"),
                            "room_name": room.get("name"),
                            "visible_dates": sorted(dates[entry["id"]]),
                        }
                    )
                )
            output.append(
                PublishedTemplate.model_validate(
                    {
                        "version": version,
                        "timezone": plan["timezone"],
                        "cycle_anchor_monday": plan["cycle_anchor_monday"],
                        "cycle_weeks": snapshot.rows(
                            "teaching_cycle_weeks", teaching_plan_id=plan["id"]
                        ),
                        "cycle_steps": snapshot.rows(
                            "teaching_cycle_steps", teaching_plan_id=plan["id"]
                        ),
                        "calendar_weeks": [
                            w
                            for w in snapshot.rows(
                                "teaching_plan_calendar_weeks",
                                teaching_plan_id=plan["id"],
                            )
                            if w["week_starts_on"] < date_to
                            and w["week_starts_on"] + timedelta(days=7) > date_from
                        ],
                        "time_slots": snapshot.rows(
                            "time_slots", time_grid_id=version["time_grid_id"]
                        ),
                        "entries": named,
                    }
                )
            )
        return output

    return current.transaction(actor, permission, read)


class LunchInterval(DomainRead):
    timetable_version_id: UUID
    group_id: UUID | None
    group_name: str | None
    class_id: UUID | None
    class_name: str | None
    teacher_id: UUID | None = None
    teacher_name: str | None = None
    date: date
    timezone: str
    preference_id: UUID | None
    status: Literal["found", "missing", "disabled", "invalid"]
    starts_at: time | None
    ends_at: time | None


class RetiredLessonRead(DomainRead):
    lesson_occurrence_id: UUID
    timetable_entry_id: UUID
    timetable_version_id: UUID
    replacement_version_id: UUID
    scheduled_date: date
    starts_at: datetime
    ends_at: datetime
    group_id: UUID
    group_name: str
    subject_id: UUID
    subject_name: str
    teacher_id: UUID
    teacher_name: str
    room_id: UUID | None
    room_name: str | None
    change_type: Literal["modified", "cancelled"] | None
    retired_at: datetime


@router.get("/retired-lessons", response_model=list[RetiredLessonRead])
def retired_lessons(
    actor: CurrentContextDep,
    session: SessionDep,
    date_from: date,
    date_to: date,
    student_id: UUID | None = None,
) -> object:
    from bod_school.parent_access import ParentAccessSnapshot

    from .repository import PlanningSnapshot, retired_occurrence_lessons

    current = service(session, "timetable_versions")
    permission = next(
        (
            p
            for p in ("timetable.edit", "timetable.substitute", "timetable.read")
            if p in actor.permissions
        ),
        "timetable.read",
    )

    def read(fresh: Any) -> list[RetiredLessonRead]:
        require(
            date_from < date_to <= date_from + timedelta(days=93), "Neplatné období."
        )
        manager = bool(
            {"timetable.edit", "timetable.substitute"} & set(fresh.permissions)
        )
        if student_id is not None and not manager:
            authorize(
                (fresh.context_type == "student" and fresh.user.id == student_id)
                or fresh.context_type == "parent",
                "Nemáš přístup k rozvrhu žáka.",
            )
        snapshot = PlanningSnapshot(current.repo)
        changes = {
            r["lesson_occurrence_id"]: r for r in snapshot.rows("lesson_changes")
        }
        records = [
            r
            for r in snapshot.rows("timetable_occurrence_retirements")
            if date_from <= r["source_scheduled_date"] < date_to
            or (
                (
                    moved := changes.get(r["lesson_occurrence_id"], {}).get(
                        "replacement_date"
                    )
                )
                is not None
                and date_from <= moved < date_to
            )
        ]
        by_id = {r["lesson_occurrence_id"]: r for r in records}
        rows = retired_occurrence_lessons(snapshot, records)
        versions = {v["id"]: v for v in snapshot.rows("timetable_versions")}
        plans = {p["id"]: p for p in snapshot.rows("teaching_plans")}
        parent = (
            ParentAccessSnapshot(current.repo, fresh.user.id)
            if fresh.context_type == "parent"
            else None
        )
        visible = []
        for row in rows.values():
            day = row["starts_at"].date()
            if not date_from <= day < date_to:
                continue
            children = (
                parent.students(
                    day=day,
                    school_year_id=plans[
                        versions[row["timetable_version_id"]]["teaching_plan_id"]
                    ]["school_year_id"],
                )
                if parent
                else set()
            )
            if student_id is not None:
                allowed = student_id in row["students"] and (
                    manager
                    or (fresh.context_type == "student" and student_id == fresh.user.id)
                    or student_id in children
                )
            else:
                allowed = (
                    manager
                    or (
                        fresh.context_type == "teacher"
                        and fresh.user.id
                        in {
                            row["teacher_id"],
                            row["original_teacher_id"],
                            *row["historical_teacher_ids"],
                        }
                    )
                    or (
                        fresh.context_type == "student"
                        and fresh.user.id in row["students"]
                    )
                    or bool(children & row["students"])
                )
            if allowed:
                visible.append(row)
        groups = referenced_rows(
            current.repo, "teaching_groups", {r["group_id"] for r in visible}
        )
        subjects = referenced_rows(
            current.repo, "subjects", {r["subject_id"] for r in visible}
        )
        teachers = referenced_rows(
            current.repo, "users", {r["teacher_id"] for r in visible}
        )
        rooms = referenced_rows(
            current.repo, "rooms", {r["room_id"] for r in visible if r["room_id"]}
        )
        result = []
        for row in visible:
            teacher = teachers[row["teacher_id"]]
            record = by_id[row["lesson_occurrence_id"]]
            result.append(
                RetiredLessonRead.model_validate(
                    row
                    | {
                        "replacement_version_id": record["replacement_version_id"],
                        "retired_at": record["retired_at"],
                        "group_name": groups[row["group_id"]]["name"],
                        "subject_name": subjects[row["subject_id"]]["name"],
                        "teacher_name": teacher["display_name"]
                        or " ".join(
                            p
                            for p in (teacher["first_name"], teacher["last_name"])
                            if p
                        )
                        or teacher["username"],
                        "room_name": rooms.get(row["room_id"], {}).get("name"),
                    }
                )
            )
        return sorted(
            result, key=lambda row: (row.starts_at, str(row.lesson_occurrence_id))
        )

    return current.transaction(actor, permission, read)


@router.get("/lunch-intervals", response_model=list[LunchInterval])
def lunch_intervals(
    actor: CurrentContextDep,
    session: SessionDep,
    date_from: date,
    date_to: date,
    timetable_version_id: UUID | None = None,
    student_id: UUID | None = None,
) -> object:
    from bod_school.parent_access import ParentAccessSnapshot

    from .lunch import lunch_results
    from .repository import PlanningSnapshot

    current = service(session, "timetable_versions")
    permission = next(
        (
            p
            for p in ("timetable.edit", "timetable.substitute", "timetable.read")
            if p in actor.permissions
        ),
        "timetable.read",
    )

    def read(fresh: Any) -> list[LunchInterval]:
        require(
            date_from < date_to <= date_from + timedelta(days=93), "Neplatné období."
        )
        manager = bool(
            {"timetable.edit", "timetable.substitute"} & set(fresh.permissions)
        )
        if student_id is not None and not manager:
            authorize(
                (fresh.context_type == "student" and fresh.user.id == student_id)
                or fresh.context_type == "parent",
                "Nemáš přístup k rozvrhu žáka.",
            )
        snapshot = PlanningSnapshot(current.repo)
        versions = [
            v
            for v in snapshot.rows("timetable_versions")
            if (
                v["status"] in {"published", "archived"}
                or (
                    manager
                    and "timetable.edit" in fresh.permissions
                    and v["status"] == "draft"
                    and timetable_version_id == v["id"]
                )
            )
            and (timetable_version_id is None or v["id"] == timetable_version_id)
            and not v.get("is_fully_replaced", False)
        ]
        lessons = resolved_lessons(
            snapshot, versions, date_from=date_from, date_to=date_to
        )
        _issues, _breaks, rows = lunch_results(
            snapshot,
            lessons,
            scoped_versions=versions,
            date_from=date_from,
            date_to=date_to,
        )
        plans = {p["id"]: p for p in snapshot.rows("teaching_plans")}
        years = {
            v["id"]: plans[v["teaching_plan_id"]]["school_year_id"] for v in versions
        }
        groups = {g["id"]: g for g in snapshot.rows("teaching_groups")}
        classes = {c["id"]: c for c in snapshot.rows("classes")}
        teachers = referenced_rows(
            current.repo,
            "users",
            {row["teacher_id"] for row in rows if row.get("teacher_id")},
        )
        parent = (
            ParentAccessSnapshot(current.repo, fresh.user.id)
            if fresh.context_type == "parent"
            else None
        )
        result = []

        def local_time(value: float) -> time:
            seconds = round(value * 60)
            return time(seconds // 3600, seconds % 3600 // 60, seconds % 60)

        for row in rows:
            teacher_id = row.get("teacher_id")
            if teacher_id is not None:
                if student_id is not None or not (
                    manager
                    or (fresh.context_type == "teacher" and fresh.user.id == teacher_id)
                ):
                    continue
                teacher = teachers[teacher_id]
                name = (
                    teacher["display_name"]
                    or " ".join(
                        part
                        for part in (teacher["first_name"], teacher["last_name"])
                        if part
                    )
                    or teacher["username"]
                )
                interval = row["interval"]
                result.append(
                    LunchInterval.model_validate(
                        row
                        | {
                            "group_name": None,
                            "class_name": None,
                            "teacher_name": name,
                            "starts_at": local_time(interval[0]) if interval else None,
                            "ends_at": local_time(interval[1]) if interval else None,
                        }
                    )
                )
                continue
            students = row["students"]
            if student_id is not None:
                visible = student_id in students and (
                    manager
                    or (fresh.context_type == "student" and student_id == fresh.user.id)
                    or (
                        parent is not None
                        and student_id
                        in parent.students(
                            day=row["date"],
                            school_year_id=years[row["timetable_version_id"]],
                        )
                    )
                )
            else:
                visible = (
                    manager
                    or (fresh.context_type == "student" and fresh.user.id in students)
                    or (
                        parent is not None
                        and bool(
                            students
                            & parent.students(
                                day=row["date"],
                                school_year_id=years[row["timetable_version_id"]],
                            )
                        )
                    )
                    or (
                        fresh.context_type == "teacher"
                        and any(
                            fresh.user.id
                            in {
                                lesson["teacher_id"],
                                lesson["original_teacher_id"],
                                *lesson["historical_teacher_ids"],
                            }
                            and lesson["timetable_version_id"]
                            == row["timetable_version_id"]
                            and lesson["starts_at"].date() == row["date"]
                            and (
                                lesson["group_id"] == row["group_id"]
                                or bool(lesson["students"] & students)
                            )
                            for lesson in lessons
                        )
                    )
                )
            if not visible:
                continue
            interval = row["interval"]

            result.append(
                LunchInterval.model_validate(
                    row
                    | {
                        "group_name": groups[row["group_id"]]["name"],
                        "class_name": classes[row["class_id"]]["name"],
                        "starts_at": local_time(interval[0]) if interval else None,
                        "ends_at": local_time(interval[1]) if interval else None,
                    }
                )
            )
        return sorted(
            result,
            key=lambda row: (
                row.date,
                row.class_name or "",
                row.group_name or "",
                row.teacher_name or "",
            ),
        )

    return current.transaction(actor, permission, read)


@router.get("/schedule-bell-schedule", response_model=list[ScheduleBellSchedule])
def schedule_bell_schedule(
    actor: CurrentContextDep,
    session: SessionDep,
    date_from: Annotated[date, Query()],
    date_to: Annotated[date, Query()],
) -> object:
    current = service(session, "timetable_versions")
    current.access.require(
        actor,
        "timetable.substitute"
        if "timetable.substitute" in actor.permissions
        else "timetable.read",
    )
    require(
        date_from < date_to <= date_from + timedelta(days=93),
        "Rozsah musí mít 1 až 93 dní; konec je výlučný.",
    )
    result = []
    for version in current.repo.rows("timetable_versions"):
        if version["status"] not in {"published", "archived"} or version.get(
            "is_fully_replaced", False
        ):
            continue
        if version["valid_from"] >= date_to or (
            version["valid_to"] and version["valid_to"] <= date_from
        ):
            continue
        result.append(
            {
                "timetable_version_id": version["id"],
                "time_slots": sorted(
                    current.repo.rows(
                        "time_slots", time_grid_id=version["time_grid_id"]
                    ),
                    key=lambda slot: slot["position"],
                ),
            }
        )
    return result


def service(session: Any, name: str) -> TimetableService:
    return TimetableService(session, next(r for r in RESOURCES if r.name == name))


class BatchLessonChanges(DomainInput):
    changes: list[LessonChangesCreate] = Field(min_length=1, max_length=100)


@router.post("/lesson-changes/batch", response_model=list[LessonChangesRead])
def batch_lesson_changes(
    payload: BatchLessonChanges, actor: CurrentContextDep, session: SessionDep
) -> object:
    """Atomically create or replace changes, then check the resulting whole block."""
    current = service(session, "lesson_changes")

    def action(fresh: Any) -> object:
        ids = [row.lesson_occurrence_id for row in payload.changes]
        require(len(set(ids)) == len(ids), "Dávka obsahuje stejnou hodinu vícekrát.")
        pending = []
        for item in payload.changes:
            existing = current.repo.rows(
                "lesson_changes", lesson_occurrence_id=item.lesson_occurrence_id
            )
            old = existing[0] if existing else None
            data = (old or {}) | item.model_dump()
            for field in ("created_by", "updated_by"):
                if field not in data or field == "updated_by":
                    data[field] = fresh.user.id
            current.validate(data, old, fresh)
            if old:
                entity = current.repo.entity(LessonChanges, {"id": old["id"]})
                for field in LessonChangesCreate.model_fields:
                    setattr(entity, field, data[field])
                current.touch(entity, fresh)
            else:
                entity = LessonChanges.model_validate(data)
                current.repo.add(entity)
            pending.append((entity, old))
        current.repo.flush()
        for entity, old in pending:
            current.after_write(entity.model_dump(), old, fresh)
            current.audit(fresh, entity, "updated" if old else "created", old)
        return [entity for entity, _old in pending]

    return current.transaction(actor, "timetable.substitute", action)


@router.post(
    "/timetable-versions/{version_id}/publish",
    response_model=TimetableVersionsRead,
    responses={
        409: {"model": PublicationErrorResponse},
        422: {"model": PublicationErrorResponse},
    },
)
def publish(version_id: UUID, actor: CurrentContextDep, session: SessionDep) -> object:
    return service(session, "timetable_versions").publish(actor, {"id": version_id})


@router.post(
    "/timetable-versions/{version_id}/close", response_model=TimetableVersionsRead
)
def close(
    version_id: UUID,
    payload: CloseVersion,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return service(session, "timetable_versions").close(
        actor, {"id": version_id}, payload.valid_to
    )


@router.post(
    "/timetable-versions/{version_id}/clone",
    response_model=TimetableVersionsRead,
    status_code=201,
)
def clone(
    version_id: UUID,
    payload: CloneVersion,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    from .cloning import clone_version

    return clone_version(
        service(session, "timetable_versions"),
        actor,
        version_id,
        payload.name,
        payload.plan_name,
    )


@router.post(
    "/teaching-plans/{plan_id}/regenerate-calendar",
    response_model=list[TeachingPlanCalendarWeeksRead],
)
def regenerate(plan_id: UUID, actor: CurrentContextDep, session: SessionDep) -> object:
    current = service(session, "teaching_plans")

    def action(fresh: Any) -> object:
        current.regenerate_calendar(plan_id)
        entity = current.repo.entity(current.resource.model, {"id": plan_id})
        current.audit(fresh, entity, "updated", entity.model_dump())
        return current.repo.rows(
            "teaching_plan_calendar_weeks", teaching_plan_id=plan_id
        )

    return current.transaction(actor, "timetable.edit", action)


@router.get("/schedule", response_model=list[ScheduleLesson])
def schedule(
    actor: CurrentContextDep,
    session: SessionDep,
    date_from: Annotated[date, Query()],
    date_to: Annotated[date, Query()],
    student_id: UUID | None = None,
    include_cancelled: bool = False,
) -> object:
    from .read_grants import active_grants, grant_allows

    current = service(session, "timetable_versions")
    current.access.require(
        actor,
        "timetable.substitute"
        if "timetable.substitute" in actor.permissions
        else "timetable.read",
    )
    require(
        date_from < date_to <= date_from + timedelta(days=93),
        "Rozsah musí mít 1 až 93 dní; konec je výlučný.",
    )
    manager = bool({"timetable.edit", "timetable.substitute"} & set(actor.permissions))
    grants = active_grants(current.repo, actor)
    if student_id is not None and not manager:
        authorize(
            (actor.context_type == "student" and actor.user.id == student_id)
            or (
                actor.context_type == "parent"
                and bool(
                    current.repo.rows(
                        "parent_students",
                        parent_id=actor.user.id,
                        student_id=student_id,
                    )
                )
            )
            or bool(grants),
            "Nemáš přístup k rozvrhu žáka.",
        )
    from bod_school.parent_access import ParentAccessSnapshot

    parent_access = (
        ParentAccessSnapshot(current.repo, actor.user.id)
        if actor.context_type == "parent"
        else None
    )
    plans = {p["id"]: p for p in current.repo.rows("teaching_plans")}
    versions = {v["id"]: v for v in current.repo.rows("timetable_versions")}
    result = []
    for lesson in resolved_lessons(
        current.repo,
        date_from=date_from,
        date_to=date_to,
        include_cancelled=include_cancelled,
    ):
        actual_day = lesson["starts_at"].date()
        if not date_from <= actual_day < date_to:
            continue
        children = (
            parent_access.students(
                day=actual_day,
                school_year_id=plans[
                    versions[lesson["timetable_version_id"]]["teaching_plan_id"]
                ]["school_year_id"],
            )
            if parent_access
            else set()
        )
        visible = (
            (
                student_id in lesson["students"]
                and (
                    manager
                    or (actor.context_type == "student" and student_id == actor.user.id)
                    or student_id in children
                    or grant_allows(grants, lesson["group_id"], actual_day)
                )
            )
            if student_id
            else (
                manager
                or (
                    actor.context_type == "teacher"
                    and lesson["teacher_id"] == actor.user.id
                )
                or (
                    actor.context_type == "student"
                    and actor.user.id in lesson["students"]
                )
                or bool(children & lesson["students"])
                or grant_allows(grants, lesson["group_id"], actual_day)
            )
        )
        if visible:
            result.append(lesson)
    groups = referenced_rows(
        current.repo, "teaching_groups", {r["group_id"] for r in result}
    )
    subjects = referenced_rows(
        current.repo, "subjects", {r["subject_id"] for r in result}
    )
    teachers = referenced_rows(current.repo, "users", {r["teacher_id"] for r in result})
    rooms = referenced_rows(
        current.repo, "rooms", {r["room_id"] for r in result if r["room_id"]}
    )
    teacher_absences = current.repo.rows("teacher_unavailability")
    room_absences = current.repo.rows("room_unavailability")
    classes = (
        {row["id"]: row for row in current.repo.rows("classes")} if manager else {}
    )
    enrollments: dict[UUID, list[dict[str, Any]]] = defaultdict(list)
    if manager:
        for enrollment in current.repo.rows("class_enrollments"):
            enrollments[enrollment["student_id"]].append(enrollment)
    for lesson in result:
        class_ids: set[UUID] = set()
        if manager:
            actual_day = lesson["starts_at"].date()
            year_id = plans[
                versions[lesson["timetable_version_id"]]["teaching_plan_id"]
            ]["school_year_id"]
            class_ids = {
                enrollment["class_id"]
                for student in lesson["students"]
                for enrollment in enrollments[student]
                if enrollment["valid_from"] <= actual_day
                and (
                    enrollment["valid_to"] is None
                    or actual_day < enrollment["valid_to"]
                )
                and classes[enrollment["class_id"]]["school_year_id"] == year_id
            }
            source_class = groups[lesson["group_id"]]["source_class_id"]
            if source_class is not None:
                class_ids.add(source_class)
        subject, teacher = (
            subjects[lesson["subject_id"]],
            teachers[lesson["teacher_id"]],
        )
        room = rooms.get(lesson["room_id"], {})
        reasons = []
        if lesson["change_type"] != "cancelled":
            for name, absences, key in (
                ("teacher_unavailable", teacher_absences, "teacher_id"),
                ("room_unavailable", room_absences, "room_id"),
            ):
                if any(
                    lesson[key] is not None
                    and a[key] == lesson[key]
                    and overlaps(
                        lesson["starts_at"],
                        lesson["ends_at"],
                        instant(a["starts_at"]),
                        instant(a["ends_at"]),
                    )
                    for a in absences
                ):
                    reasons.append(name)
        lesson.update(
            classes=[
                ScheduleClass(id=class_id, name=classes[class_id]["name"])
                for class_id in sorted(
                    class_ids, key=lambda value: classes[value]["name"]
                )
            ],
            group_source_class_id=groups[lesson["group_id"]]["source_class_id"]
            if manager
            else None,
            group_name=groups[lesson["group_id"]]["name"],
            subject_code=subject["code"],
            subject_name=subject["name"],
            teacher_name=teacher["display_name"]
            or " ".join(p for p in (teacher["first_name"], teacher["last_name"]) if p)
            or teacher["username"],
            room_code=room.get("code"),
            room_name=room.get("name"),
            unresolved_reasons=reasons,
        )
    return sorted(result, key=lambda row: row["starts_at"])


class SubstitutionWorkItem(DomainRead):
    lesson: ScheduleLesson
    allowed_actions: list[Literal["materialize", "recommend", "change"]]


class SubstitutionUnavailability(DomainRead):
    id: UUID
    kind: Literal["teacher", "room"]
    resource_id: UUID
    resource_name: str
    starts_at: datetime
    ends_at: datetime


class SubstitutionExtraWorkItem(DomainRead):
    id: UUID
    starts_at: datetime
    ends_at: datetime
    group_id: UUID
    group_name: str
    subject_id: UUID
    subject_name: str
    teacher_id: UUID
    teacher_name: str
    room_id: UUID | None
    room_name: str | None
    unresolved_reasons: list[Literal["teacher_unavailable", "room_unavailable"]]
    allowed_actions: list[Literal["review"]]


class SubstitutionWorkSummary(DomainRead):
    date_from: date
    date_to: date
    offset: int
    limit: int
    total_lessons: int
    lessons: list[SubstitutionWorkItem]
    total_extra_lessons: int
    extra_lessons: list[SubstitutionExtraWorkItem]
    total_unavailability: int
    unavailability: list[SubstitutionUnavailability]


@router.get("/substitution-work", response_model=SubstitutionWorkSummary)
def substitution_work(
    date_from: date,
    date_to: date,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
) -> object:
    from bod_core.operations.configuration import school_zone

    current = service(session, "timetable_versions")

    def read(fresh: AccessContext) -> SubstitutionWorkSummary:
        require(
            date_from < date_to <= date_from + timedelta(days=93),
            "Neplatné období suplování.",
        )
        resolved = schedule(fresh, session, date_from, date_to)
        assert isinstance(resolved, list)
        affected = [row for row in resolved if row["unresolved_reasons"]]
        zone = school_zone(current.repo)
        start = datetime.combine(date_from, time.min, zone)
        end = datetime.combine(date_to, time.min, zone)
        users = {u["id"]: u for u in current.repo.rows("users")}
        rooms = {r["id"]: r for r in current.repo.rows("rooms")}
        groups = {r["id"]: r for r in current.repo.rows("teaching_groups")}
        subjects = {r["id"]: r for r in current.repo.rows("subjects")}
        absences: list[SubstitutionUnavailability] = []
        for kind, table, field in (
            ("teacher", "teacher_unavailability", "teacher_id"),
            ("room", "room_unavailability", "room_id"),
        ):
            for row in current.repo.rows(table):
                if not overlaps(
                    start, end, instant(row["starts_at"]), instant(row["ends_at"])
                ):
                    continue
                identity = row[field]
                resource = users[identity] if kind == "teacher" else rooms[identity]
                name = (
                    (
                        resource.get("display_name")
                        or " ".join(
                            part
                            for part in (
                                resource.get("first_name"),
                                resource.get("last_name"),
                            )
                            if part
                        )
                        or resource["username"]
                    )
                    if kind == "teacher"
                    else (resource.get("name") or resource["code"])
                )
                absences.append(
                    SubstitutionUnavailability.model_validate(
                        {
                            "id": row["id"],
                            "kind": kind,
                            "resource_id": identity,
                            "resource_name": name,
                            "starts_at": row["starts_at"],
                            "ends_at": row["ends_at"],
                        }
                    )
                )
        extras = []
        for extra in current.repo.rows("timetable_extra_lessons", status="published"):
            if not (start <= instant(extra["starts_at"]) < end):
                continue
            reasons = [
                item.kind + "_unavailable"
                for item in absences
                if item.resource_id == extra[item.kind + "_id"]
                and overlaps(
                    instant(extra["starts_at"]),
                    instant(extra["ends_at"]),
                    instant(item.starts_at),
                    instant(item.ends_at),
                )
            ]
            if not reasons:
                continue
            teacher = users[extra["teacher_id"]]
            room = rooms.get(extra["room_id"], {})
            extras.append(
                SubstitutionExtraWorkItem.model_validate(
                    extra
                    | {
                        "group_name": groups[extra["group_id"]]["name"],
                        "subject_name": subjects[extra["subject_id"]]["name"],
                        "teacher_name": teacher["display_name"]
                        or " ".join(
                            p
                            for p in (teacher["first_name"], teacher["last_name"])
                            if p
                        )
                        or teacher["username"],
                        "room_name": room.get("name") or room.get("code"),
                        "unresolved_reasons": sorted(set(reasons)),
                        "allowed_actions": ["review"]
                        if "timetable.extra.review" in fresh.permissions
                        else [],
                    }
                )
            )
        return SubstitutionWorkSummary(
            date_from=date_from,
            date_to=date_to,
            offset=offset,
            limit=limit,
            total_lessons=len(affected),
            lessons=[
                SubstitutionWorkItem(
                    lesson=ScheduleLesson.model_validate(row),
                    allowed_actions=["recommend", "change"]
                    if row["lesson_occurrence_id"]
                    else ["materialize"],
                )
                for row in affected[offset : offset + limit]
            ],
            total_extra_lessons=len(extras),
            extra_lessons=sorted(
                extras, key=lambda row: (instant(row.starts_at), str(row.id))
            )[offset : offset + limit],
            total_unavailability=len(absences),
            unavailability=sorted(
                absences, key=lambda row: (instant(row.starts_at), str(row.id))
            )[offset : offset + limit],
        )

    return current.transaction(actor, "timetable.substitute", read)


@router.post("/materialize", response_model=LessonOccurrencesRead, status_code=201)
def materialize(
    payload: LessonOccurrencesCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "lesson_occurrences")
    permission = next(
        (
            code
            for code in (
                "timetable.substitute",
                "classbook.manage",
                "classbook.write",
                "timetable.read",
            )
            if code in actor.permissions
        ),
        "timetable.read",
    )
    resource = replace(current.resource, permission=permission)
    current = TimetableService(session, resource)

    def action(fresh: Any) -> object:
        lesson = next(
            (
                row
                for row in resolved_lessons(current.repo)
                if row["timetable_entry_id"] == payload.timetable_entry_id
                and row["scheduled_date"] == payload.scheduled_date
            ),
            None,
        )
        require(lesson is not None, "Plánovaná hodina nebyla nalezena.")
        assert lesson is not None
        authorize(
            "classbook.manage" in fresh.permissions
            or "timetable.substitute" in fresh.permissions
            or (
                fresh.context_type == "teacher"
                and lesson["teacher_id"] == fresh.user.id
            ),
            "Hodina patří jinému učiteli.",
        )
        if lesson["lesson_occurrence_id"] is not None:
            return current.repo.one(
                "lesson_occurrences", id=lesson["lesson_occurrence_id"]
            )
        existing = current.repo.rows(
            "lesson_occurrences",
            timetable_entry_id=payload.timetable_entry_id,
            scheduled_date=payload.scheduled_date,
        )
        if existing:
            return existing[0]
        current.validate(payload.model_dump(), None, fresh)
        entity = current.resource.model.model_validate(payload.model_dump())
        current.repo.add(entity)
        current.repo.flush()
        current.audit(fresh, entity, "created", None)
        return entity

    return current.transaction(actor, permission, action)
