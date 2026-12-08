from typing import Any
from uuid import UUID, uuid4

from bod_core.access.services import AccessContext
from bod_core.domain.services import require

from .models import TeachingCycleSteps, TeachingCycleWeeks, TeachingPlans
from .planning import command, fail
from .planning_schemas import CycleOverview, CycleResult, ReplaceCycle
from .repository import PlanningSnapshot
from .schemas import (
    TeachingCycleStepsRead,
    TeachingCycleWeeksRead,
    TeachingPlanCalendarWeeksRead,
)
from .services import TimetableService


def cycle_overview(snapshot: PlanningSnapshot, plan_id: UUID) -> CycleOverview:
    plan = snapshot.one("teaching_plans", id=plan_id)
    return CycleOverview(
        teaching_plan_id=plan_id,
        revision=snapshot.revision(),
        cycle_anchor_monday=plan["cycle_anchor_monday"],
        weeks=[
            TeachingCycleWeeksRead.model_validate(w)
            for w in sorted(
                snapshot.rows("teaching_cycle_weeks", teaching_plan_id=plan_id),
                key=lambda w: w["position"],
            )
        ],
        steps=[
            TeachingCycleStepsRead.model_validate(s)
            for s in sorted(
                snapshot.rows("teaching_cycle_steps", teaching_plan_id=plan_id),
                key=lambda s: s["position"],
            )
        ],
        calendar=[
            TeachingPlanCalendarWeeksRead.model_validate(w)
            for w in sorted(
                snapshot.rows("teaching_plan_calendar_weeks", teaching_plan_id=plan_id),
                key=lambda w: w["week_starts_on"],
            )
        ],
    )


def replace_cycle(
    current: TimetableService,
    actor: AccessContext,
    plan_id: UUID,
    payload: ReplaceCycle,
) -> dict[str, Any]:
    def apply(fresh: AccessContext, snapshot: PlanningSnapshot) -> CycleResult:
        plan = snapshot.one("teaching_plans", id=plan_id)
        if plan["frozen_at"] is not None:
            fail(
                "plan_frozen", "Plán výuky je zmrazený.", teaching_plan_id=str(plan_id)
            )
        require(
            payload.cycle_anchor_monday.weekday() == 0, "Kotva cyklu musí být pondělí."
        )
        codes = [w.code for w in payload.weeks]
        require(len(set(codes)) == len(codes), "Kódy typů týdnů musí být unikátní.")
        require(
            all(s.week_code in codes for s in payload.steps),
            "Krok odkazuje na neznámý typ týdne.",
        )
        before = cycle_overview(snapshot, plan_id)
        existing = {
            w["id"]: w
            for w in snapshot.rows("teaching_cycle_weeks", teaching_plan_id=plan_id)
        }
        by_code = {w["code"]: w for w in existing.values()}
        pending: list[TeachingCycleWeeks] = []
        for position, definition in enumerate(payload.weeks, start=1):
            identity = definition.id or by_code.get(definition.code, {}).get("id")
            require(
                definition.id is None or definition.id in existing,
                "Typ týdne nepatří do upravovaného plánu.",
            )
            if identity:
                entity = current.repo.entity(TeachingCycleWeeks, {"id": identity})
            else:
                entity = TeachingCycleWeeks(
                    teaching_plan_id=plan_id, position=position, code=definition.code
                )
            pending.append(entity)
        require(
            len({w.id for w in pending}) == len(pending),
            "Typ týdne je v požadavku vícekrát.",
        )
        removed = set(existing) - {w.id for w in pending}
        for identity in removed:
            referenced = any(
                snapshot.rows(table, cycle_week_id=identity)
                for table in (
                    "teaching_assignment_weeks",
                    "teaching_blocks",
                    "teaching_block_members",
                    "timetable_entries",
                )
            ) or bool(
                snapshot.rows(
                    "teaching_plan_calendar_weeks",
                    cycle_week_id=identity,
                    is_override=True,
                )
            )
            if referenced:
                fail(
                    "cycle_week_in_use",
                    "Používaný typ týdne nelze odstranit.",
                    cycle_week_id=str(identity),
                )
        current.repo.remove_rows(
            "teaching_plan_calendar_weeks", teaching_plan_id=plan_id, is_override=False
        )
        current.repo.remove_rows("teaching_cycle_steps", teaching_plan_id=plan_id)
        for identity in removed:
            current.repo.remove(
                current.repo.entity(TeachingCycleWeeks, {"id": identity})
            )
        current.repo.flush()
        # docasne kladne pozice a volne kody umozni atomickou zamenu poradi i kodu
        occupied = set(codes) | set(by_code)
        temporary_position = max(
            [w["position"] for w in existing.values()] + [len(pending)]
        )
        require(
            temporary_position + len(pending) <= 32767,
            "Pořadí typů týdnů je mimo povolený rozsah.",
        )
        for index, entity in enumerate(pending, start=1):
            if entity.id in existing:
                temporary = uuid4().hex[:20]
                while temporary in occupied:
                    temporary = uuid4().hex[:20]
                occupied.add(temporary)
                entity.position = temporary_position + index
                entity.code = temporary
        current.repo.flush()
        for index, (entity, definition) in enumerate(
            zip(pending, payload.weeks, strict=True), start=1
        ):
            entity.position, entity.code, entity.name = (
                index,
                definition.code,
                definition.name,
            )
            current.repo.add(entity)
        current.repo.flush()
        new_by_code = {w.code: w.id for w in pending}
        for index, step in enumerate(payload.steps, start=1):
            current.repo.add(
                TeachingCycleSteps(
                    teaching_plan_id=plan_id,
                    position=index,
                    cycle_week_id=new_by_code[step.week_code],
                    duration_weeks=step.duration_weeks,
                )
            )
        entity_plan = current.repo.entity(TeachingPlans, {"id": plan_id})
        entity_plan.cycle_anchor_monday = payload.cycle_anchor_monday
        current.repo.flush()
        current.regenerate_calendar(plan_id)
        after = cycle_overview(PlanningSnapshot(current.repo), plan_id)
        current.access.repo.audit(
            fresh,
            "timetable.cycle_replaced",
            "teaching_plans",
            str(plan_id),
            before=before.model_dump(mode="json"),
            after=after.model_dump(mode="json"),
            operation="updated",
        )
        return CycleResult(**after.model_dump(), command_id=payload.command_id)

    return command(current, actor, payload, "replace_cycle", plan_id, apply)
