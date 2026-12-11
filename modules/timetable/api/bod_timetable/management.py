"""Read models for timetable editors; persistence follows the existing ER entities."""

from collections import Counter
from dataclasses import replace
from typing import Any
from uuid import UUID

from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainRead
from bod_core.domain.services import require
from bod_rooms.schemas import RoomsRead
from fastapi import APIRouter, Depends, Query
from pydantic import Field

from .checks import TimetableIssue
from .priorities import PlanningPriority, planning_priorities
from .publication import PublicationIssue, publication_findings
from .repository import PlanningSnapshot, assignment_workloads, referenced_rows
from .resources import RESOURCES
from .room_selection import assignment_rooms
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
    required_periods: int | None
    scheduled_periods: int
    remaining_periods: int | None = Field(
        description="Kladné číslo: chybějící hodiny; záporné: hodiny nad úvazek."
    )


class EntryOverview(TimetableEntriesRead):
    room_code: str | None
    room_name: str | None


class VersionOverview(DomainRead):
    revision: str
    version: TimetableVersionsRead
    plan: TeachingPlansRead
    editable: bool = Field(description="Verze je návrh a lze měnit její položky.")
    plan_editable: bool = Field(description="Plán výuky dosud není zmrazený.")
    cycle_weeks: list[TeachingCycleWeeksRead]
    time_slots: list[TimeSlotsRead]
    assignments: list[AssignmentOverview]
    workloads: list[WorkloadOverview]
    entries: list[EntryOverview]


class PublicationCheck(DomainRead):
    can_publish: bool
    issues: list[PublicationIssue] = Field(
        description=(
            "Dostupné nezávislé nálezy se stabilním důvodem a typovaným kontextem."
        )
    )


class VersionDiagnostics(DomainRead):
    revision: str
    timetable_version_id: UUID
    publication: PublicationCheck
    issues: list[TimetableIssue]
    soft_penalty: float = Field(
        default=0, description="Součet vážených měkkých porušení; menší je lepší."
    )


def version_service(session: Any, *, readonly: bool = False) -> TimetableService:
    resource = next(r for r in RESOURCES if r.name == "timetable_versions")
    return TimetableService(session, replace(resource, shared_lock=readonly))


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
    current = version_service(session, readonly=True)
    return current.transaction(
        actor, "timetable.edit", lambda _fresh: build_overview(current, version_id)
    )


def build_overview(
    current: TimetableService,
    version_id: UUID,
    *,
    snapshot: PlanningSnapshot | None = None,
) -> object:
    repo = snapshot if snapshot is not None else PlanningSnapshot(current.repo)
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
    teachers = referenced_rows(
        current.repo, "users", {a["teacher_id"] for a in assignments}
    )
    entries = repo.rows("timetable_entries", timetable_version_id=version_id)
    rooms = referenced_rows(
        repo, "rooms", {e["room_id"] for e in entries if e["room_id"]}
    )
    counts = Counter((e["teaching_assignment_id"], e["cycle_week_id"]) for e in entries)
    # dotace nacteme z konzistentniho snimku vstupu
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
            expected, scheduled = required.get(key), counts[key]
            workloads.append(
                dict(
                    teaching_assignment_id=assignment["id"],
                    cycle_week_id=week["id"],
                    required_periods=expected,
                    scheduled_periods=scheduled,
                    remaining_periods=expected - scheduled
                    if expected is not None
                    else None,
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
        revision=repo.revision(),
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
    current = version_service(session, readonly=True)

    def read(_fresh: Any) -> PublicationCheck:
        snapshot = PlanningSnapshot(current.repo)
        current.repo = snapshot
        version = snapshot.one("timetable_versions", id=version_id)
        return check_publication(current, version)

    return current.transaction(actor, "timetable.edit", read)


def check_publication(
    current: TimetableService, version: dict[str, Any]
) -> PublicationCheck:
    issues = publication_findings(current, version)
    return PublicationCheck(can_publish=not issues, issues=issues)


@router.get("/{version_id}/diagnostics", response_model=VersionDiagnostics)
def diagnostics(
    version_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> VersionDiagnostics:
    """Konkrétní problémy návrhu bez přesunů hodin nebo jiných zápisů.

    Kolize a kapacity se posuzují po dnech včetně změn členství, cyklů,
    kalendářních výjimek a suplování. Opakování mají první datum a počet.
    Publikační kontrola navíc zahrnuje pravidla platnosti a zmrazení.
    """
    current = version_service(session, readonly=True)

    def read(_fresh: Any) -> VersionDiagnostics:
        from .diagnostics import version_issues

        snapshot = PlanningSnapshot(current.repo)
        current.repo = snapshot
        version = snapshot.one("timetable_versions", id=version_id)
        issues = version_issues(current, version)
        return VersionDiagnostics(
            revision=snapshot.revision(),
            timetable_version_id=version_id,
            publication=check_publication(current, version),
            issues=issues,
            soft_penalty=sum(i.penalty for i in issues),
        )

    return current.transaction(actor, "timetable.edit", read)
