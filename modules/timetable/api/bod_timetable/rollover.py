from typing import Any
from uuid import UUID, uuid5

from bod_core.access.services import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.services import require
from bod_core.operations.service import digest

from .resources import RESOURCES
from .services import TimetableService


def inputs(repo: DomainRepository) -> dict[str, Any]:
    return {
        name: sorted(repo.rows(name), key=digest)
        for name in (
            "teaching_plans",
            "teaching_assignments",
            "teaching_assignment_weeks",
            "teaching_cycle_weeks",
            "teaching_cycle_steps",
            "teaching_blocks",
            "teaching_block_members",
            "timetable_versions",
            "timetable_preferences",
            "rooms",
        )
    }


def summary(repo: DomainRepository, school_year_id: UUID) -> dict[str, Any]:
    plans = repo.rows("teaching_plans", school_year_id=school_year_id)
    plan_ids = {p["id"] for p in plans}
    assignments = [
        a
        for a in repo.rows("teaching_assignments")
        if a["teaching_plan_id"] in plan_ids
    ]
    assignment_ids = {a["id"] for a in assignments}
    groups = {row["id"]: row for row in repo.rows("teaching_groups")}
    subjects = {row["id"]: row for row in repo.rows("subjects")}
    teachers = {row["id"]: row for row in repo.rows("users")}
    weeks = {row["id"]: row for row in repo.rows("teaching_cycle_weeks")}

    def teacher_name(identity: UUID) -> str:
        person = teachers[identity]
        return (
            person["display_name"]
            or " ".join(
                part for part in (person["first_name"], person["last_name"]) if part
            )
            or person["username"]
        )

    return {
        "teaching_plan_count": len(plans),
        "group_ids": sorted({str(a["group_id"]) for a in assignments}),
        "assignments": [
            {
                "id": str(a["id"]),
                "group_id": str(a["group_id"]),
                "group_name": groups[a["group_id"]]["name"],
                "teacher_id": str(a["teacher_id"]),
                "teacher_name": teacher_name(a["teacher_id"]),
                "subject_id": str(a["subject_id"]),
                "subject_name": subjects[a["subject_id"]]["name"],
                "periods": [
                    {
                        "cycle_week_id": str(w["cycle_week_id"]),
                        "cycle_week_name": weeks[w["cycle_week_id"]]["name"]
                        or weeks[w["cycle_week_id"]]["code"],
                        "periods": w["periods"],
                    }
                    for w in repo.rows(
                        "teaching_assignment_weeks", teaching_assignment_id=a["id"]
                    )
                ],
            }
            for a in assignments
        ],
        "versions": [
            {"id": str(v["id"]), "teaching_plan_id": str(v["teaching_plan_id"])}
            for v in repo.rows("timetable_versions")
            if v["teaching_plan_id"] in plan_ids
        ],
        "preferences": [
            {
                "id": str(p["id"]),
                "timetable_version_id": str(p["timetable_version_id"]),
                "code": p["code"],
                "weight": p["weight"],
                "parameters": p["parameters"] if p["parameters"] is not None else {},
            }
            for p in repo.rows("timetable_preferences")
            if any(
                v["id"] == p["timetable_version_id"]
                and v["teaching_plan_id"] in plan_ids
                for v in repo.rows("timetable_versions")
            )
        ],
        "blocks": [
            {
                "block_id": str(block_id),
                "assignment_ids": sorted(
                    str(m["teaching_assignment_id"]) for m in members
                ),
            }
            for block_id in {
                m["block_id"]
                for m in repo.rows("teaching_block_members")
                if m["teaching_assignment_id"] in assignment_ids
            }
            if (members := repo.rows("teaching_block_members", block_id=block_id))
        ],
    }


def apply(
    repo: DomainRepository,
    actor: AccessContext,
    source: dict[str, Any],
    target: dict[str, Any],
    group_map: dict[UUID, UUID],
    operation_id: UUID,
    selected_assignments: list[UUID] | None = None,
    source_version_ids: list[UUID] | None = None,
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
        assignments = [
            a
            for a in repo.rows("teaching_assignments", teaching_plan_id=plan["id"])
            if a["group_id"] in group_map
            and (selected_assignments is None or a["id"] in selected_assignments)
        ]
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
                members = repo.rows("teaching_block_members", block_id=block["id"])
                selected = [
                    m for m in members if m["teaching_assignment_id"] in mapping
                ]
                if not selected:
                    continue
                require(
                    len(selected) == len(members),
                    "Nelze přenést neúplný souběžný blok.",
                )
                copy("teaching_blocks", block)
                for member in members:
                    copy("teaching_block_members", member)
        if repo.rows("teaching_cycle_steps", teaching_plan_id=new_plan.id):
            current.regenerate_calendar(new_plan.id)
        for version in repo.rows("timetable_versions", teaching_plan_id=plan["id"]):
            if version["id"] not in (source_version_ids or []):
                continue
            copied_version = copy(
                "timetable_versions",
                version,
                status="draft",
                is_fully_replaced=False,
                based_on_version_id=None,
                valid_from=target["starts_on"],
                valid_to=target["ends_on"],
            )
            for rule in repo.rows(
                "timetable_preferences", timetable_version_id=version["id"]
            ):
                parameters = dict(rule["parameters"] or {})
                for key, ids in (
                    ("group_id", group_map),
                    ("teaching_assignment_id", mapping),
                ):
                    if parameters.get(key):
                        old_id = UUID(str(parameters[key]))
                        require(
                            old_id in ids, "Pravidlo odkazuje na nepřenesený záznam."
                        )
                        parameters[key] = str(ids[old_id])
                copy(
                    "timetable_preferences",
                    rule,
                    timetable_version_id=copied_version.id,
                    parameters=parameters,
                )
