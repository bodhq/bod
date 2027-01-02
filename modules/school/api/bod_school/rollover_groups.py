from datetime import timedelta
from typing import Any
from uuid import UUID, uuid5

from bod_core.access.service import AccessContext
from bod_core.domain.service import require

from .models import (
    GroupDivisions,
    GroupSpecializationRules,
    GroupStudyFieldRules,
    TeachingGroupMemberships,
    TeachingGroups,
)
from .repository import group_students


def group_plan(
    current: Any, request: Any, students: list[Any]
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    if not request.copy_groups:
        require(
            not request.group_destinations,
            "Mapování skupin vyžaduje jejich přenos.",
            reason="rollover_group_copy_disabled",
        )
        return [], []
    repo = current.repo
    divisions = {r["id"]: r for r in repo.rows("group_divisions")}
    existing_names = {
        row["name"]
        for row in repo.rows(
            "teaching_groups", school_year_id=request.target_school_year_id
        )
    }
    planned_names: dict[str, str | None] = {}
    target_ids = {
        row.target_class_id: row.target_name
        for row in request.classes
        if row.target_class_id
    }
    target_names = {row.target_name for row in request.classes}
    targets: dict[UUID, set[str]] = {}
    for row in request.classes:
        targets.setdefault(row.source_class_id, set()).add(row.target_name)
    for student in students:
        if not student.graduated:
            targets.setdefault(student.source_class_id, set()).add(
                student.target_class_name
            )
    sources_by_target = {
        name: {source for source, names in targets.items() if name in names}
        for name in target_names
    }
    explicit: dict[UUID, list[Any]] = {}
    for destination in request.group_destinations:
        explicit.setdefault(destination.source_group_id, []).append(destination)
    groups = repo.rows("teaching_groups", school_year_id=request.source_school_year_id)
    require(
        set(explicit) <= {g["id"] for g in groups},
        "Neznámá zdrojová skupina.",
        reason="rollover_group_source_unknown",
    )
    result, issues = [], []
    for group in groups:
        source_class = group["source_class_id"] or divisions.get(
            group["division_id"], {}
        ).get("class_id")
        expected = targets.get(source_class, set()) if source_class else {None}
        if not expected:
            require(
                group["id"] not in explicit,
                "Skupina nemá postupující třídu.",
                reason="rollover_group_source_not_moving",
            )
            continue
        mappings = explicit.get(group["id"])
        ambiguous = len(expected) > 1 or any(
            name is not None and len(sources_by_target[name]) > 1 for name in expected
        )
        if mappings is None and ambiguous:
            issues.append(
                {
                    "code": "rollover_group_targets_required",
                    "context": {
                        "group_id": str(group["id"]),
                        "group_name": group["name"],
                        "target_class_names": sorted(expected, key=str),
                        "field": "group_destinations",
                    },
                }
            )
            continue
        selected = []
        for mapping in mappings or []:
            name = mapping.target_class_name
            if mapping.target_class_id:
                require(
                    mapping.target_class_id in target_ids,
                    "Neznámý cíl skupiny.",
                    reason="rollover_group_target_unknown",
                )
                resolved = target_ids[mapping.target_class_id]
                require(
                    name is None or name == resolved,
                    "Cíl skupiny si odporuje.",
                    reason="rollover_group_target_conflict",
                )
                name = resolved
            selected.append((name, mapping.target_group_name))
        if mappings is None:
            selected = [(name, None) for name in expected]
        require(
            len(selected) == len({name for name, _ in selected}),
            "Skupina má stejný cíl vícekrát.",
            reason="rollover_group_target_duplicate",
        )
        require(
            {name for name, _ in selected} == expected,
            "Mapování musí pokrývat všechny cíle skupiny.",
            reason="rollover_group_targets_incomplete",
            context={
                "group_id": str(group["id"]),
                "target_class_names": sorted(expected, key=str),
            },
        )
        for target_name, custom_name in selected:
            if custom_name is not None:
                name, name_source = custom_name, "explicit"
            elif group["membership_mode"] == "class_enrollment":
                name, name_source = target_name, "target_class"
            else:
                name, name_source = group["name"], "source_group"
            # stejne jmeno muze pri slouceni oznacovat jednu cilovou skupinu
            if (
                name in existing_names
                or planned_names.setdefault(name, target_name) != target_name
            ):
                issues.append(
                    {
                        "code": "rollover_group_name_conflict",
                        "context": {
                            "group_id": str(group["id"]),
                            "group_name": name,
                            "target_class_name": target_name,
                            "field": "group_destinations",
                        },
                    }
                )
            result.append(
                {
                    "source_group_id": group["id"],
                    "target_class_name": target_name,
                    "name": name,
                    "name_source": name_source,
                }
            )
    return result, issues


def copy_groups(
    current: Any,
    actor: AccessContext,
    request: Any,
    students: list[Any],
    operation_id: UUID,
    class_ids: dict[str, UUID],
    create: Any,
) -> dict[UUID, list[UUID]]:
    repo = current.repo
    projected, issues = group_plan(current, request, students)
    require(
        not issues,
        "Doplň mapování skupin.",
        reason="rollover_group_targets_required",
        context={"issues": issues},
    )
    groups = {r["id"]: r for r in repo.rows("teaching_groups")}
    divisions = {r["id"]: r for r in repo.rows("group_divisions")}
    year = repo.one("school_years", id=request.target_school_year_id)
    source = repo.one("school_years", id=request.source_school_year_id)
    targets = {
        (s.student_id, s.source_class_id): s.target_class_name
        for s in students
        if not s.graduated
    }
    moving = {student for student, _ in targets}
    created_groups: dict[tuple[str | None, str], Any] = {}
    created_divisions: dict[tuple[UUID, str], UUID] = {}
    mapping: dict[UUID, list[UUID]] = {}
    for row in projected:
        group = groups[row["source_group_id"]]
        target_name = row["target_class_name"]
        division_id = None
        if group["division_id"]:
            division = divisions[group["division_id"]]
            key = (division["id"], target_name)
            if key not in created_divisions:
                # puvod deleni zustava rozlisitelny i pri slouceni trid
                name = division["name"]
                if repo.rows(
                    "group_divisions", class_id=class_ids[target_name], name=name
                ):
                    name += " / " + repo.one("classes", id=division["class_id"])["name"]
                entity = create(
                    "group_divisions",
                    GroupDivisions,
                    {
                        "id": uuid5(operation_id, "division:" + str(key)),
                        "class_id": class_ids[target_name],
                        "name": name,
                        "method": division["method"],
                        "effective_from": year["starts_on"],
                        "created_by": actor.user.id,
                    },
                )
                created_divisions[key] = entity.id
            division_id = created_divisions[key]
        group_key = (target_name, row["name"])
        if group_key not in created_groups:
            entity = create(
                "teaching_groups",
                TeachingGroups,
                {
                    "id": uuid5(operation_id, "group:" + str(group_key)),
                    "school_year_id": year["id"],
                    "name": row["name"],
                    "membership_mode": group["membership_mode"],
                    "source_class_id": class_ids[target_name]
                    if group["membership_mode"] == "class_enrollment"
                    else None,
                    "division_id": division_id,
                    "position": group["position"],
                    "description": group["description"],
                },
            )
            created_groups[group_key] = entity
        entity = created_groups[group_key]
        require(
            entity.membership_mode == group["membership_mode"]
            and entity.division_id == division_id,
            "Cílové skupiny mají neslučitelný typ.",
            reason="rollover_group_merge_conflict",
        )
        mapping.setdefault(group["id"], []).append(entity.id)
        if group["membership_mode"] == "explicit":
            members = group_students(
                repo, group["id"], source["ends_on"] - timedelta(days=1)
            )
            for student_id in sorted(members & moving, key=str):
                if (
                    group["division_id"]
                    and targets.get(
                        (student_id, divisions[group["division_id"]]["class_id"])
                    )
                    != target_name
                ):
                    continue
                if repo.rows(
                    "teaching_group_memberships",
                    group_id=entity.id,
                    student_id=student_id,
                ):
                    continue
                create(
                    "teaching_group_memberships",
                    TeachingGroupMemberships,
                    {
                        "id": uuid5(
                            operation_id,
                            "membership:" + str(entity.id) + ":" + str(student_id),
                        ),
                        "group_id": entity.id,
                        "student_id": student_id,
                        "valid_from": year["starts_on"],
                        "valid_to": year["ends_on"],
                        "origin": "manual",
                        "created_by": actor.user.id,
                    },
                )
        for table, model, field in (
            (
                "group_specialization_rules",
                GroupSpecializationRules,
                "specialization_id",
            ),
            ("group_study_field_rules", GroupStudyFieldRules, "study_field_id"),
        ):
            for rule in repo.rows(table, group_id=group["id"]):
                if not repo.rows(table, group_id=entity.id, **{field: rule[field]}):
                    create(table, model, {"group_id": entity.id, field: rule[field]})
    return mapping
