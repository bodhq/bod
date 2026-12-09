from collections import defaultdict
from dataclasses import replace
from datetime import date, datetime, timedelta
from typing import Annotated, Any, Literal
from uuid import UUID

from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.services import authorize, instant, overlaps, require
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
    TeachingPlanCalendarWeeksRead,
    TimeSlotsRead,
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


@router.get("/schedule-bell-schedule", response_model=list[ScheduleBellSchedule])
def schedule_bell_schedule(
    actor: CurrentContextDep,
    session: SessionDep,
    date_from: Annotated[date, Query()],
    date_to: Annotated[date, Query()],
) -> object:
    current = service(session, "timetable_versions")
    current.access.require(actor, "timetable.read")
    require(
        date_from < date_to <= date_from + timedelta(days=93),
        "Rozsah musí mít 1 až 93 dní; konec je výlučný.",
    )
    result = []
    for version in current.repo.rows("timetable_versions"):
        if version["status"] not in {"published", "archived"}:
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
    current = service(session, "timetable_versions")
    current.access.require(actor, "timetable.read")
    require(
        date_from < date_to <= date_from + timedelta(days=93),
        "Rozsah musí mít 1 až 93 dní; konec je výlučný.",
    )
    manager = "timetable.edit" in actor.permissions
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
            ),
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
                    manager or actor.context_type != "parent" or student_id in children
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
