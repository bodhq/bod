"""Clone frozen teaching plans into independent, editable drafts."""

from typing import Any
from uuid import UUID, uuid4

from bod_core.access.service import AccessContext
from bod_core.domain.service import require

from .resources import RESOURCES
from .service import TimetableService


def clone_version(
    service: TimetableService,
    actor: AccessContext,
    version_id: UUID,
    name: str,
    plan_name: str,
    *,
    _actor: AccessContext | None = None,
) -> Any:
    def action(fresh: AccessContext) -> Any:
        from .comparison import capture
        from .models import TimetableOrigins

        repo = service.repo
        capture(service, fresh, version_id)
        copied_entities: list[tuple[str, UUID, UUID]] = []
        version = repo.one("timetable_versions", id=version_id)
        plan = repo.one("teaching_plans", id=version["teaching_plan_id"])
        mapping: dict[UUID, UUID] = {}
        new_plan_id = uuid4()
        mapping[plan["id"]] = new_plan_id

        def copy_row(table: str, row: dict[str, Any], **overrides: Any) -> Any:
            resource = next(r for r in RESOURCES if r.name == table)
            data = dict(row)
            for field in (
                "id",
                "created_at",
                "updated_at",
                "frozen_at",
                "calendar_batch_id",
                "published_at",
            ):
                data.pop(field, None)
            for field, value in list(data.items()):
                if isinstance(value, UUID) and value in mapping:
                    data[field] = mapping[value]
            if "id" in row:
                new_id = mapping.setdefault(row["id"], uuid4())
                data["id"] = new_id
            for field in ("created_by", "updated_by"):
                if field in resource.model.model_fields:
                    data[field] = fresh.user.id
            data.update(overrides)
            if table == "timetable_preferences" and data.get("parameters"):
                parameters = dict(data["parameters"])
                if parameters.get("teaching_assignment_id"):
                    try:
                        source_id = UUID(str(parameters["teaching_assignment_id"]))
                    except ValueError:
                        pass
                    else:
                        parameters["teaching_assignment_id"] = str(
                            mapping.get(source_id, source_id)
                        )
                data["parameters"] = parameters
            if "id" in row:
                copied_entities.append((table, row["id"], data["id"]))
            entity = resource.model.model_validate(data)
            repo.add(entity)
            repo.flush()
            TimetableService(repo.db, resource).audit(fresh, entity, "created", None)
            return entity

        copy_row("teaching_plans", plan, name=plan_name)
        for table in (
            "teaching_cycle_weeks",
            "teaching_cycle_steps",
            "teaching_plan_calendar_weeks",
            "teaching_plan_calendar_days",
            "teaching_assignments",
        ):
            for row in repo.rows(table, teaching_plan_id=plan["id"]):
                copy_row(table, row)
        assignments = {
            r["id"]
            for r in repo.rows("teaching_assignments", teaching_plan_id=plan["id"])
        }
        weeks = {
            r["id"]
            for r in repo.rows("teaching_cycle_weeks", teaching_plan_id=plan["id"])
        }
        for row in repo.rows("teaching_assignment_weeks"):
            if row["teaching_assignment_id"] in assignments:
                copy_row("teaching_assignment_weeks", row)
        blocks = [
            r for r in repo.rows("teaching_blocks") if r["cycle_week_id"] in weeks
        ]
        for block in blocks:
            copy_row("teaching_blocks", block)
            for row in repo.rows("teaching_block_members", block_id=block["id"]):
                copy_row("teaching_block_members", row)
        entity = copy_row(
            "timetable_versions",
            version,
            name=name,
            status="draft",
            is_fully_replaced=False,
            based_on_version_id=version_id,
        )
        for table in ("timetable_entries", "timetable_preferences"):
            for row in repo.rows(table, timetable_version_id=version_id):
                copy_row(table, row)
        from .preference_defaults import install_defaults

        install_defaults(service, fresh, entity.id)
        origins = {
            (r["entity_type"], r["copy_id"]): r["root_id"]
            for r in repo.rows("timetable_origins")
        }
        for table, source_id, copy_id in copied_entities:
            repo.add(
                TimetableOrigins(
                    timetable_version_id=entity.id,
                    entity_type=table,
                    copy_id=copy_id,
                    source_id=source_id,
                    root_id=origins.get((table, source_id), source_id),
                )
            )
        repo.flush()
        capture(service, fresh, entity.id)
        require(entity.teaching_plan_id == new_plan_id, "Kopie musí mít vlastní plán.")
        return entity

    if _actor is not None:
        return action(_actor)
    return service.transaction(actor, "timetable.edit", action)
