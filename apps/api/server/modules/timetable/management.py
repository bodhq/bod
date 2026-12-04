"""Read models for timetable editors; persistence follows the existing ER entities."""

from collections import Counter
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import Field

from server.core.access.repository import AccessError
from server.core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from server.core.domain.router import ERROR_RESPONSES
from server.core.domain.schemas import DomainRead
from server.core.domain.services import require
from server.core.exceptions import ErrorCode
from server.modules.rooms.schemas import RoomsRead

from .checks import (
    TimetableIssue,
    block_occurrence_issues,
    lesson_issues,
    summarize_issues,
)
from .preferences import (
    assignment_structure_issues,
    consecutive_occurrence_issues,
    preference_issues,
)
from .priorities import PlanningPriority, planning_priorities
from .repository import assignment_workloads, referenced_rows, resolved_lessons
from .resources import RESOURCES
from .room_selection import assignment_rooms, room_type_matches
from .schemas import (
    TeachingCycleWeeksRead,
    TeachingPlansRead,
    TimeSlotsRead,
    TimetableEntriesRead,
    TimetableVersionsRead,
)
from .services import TimetableService

router = APIRouter(
    prefix="/timetable/timetable-versions",
    tags=["timetable management"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class AssignmentOverview(DomainRead):
    teaching_assignment_id: UUID
    group_id: UUID
    group_name: str
    subject_id: UUID
    subject_code: str
    subject_name: str
    teacher_id: UUID
    teacher_name: str
    required_room_type_code: str | None


class WorkloadOverview(DomainRead):
    teaching_assignment_id: UUID
    cycle_week_id: UUID
    required_periods: int
    scheduled_periods: int
    remaining_periods: int = Field(
        description="Kladné číslo: chybějící hodiny; záporné: hodiny nad úvazek."
    )


class EntryOverview(TimetableEntriesRead):
    room_code: str | None
    room_name: str | None


class VersionOverview(DomainRead):
    version: TimetableVersionsRead
    plan: TeachingPlansRead
    editable: bool = Field(description="Verze je návrh a lze měnit její položky.")
    plan_editable: bool = Field(description="Plán výuky dosud není zmrazený.")
    cycle_weeks: list[TeachingCycleWeeksRead]
    time_slots: list[TimeSlotsRead]
    assignments: list[AssignmentOverview]
    workloads: list[WorkloadOverview]
    entries: list[EntryOverview]


class PublicationIssue(DomainRead):
    code: ErrorCode
    message: str


class PublicationCheck(DomainRead):
    can_publish: bool
    issues: list[PublicationIssue] = Field(
        description="První blokující problém. Po opravě spusť kontrolu znovu."
    )


class VersionDiagnostics(DomainRead):
    timetable_version_id: UUID
    publication: PublicationCheck
    issues: list[TimetableIssue]
    soft_penalty: float = Field(
        default=0, description="Součet vážených měkkých porušení; menší je lepší."
    )


def version_service(session: Any) -> TimetableService:
    return TimetableService(
        session, next(r for r in RESOURCES if r.name == "timetable_versions")
    )


@router.get("/{version_id}/planning-priorities", response_model=list[PlanningPriority])
def priorities(
    version_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = version_service(session)
    current.access.require(actor, "timetable.edit")
    version = current.repo.one("timetable_versions", id=version_id)
    return planning_priorities(current.repo, version)


@router.get(
    "/{version_id}/teaching-assignments/{assignment_id}/suitable-rooms",
    response_model=list[RoomsRead],
)
def rooms_for_assignment(
    version_id: UUID,
    assignment_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=100),
) -> object:
    """Aktivní učebny podle typu a maximální velikosti skupiny v platnosti verze.

    Výsledek neověřuje obsazenost ani nedostupnost v konkrétním termínu.
    """
    current = version_service(session)
    current.access.require(actor, "timetable.edit")
    version = current.repo.one("timetable_versions", id=version_id)
    assignment = current.repo.one("teaching_assignments", id=assignment_id)
    require(
        assignment["teaching_plan_id"] == version["teaching_plan_id"],
        "Zadání patří do jiného plánu.",
    )
    return assignment_rooms(current.repo, version, assignment)[offset : offset + limit]


@router.get("/{version_id}/overview", response_model=VersionOverview)
def overview(version_id: UUID, actor: CurrentContextDep, session: SessionDep) -> object:
    """Úplný přehled jedné varianty včetně úvazků a popisků pro editor rozvrhu."""
    current = version_service(session)
    current.access.require(actor, "timetable.edit")
    repo = current.repo
    version = repo.one("timetable_versions", id=version_id)
    plan = repo.one("teaching_plans", id=version["teaching_plan_id"])
    weeks = sorted(
        repo.rows("teaching_cycle_weeks", teaching_plan_id=plan["id"]),
        key=lambda row: row["position"],
    )
    slots = sorted(
        repo.rows("time_slots", time_grid_id=version["time_grid_id"]),
        key=lambda row: row["position"],
    )
    assignments = repo.rows("teaching_assignments", teaching_plan_id=plan["id"])
    groups = referenced_rows(
        repo, "teaching_groups", {a["group_id"] for a in assignments}
    )
    subjects = referenced_rows(repo, "subjects", {a["subject_id"] for a in assignments})
    teachers = referenced_rows(repo, "users", {a["teacher_id"] for a in assignments})
    entries = repo.rows("timetable_entries", timetable_version_id=version_id)
    rooms = referenced_rows(
        repo, "rooms", {e["room_id"] for e in entries if e["room_id"]}
    )
    counts = Counter((e["teaching_assignment_id"], e["cycle_week_id"]) for e in entries)
    # Read only the workloads of this plan, in one query.
    required = assignment_workloads(repo, {a["id"] for a in assignments})
    labels = []
    workloads = []
    for assignment in assignments:
        teacher = teachers[assignment["teacher_id"]]
        teacher_name = (
            teacher["display_name"]
            or " ".join(
                part for part in (teacher["first_name"], teacher["last_name"]) if part
            )
            or teacher["username"]
        )
        subject = subjects[assignment["subject_id"]]
        labels.append(
            dict(
                teaching_assignment_id=assignment["id"],
                group_name=groups[assignment["group_id"]]["name"],
                subject_code=subject["code"],
                subject_name=subject["name"],
                teacher_name=teacher_name,
                **{
                    key: assignment[key]
                    for key in (
                        "group_id",
                        "subject_id",
                        "teacher_id",
                        "required_room_type_code",
                    )
                },
            )
        )
        for week in weeks:
            key = (assignment["id"], week["id"])
            expected, scheduled = required.get(key, 0), counts[key]
            workloads.append(
                dict(
                    teaching_assignment_id=assignment["id"],
                    cycle_week_id=week["id"],
                    required_periods=expected,
                    scheduled_periods=scheduled,
                    remaining_periods=expected - scheduled,
                )
            )
    positions = {slot["id"]: slot["position"] for slot in slots}
    week_positions = {week["id"]: week["position"] for week in weeks}
    entries.sort(
        key=lambda row: (
            week_positions.get(
                row["cycle_week_id"], max(week_positions.values(), default=0) + 1
            ),
            row["day_of_week"],
            positions.get(row["time_slot_id"], max(positions.values(), default=0) + 1),
            str(row["id"]),
        )
    )
    labels.sort(
        key=lambda row: (
            row["group_name"],
            row["subject_code"],
            row["teacher_name"],
            str(row["teaching_assignment_id"]),
        )
    )
    return dict(
        version=version,
        plan=plan,
        editable=version["status"] == "draft",
        plan_editable=plan["frozen_at"] is None,
        cycle_weeks=weeks,
        time_slots=slots,
        assignments=labels,
        workloads=workloads,
        entries=[
            dict(
                **entry,
                room_code=rooms.get(entry["room_id"], {}).get("code"),
                room_name=rooms.get(entry["room_id"], {}).get("name"),
            )
            for entry in entries
        ],
    )


@router.get("/{version_id}/publication-check", response_model=PublicationCheck)
def publication_check(
    version_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> PublicationCheck:
    """Ověří aktuální návrh bez zápisu, auditu či zmrazení závislostí.

    Výsledek platí pro aktuální data. Publikování kontrolu provede znovu
    v transakci a samostatně vyžaduje timetable.publish.
    """
    current = version_service(session)
    current.access.require(actor, "timetable.edit")
    version = current.repo.one("timetable_versions", id=version_id)
    return check_publication(current, version)


def check_publication(
    current: TimetableService, version: dict[str, Any]
) -> PublicationCheck:
    try:
        require(version["status"] == "draft", "Publikovat lze pouze návrh.")
        current.validate_publication(version)
    except AccessError as error:
        return PublicationCheck(
            can_publish=False,
            issues=[PublicationIssue(code=error.code, message=error.message)],
        )
    return PublicationCheck(can_publish=True, issues=[])


@router.get("/{version_id}/diagnostics", response_model=VersionDiagnostics)
def diagnostics(
    version_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> VersionDiagnostics:
    """Konkrétní problémy návrhu bez přesunů hodin nebo jiných zápisů.

    Kolize a kapacity se posuzují po dnech včetně změn členství, cyklů,
    kalendářních výjimek a suplování. Opakování mají první datum a počet.
    Publikační kontrola navíc zahrnuje pravidla platnosti a zmrazení.
    """
    current = version_service(session)
    current.access.require(actor, "timetable.edit")
    repo = current.repo
    version = repo.one("timetable_versions", id=version_id)
    publication = check_publication(current, version)
    entries = repo.rows("timetable_entries", timetable_version_id=version_id)
    assignments = repo.rows(
        "teaching_assignments", teaching_plan_id=version["teaching_plan_id"]
    )
    weeks = repo.rows(
        "teaching_cycle_weeks", teaching_plan_id=version["teaching_plan_id"]
    )
    required = assignment_workloads(repo, {a["id"] for a in assignments})
    counts = Counter((e["teaching_assignment_id"], e["cycle_week_id"]) for e in entries)
    issues = []
    for assignment in assignments:
        if not any(key[0] == assignment["id"] for key in required):
            issues.append(
                TimetableIssue(
                    code="workload_mismatch",
                    message="Zadání nemá žádné úvazky.",
                    teaching_assignment_ids=[assignment["id"]],
                )
            )
        for week in weeks:
            key = (assignment["id"], week["id"])
            expected, scheduled = required.get(key, 0), counts[key]
            if expected != scheduled:
                issues.append(
                    TimetableIssue(
                        code="workload_mismatch",
                        message=(
                            f"Úvazek vyžaduje {expected} hodin, "
                            f"rozvrženo je {scheduled}."
                        ),
                        teaching_assignment_ids=[assignment["id"]],
                        cycle_week_id=week["id"],
                        entry_ids=[
                            e["id"]
                            for e in entries
                            if (e["teaching_assignment_id"], e["cycle_week_id"]) == key
                        ],
                    )
                )
    for block in repo.rows("teaching_blocks"):
        if block["cycle_week_id"] not in {w["id"] for w in weeks}:
            continue
        members = repo.rows("teaching_block_members", block_id=block["id"])
        block_context: dict[str, Any] = dict(
            block_id=block["id"],
            cycle_week_id=block["cycle_week_id"],
            teaching_assignment_ids=sorted(
                [m["teaching_assignment_id"] for m in members], key=str
            ),
        )
        if len(members) < 2:
            issues.append(
                TimetableIssue(
                    code="block_members",
                    message="Synchronizační blok musí mít alespoň dvě zadání.",
                    **block_context,
                )
            )
        terms = [
            {
                (e["day_of_week"], e["time_slot_id"])
                for e in entries
                if e["teaching_assignment_id"] == member["teaching_assignment_id"]
                and e["cycle_week_id"] == block["cycle_week_id"]
            }
            for member in members
        ]
        if terms and any(term != terms[0] for term in terms):
            issues.append(
                TimetableIssue(
                    code="block_terms",
                    message=(
                        "Výuky v synchronizačním bloku mají různé termíny nebo délku."
                    ),
                    **block_context,
                )
            )
    valid_entries = True
    for entry in entries:
        try:
            current.validate_entry(
                entry, check_room_active=False, check_room_type=False
            )
        except AccessError as error:
            valid_entries = False
            issues.append(
                TimetableIssue(
                    code="entry_integrity",
                    message=error.message,
                    entry_ids=[entry["id"]],
                    teaching_assignment_ids=[entry["teaching_assignment_id"]],
                    cycle_week_id=entry["cycle_week_id"],
                )
            )
    all_lessons = (
        resolved_lessons(repo, [version], include_cancelled=True)
        if valid_entries
        else []
    )
    lessons = [r for r in all_lessons if r["change_type"] != "cancelled"]
    issues.extend(lesson_issues(repo, lessons, include_warnings=True))
    issues.extend(block_occurrence_issues(repo, all_lessons))
    if valid_entries:
        issues.extend(consecutive_occurrence_issues(repo, lessons))
    issues.extend(assignment_structure_issues(repo, version))
    if valid_entries:
        issues.extend(preference_issues(repo, version, lessons))
    from server.modules.school.repository import division_completeness

    plan = repo.one("teaching_plans", id=version["teaching_plan_id"])
    year = repo.one("school_years", id=plan["school_year_id"])
    groups = {g["id"]: g for g in repo.rows("teaching_groups")}
    for division_id in {groups[a["group_id"]]["division_id"] for a in assignments} - {
        None
    }:
        for interval in division_completeness(
            repo,
            division_id,
            version["valid_from"] or year["starts_on"],
            version["valid_to"] or year["ends_on"],
        ):
            issues.append(
                TimetableIssue(
                    code="division_incomplete",
                    division_id=division_id,
                    first_date=interval["valid_from"],
                    student_ids=sorted(
                        set(
                            interval["missing_student_ids"]
                            + interval["extra_student_ids"]
                            + interval["duplicate_student_ids"]
                        ),
                        key=str,
                    ),
                    message="Dělení skupin není úplné pro celou platnost rozvrhu.",
                )
            )
    resolved_ids = {row["timetable_entry_id"] for row in lessons}
    assignment_by_id = {a["id"]: a for a in assignments}
    rooms = referenced_rows(
        repo, "rooms", {e["room_id"] for e in entries if e["room_id"]}
    )
    for entry in entries:
        if entry["id"] in resolved_ids:
            continue
        assignment = assignment_by_id.get(entry["teaching_assignment_id"], {})
        required_type = assignment.get("required_room_type_code")
        context: dict[str, Any] = dict(
            entry_ids=[entry["id"]],
            teaching_assignment_ids=[entry["teaching_assignment_id"]],
            cycle_week_id=entry["cycle_week_id"],
            room_id=entry["room_id"],
        )
        if entry["room_id"] is None:
            issues.append(
                TimetableIssue(
                    code="room_missing",
                    severity="error" if required_type is not None else "warning",
                    message="Výuka nemá přiřazenou místnost.",
                    **context,
                )
            )
        else:
            room = rooms[entry["room_id"]]
            if not room["is_active"]:
                issues.append(
                    TimetableIssue(
                        code="room_inactive",
                        message="Místnost není aktivní.",
                        **context,
                    )
                )
            if assignment and not room_type_matches(assignment, room):
                issues.append(
                    TimetableIssue(
                        code="room_type",
                        message="Nesprávný typ místnosti.",
                        **context,
                    )
                )
    return VersionDiagnostics(
        timetable_version_id=version_id,
        publication=publication,
        issues=summarize_issues(issues),
        soft_penalty=sum(i.penalty for i in issues),
    )
