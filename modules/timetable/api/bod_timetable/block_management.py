from math import lcm
from typing import Any
from uuid import UUID

from bod_core.access.services import AccessContext
from bod_core.domain.schemas import DomainRead
from bod_core.domain.services import require
from fastapi.encoders import jsonable_encoder
from pydantic import Field

from .diagnostics import version_issues
from .models import TeachingBlockMembers, TeachingBlocks
from .planning import command, fail, validation_service
from .planning_schemas import PlanningCommand
from .repository import PlanningSnapshot
from .resources import RESOURCES
from .schemas import TeachingBlockMembersRead, TeachingBlocksRead
from .services import TimetableService


class BlockWrite(PlanningCommand):
    name: str = Field(min_length=1, max_length=100)
    cycle_week_id: UUID
    teaching_assignment_ids: list[UUID] = Field(min_length=2, max_length=200)


class BlockResult(DomainRead):
    command_id: UUID
    revision: str
    block: TeachingBlocksRead
    members: list[TeachingBlockMembersRead]


def save_block(
    current: TimetableService,
    actor: AccessContext,
    block_id: UUID,
    payload: BlockWrite,
) -> dict[str, Any]:
    def apply(fresh: AccessContext, snapshot: PlanningSnapshot) -> BlockResult:
        require(bool(payload.name.strip()), "Uveď název bloku.")
        identities = set(payload.teaching_assignment_ids)
        require(
            len(identities) == len(payload.teaching_assignment_ids),
            "Zadání je v bloku vícekrát.",
        )
        week = snapshot.one("teaching_cycle_weeks", id=payload.cycle_week_id)
        rows = snapshot.rows("teaching_blocks", id=block_id)
        old = rows[0] if rows else None
        block = {"id": block_id, "name": payload.name, "cycle_week_id": week["id"]}
        validator = TimetableService(
            current.repo.db, next(r for r in RESOURCES if r.name == "teaching_blocks")
        )
        validator.repo = snapshot
        validator.validate(block, old, fresh)
        if old:
            previous_week = snapshot.one(
                "teaching_cycle_weeks", id=old["cycle_week_id"]
            )
            require(
                previous_week["teaching_plan_id"] == week["teaching_plan_id"],
                "Blok nelze přesunout do jiného plánu.",
            )
        assignments = [
            snapshot.one("teaching_assignments", id=i)
            for i in sorted(identities, key=str)
        ]
        require(
            all(a["teaching_plan_id"] == week["teaching_plan_id"] for a in assignments),
            "Blok a zadání musí patřit do stejného plánu.",
        )
        periods = set()
        for assignment in assignments:
            loads = snapshot.rows(
                "teaching_assignment_weeks",
                teaching_assignment_id=assignment["id"],
                cycle_week_id=week["id"],
            )
            if not loads:
                fail(
                    "workload_missing",
                    "Doplň dotaci člena bloku.",
                    teaching_assignment_id=str(assignment["id"]),
                    cycle_week_id=str(week["id"]),
                    block_id=str(block_id),
                )
            periods.add(loads[0]["periods"])
        require(len(periods) == 1, "Členové bloku musí mít stejné dotace.")
        length = lcm(*(a["consecutive_periods"] for a in assignments))
        require(
            next(iter(periods)) % length == 0,
            "Dotace není násobkem požadované délky bloku.",
        )
        foreign = [
            m
            for m in snapshot.rows("teaching_block_members")
            if m["block_id"] != block_id
            and m["cycle_week_id"] == week["id"]
            and m["teaching_assignment_id"] in identities
        ]
        if foreign:
            fail(
                "assignment_already_in_block",
                "Zadání už patří do jiného bloku.",
                members=jsonable_encoder(foreign),
            )
        members = [
            {
                "block_id": block_id,
                "cycle_week_id": week["id"],
                "teaching_assignment_id": i,
            }
            for i in sorted(identities, key=str)
        ]
        proposed = snapshot.with_entries(snapshot.rows("timetable_entries"))
        proposed.data = proposed.data | {
            "teaching_blocks": [
                b for b in snapshot.rows("teaching_blocks") if b["id"] != block_id
            ]
            + [block],
            "teaching_block_members": [
                m
                for m in snapshot.rows("teaching_block_members")
                if m["block_id"] != block_id
            ]
            + members,
        }
        issues = [
            i
            for version in snapshot.rows(
                "timetable_versions", teaching_plan_id=week["teaching_plan_id"]
            )
            for i in version_issues(validation_service(current, proposed), version)
            if i.block_id == block_id and i.severity == "error"
        ]
        if issues:
            fail(
                "block_invalid",
                "Blok porušuje pravidla uložené výuky.",
                issues=[i.model_dump(mode="json") for i in issues],
            )
        previous_members = snapshot.rows("teaching_block_members", block_id=block_id)
        current.repo.remove_rows("teaching_block_members", block_id=block_id)
        current.repo.flush()
        entity = (
            current.repo.entity(TeachingBlocks, {"id": block_id})
            if old
            else TeachingBlocks(**block)
        )
        entity.name, entity.cycle_week_id = payload.name, week["id"]
        current.repo.add(entity)
        current.repo.flush()
        for member in members:
            current.repo.add(TeachingBlockMembers(**member))
        current.repo.flush()
        current.access.repo.audit(
            fresh,
            "timetable.block_saved",
            "teaching_blocks",
            str(block_id),
            before=jsonable_encoder({"block": old, "members": previous_members})
            if old
            else None,
            after=jsonable_encoder({"block": block, "members": members}),
            operation="updated" if old else "created",
        )
        return BlockResult(
            command_id=payload.command_id,
            revision=PlanningSnapshot(current.repo).revision(),
            block=TeachingBlocksRead.model_validate(entity),
            members=[TeachingBlockMembersRead.model_validate(m) for m in members],
        )

    return command(current, actor, payload, "save_block", block_id, apply)
