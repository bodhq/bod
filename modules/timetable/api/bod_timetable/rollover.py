from typing import Any
from uuid import UUID, uuid5

from bod_core.access.services import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.services import require

from .resources import RESOURCES
from .services import TimetableService


def inputs(repo: DomainRepository) -> dict[str, Any]:
    return {
        name: repo.rows(name)
        for name in (
            "teaching_plans",
            "teaching_assignments",
            "teaching_assignment_weeks",
            "teaching_cycle_weeks",
            "teaching_cycle_steps",
            "teaching_blocks",
            "teaching_block_members",
        )
    }


def summary(repo: DomainRepository, school_year_id: UUID) -> dict[str, Any]:
    plans = repo.rows("teaching_plans", school_year_id=school_year_id)
    plan_ids = {p["id"] for p in plans}
    return {
        "teaching_plan_count": len(plans),
        "group_ids": sorted(
            {
                str(a["group_id"])
                for a in repo.rows("teaching_assignments")
                if a["teaching_plan_id"] in plan_ids
            }
        ),
    }


def apply(
    repo: DomainRepository,
    actor: AccessContext,
    source: dict[str, Any],
    target: dict[str, Any],
    group_map: dict[UUID, UUID],
    operation_id: UUID,
) -> None:
    current = TimetableService(
        repo.db, next(r for r in RESOURCES if r.name == "teaching_plans")
    )
    plans = repo.rows("teaching_plans", school_year_id=source["id"])
    if plans:
        current.access.require(actor, "timetable.edit")
    for plan in plans:
        mapping: dict[UUID, UUID] = {}

        def copy(
            table: str,
            row: dict[str, Any],
            mapping: dict[UUID, UUID] = mapping,
            **overrides: Any,
        ) -> Any:
            resource = next(r for r in RESOURCES if r.name == table)
            data = {
                k: v
                for k, v in row.items()
                if k not in {"created_at", "created_by", "frozen_at", "published_at"}
            }
            if "id" in row:
                mapping[row["id"]] = uuid5(operation_id, table + ":" + str(row["id"]))
            for k, v in list(data.items()):
                if isinstance(v, UUID):
                    data[k] = mapping.get(v, group_map.get(v, v))
            data.update(overrides)
            if "created_by" in resource.model.model_fields:
                data["created_by"] = actor.user.id
            entity = resource.model.model_validate(data)
            repo.add(entity)
            repo.flush()
            TimetableService(repo.db, resource).audit(actor, entity, "created", None)
            return entity

        delta = target["starts_on"] - source["starts_on"]
        anchor = plan["cycle_anchor_monday"] + delta
        from datetime import timedelta

        anchor -= timedelta(days=anchor.weekday())
        new_plan = copy(
            "teaching_plans",
            plan,
            school_year_id=target["id"],
            cycle_anchor_monday=anchor,
        )
        for table in ("teaching_cycle_weeks", "teaching_cycle_steps"):
            for row in repo.rows(table, teaching_plan_id=plan["id"]):
                copy(table, row)
        assignments = repo.rows("teaching_assignments", teaching_plan_id=plan["id"])
        for assignment in assignments:
            require(
                assignment["group_id"] in group_map,
                "Úvazek odkazuje na skupinu, která nepřechází do nového roku.",
            )
            current.user_role(assignment["teacher_id"], "teacher")
            copy("teaching_assignments", assignment)
            for workload in repo.rows(
                "teaching_assignment_weeks", teaching_assignment_id=assignment["id"]
            ):
                copy("teaching_assignment_weeks", workload)
        weeks = {
            w["id"]
            for w in repo.rows("teaching_cycle_weeks", teaching_plan_id=plan["id"])
        }
        for block in repo.rows("teaching_blocks"):
            if block["cycle_week_id"] in weeks:
                copy("teaching_blocks", block)
                for member in repo.rows("teaching_block_members", block_id=block["id"]):
                    copy("teaching_block_members", member)
        current.regenerate_calendar(new_plan.id)
