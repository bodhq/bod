from datetime import date
from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import require
from bod_core.operations.schemas import RevisionCommand
from bod_core.operations.service import digest, execute, preview_validation, reject
from pydantic import Field, StrictInt
from sqlalchemy import select
from sqlmodel import Session

from .checks import TimetableIssue
from .diagnostics import version_issues
from .repository import PlanningSnapshot
from .resources import RESOURCES
from .schemas import (
    TeachingAssignmentsCreate,
    TeachingAssignmentWeeksCreate,
    TeachingAssignmentWeeksPatch,
    TeachingBlockMembersCreate,
)
from .service import TimetableService


def transfer_impact(
    repo: DomainRepository, actor: AccessContext, rooms: set[UUID], model: UUID | None
) -> list[UUID]:
    if not rooms or not {"timetable.read", "timetable.edit"} & actor.permissions:
        return []
    entries = repo.table("timetable_entries")
    versions = repo.table("timetable_versions")
    query = select(entries.c.id).where(entries.c.room_id.in_(rooms))
    if model:
        query = query.join(
            versions, versions.c.id == entries.c.timetable_version_id
        ).where(versions.c.distance_model_id == model)
    return list(repo.db.scalars(query))


class WorkloadRow(DomainInput):
    assignment_id: UUID | None = None
    assignment: TeachingAssignmentsCreate
    periods: dict[UUID, StrictInt] = Field(default_factory=dict, max_length=100)
    block_ids: list[UUID] | None = Field(default=None, max_length=100)


class Workloads(DomainInput):
    changes: list[WorkloadRow] = Field(min_length=1, max_length=500)


class ConfirmWorkloads(Workloads, RevisionCommand):
    pass


class WorkloadResult(DomainRead):
    preview_revision: str
    confirmation_available: bool
    blocked_row: int | None
    reason: str | None
    assignment_ids: list[UUID]
    issues: list[TimetableIssue]


def workloads(
    plan_id: UUID, payload: Workloads, actor: AccessContext, session: Session
) -> object:
    def for_table(name: str) -> TimetableService:
        return TimetableService(session, next(r for r in RESOURCES if r.name == name))

    current = for_table("teaching_assignments")
    weeks = for_table("teaching_assignment_weeks")
    blocks = for_table("teaching_block_members")
    repo = current.repo

    def action(fresh: AccessContext) -> dict[str, Any]:
        def plan() -> dict[str, Any]:
            repo.one("teaching_plans", id=plan_id)
            revision = digest(
                [
                    fresh.user.id,
                    plan_id,
                    PlanningSnapshot(repo).revision(),
                    [row.model_dump() for row in payload.changes],
                ]
            )
            ids: list[UUID] = []
            issues: list[TimetableIssue] = []
            index = 0

            def write() -> None:
                nonlocal index
                for row in payload.changes:
                    index += 1
                    require(
                        row.assignment.teaching_plan_id == plan_id,
                        "Vyberte úvazek tohoto plánu.",
                        reason="workload_plan_mismatch",
                    )
                    if row.assignment_id:
                        require(
                            row.assignment_id not in ids
                            and repo.one("teaching_assignments", id=row.assignment_id)[
                                "teaching_plan_id"
                            ]
                            == plan_id,
                            "Úvazek je duplicitní nebo v jiném plánu.",
                            reason="workload_assignment_invalid",
                        )
                        assignment_id = row.assignment_id
                        current.apply_patch(
                            fresh,
                            {"id": assignment_id},
                            row.assignment.model_copy(
                                update=row.assignment.model_dump()
                            ),
                        )
                    else:
                        assignment_id = current.apply_create(
                            fresh, row.assignment
                        ).model_dump()["id"]
                    ids.append(assignment_id)
                    for week_id, periods in row.periods.items():
                        require(
                            periods >= 0
                            and repo.one("teaching_cycle_weeks", id=week_id)[
                                "teaching_plan_id"
                            ]
                            == plan_id,
                            "Zkontrolujte týden a dotaci.",
                            reason="workload_week_invalid",
                        )
                        key = {
                            "teaching_assignment_id": assignment_id,
                            "cycle_week_id": week_id,
                        }
                        if repo.rows("teaching_assignment_weeks", **key):
                            weeks.apply_patch(
                                fresh,
                                key,
                                TeachingAssignmentWeeksPatch(periods=periods),
                            )
                        else:
                            weeks.apply_create(
                                fresh,
                                TeachingAssignmentWeeksCreate.model_validate(
                                    key | {"periods": periods}
                                ),
                            )
                    if row.block_ids is not None:
                        require(
                            len(row.block_ids) == len(set(row.block_ids)),
                            "Blok je uveden vícekrát.",
                            reason="workload_duplicate_block",
                        )
                        old = repo.rows(
                            "teaching_block_members",
                            teaching_assignment_id=assignment_id,
                        )
                        for item in old:
                            if item["block_id"] not in row.block_ids:
                                blocks.apply_delete(
                                    fresh,
                                    {
                                        "block_id": item["block_id"],
                                        "teaching_assignment_id": assignment_id,
                                    },
                                )
                        for block_id in set(row.block_ids) - {
                            r["block_id"] for r in old
                        }:
                            block = repo.one("teaching_blocks", id=block_id)
                            blocks.apply_create(
                                fresh,
                                TeachingBlockMembersCreate(
                                    block_id=block_id,
                                    teaching_assignment_id=assignment_id,
                                    cycle_week_id=block["cycle_week_id"],
                                ),
                            )
                for version in repo.rows(
                    "timetable_versions", teaching_plan_id=plan_id
                ):
                    issues.extend(
                        issue
                        for issue in version_issues(current, version)
                        if set(ids).intersection(issue.teaching_assignment_ids)
                    )

            if isinstance(payload, ConfirmWorkloads):
                if payload.expected_revision != revision:
                    reject("stale_revision", "Obnovte náhled úvazků.")
                write()
                error = None
            else:
                error = preview_validation(repo, write)
            return WorkloadResult(
                preview_revision=revision,
                confirmation_available=not error,
                blocked_row=index if error else None,
                reason=(error.reason or "workload_invalid") if error else None,
                assignment_ids=ids if isinstance(payload, ConfirmWorkloads) else [],
                issues=issues,
            ).model_dump(mode="json")

        if isinstance(payload, ConfirmWorkloads):
            return execute(repo, fresh, payload, "timetable.workloads", plan_id, plan)
        return plan()

    return current.transaction(actor, "timetable.edit", action)


def membership_lessons(
    repo: DomainRepository, actor: AccessContext, group_id: UUID, start: date, end: date
) -> list[UUID]:
    if not {"timetable.read", "timetable.edit"} & actor.permissions:
        return []
    lessons = repo.table("lesson_occurrences")
    entries = repo.table("timetable_entries")
    assignments = repo.table("teaching_assignments")
    query = (
        select(lessons.c.id)
        .join(entries, entries.c.id == lessons.c.timetable_entry_id)
        .join(assignments, assignments.c.id == entries.c.teaching_assignment_id)
        .where(
            assignments.c.group_id == group_id,
            lessons.c.scheduled_date >= start,
            lessons.c.scheduled_date < end,
        )
    )
    return list(repo.db.scalars(query))
