from typing import Any
from uuid import UUID, uuid5

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import require
from bod_core.operations.service import digest

from .resources import RESOURCES
from .service import TimetableService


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
    teachers = {row["id"]: row for row in repo.rows("people")}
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
    group_map: dict[UUID, list[UUID]],
    operation_id: UUID,
    selected_assignments: list[UUID] | None = None,
    source_version_ids: list[UUID] | None = None,
    block_actions: dict[UUID, str] | None = None,
    preference_targets: dict[UUID, list[int]] | None = None,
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
                    data[k] = mapping.get(v, v)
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
        assignment_targets: dict[UUID, list[UUID]] = {}
        for assignment in assignments:
            current.user_role(assignment["teacher_id"], "teacher")
            workloads = repo.rows(
                "teaching_assignment_weeks", teaching_assignment_id=assignment["id"]
            )
            assignment_targets[assignment["id"]] = []
            for group_id in group_map[assignment["group_id"]]:
                existing = repo.rows(
                    "teaching_assignments",
                    teaching_plan_id=new_plan.id,
                    group_id=group_id,
                    subject_id=assignment["subject_id"],
                    teacher_id=assignment["teacher_id"],
                )
                if existing:
                    candidate = existing[0]
                    require(
                        all(
                            candidate[key] == assignment[key]
                            for key in (
                                "consecutive_periods",
                                "preferred_start_position",
                                "required_room_type_code",
                                "required_fixed_equipment",
                            )
                        ),
                        "Slučované úvazky mají rozdílné podmínky.",
                        reason="rollover_assignment_merge_conflict",
                        context={
                            "assignment_id": str(assignment["id"]),
                            "group_id": str(group_id),
                        },
                    )
                    actual = {
                        r["cycle_week_id"]: r["periods"]
                        for r in repo.rows(
                            "teaching_assignment_weeks",
                            teaching_assignment_id=candidate["id"],
                        )
                    }
                    desired = {
                        mapping[r["cycle_week_id"]]: r["periods"] for r in workloads
                    }
                    require(
                        actual == desired,
                        "Slučované úvazky mají rozdílnou dotaci.",
                        reason="rollover_assignment_workload_conflict",
                        context={
                            "assignment_id": str(assignment["id"]),
                            "group_id": str(group_id),
                        },
                    )
                    new_id = candidate["id"]
                else:
                    new_id = uuid5(
                        operation_id,
                        "assignment:" + str(assignment["id"]) + ":" + str(group_id),
                    )
                    copy(
                        "teaching_assignments", assignment, id=new_id, group_id=group_id
                    )
                    mapping[assignment["id"]] = new_id
                    for workload in workloads:
                        copy("teaching_assignment_weeks", workload)
                mapping[assignment["id"]] = new_id
                assignment_targets[assignment["id"]].append(new_id)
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
                action = (block_actions or {}).get(block["id"], "transfer")
                if action == "skip":
                    continue
                require(
                    len(selected) == len(members),
                    "Nelze přenést neúplný souběžný blok.",
                )
                choices = [
                    assignment_targets[m["teaching_assignment_id"]] for m in members
                ]
                count = max(map(len, choices))
                context = {
                    "block_id": str(block["id"]),
                    "assignment_ids": [
                        str(m["teaching_assignment_id"]) for m in members
                    ],
                    "target_assignment_ids": [
                        [str(uid) for uid in targets] for targets in choices
                    ],
                    "actions": ["transfer", "split", "merge", "skip"],
                }
                require(
                    count == 1
                    or action == "split"
                    and all(len(items) == count for items in choices),
                    "Rozdělený blok vyžaduje stejný počet cílových skupin.",
                    reason="rollover_block_targets_required",
                    context=context,
                )
                for index in range(count):
                    destinations = {items[index] for items in choices}
                    require(
                        len(destinations) >= 2
                        and (action == "merge" or len(destinations) == len(members)),
                        "Sloučený blok vyžaduje alespoň dva různé úvazky.",
                        reason="rollover_block_merge_conflict",
                        context=context,
                    )
                    block_id = uuid5(operation_id, f"block:{block['id']}:{index}")
                    name = (
                        block["name"]
                        if count == 1
                        else f"{block['name'][:90]} {index + 1}"
                    )
                    copy("teaching_blocks", block, id=block_id, name=name)
                    for destination in sorted(destinations):
                        copy(
                            "teaching_block_members",
                            members[0],
                            block_id=block_id,
                            teaching_assignment_id=destination,
                        )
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
                indices = (preference_targets or {}).get(rule["id"])
                if indices == []:
                    continue
                parameters = dict(rule["parameters"] or {})
                options = {}
                for key, targets in (
                    ("group_id", group_map),
                    ("teaching_assignment_id", assignment_targets),
                ):
                    if parameters.get(key):
                        old_id = UUID(str(parameters[key]))
                        require(
                            old_id in targets,
                            "Pravidlo odkazuje na nepřenesený záznam.",
                        )
                        options[key] = targets[old_id]
                count = max((len(items) for items in options.values()), default=1)
                selected_indices = [0] if indices is None else indices
                require(
                    (count == 1 or indices is not None)
                    and len(set(selected_indices)) == len(selected_indices)
                    and all(0 <= index < count for index in selected_indices)
                    and all(len(items) in {1, count} for items in options.values()),
                    "Vyberte cíle pravidla.",
                    reason="rollover_preference_targets_required",
                    context={
                        "preference_id": str(rule["id"]),
                        "target_indices": list(range(count)),
                        "targets": {
                            key: [str(uid) for uid in values]
                            for key, values in options.items()
                        },
                    },
                )
                for index in selected_indices:
                    values = {
                        key: str(items[0 if len(items) == 1 else index])
                        for key, items in options.items()
                    }
                    copy(
                        "timetable_preferences",
                        rule,
                        id=uuid5(operation_id, f"preference:{rule['id']}:{index}"),
                        timetable_version_id=copied_version.id,
                        parameters=parameters | values,
                    )
