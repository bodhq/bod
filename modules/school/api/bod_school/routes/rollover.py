from datetime import timedelta
from typing import Any
from uuid import UUID, uuid4, uuid5

from bod_core.access.repository import AccessError
from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import authorize, instant, require
from bod_core.modules import hook_results
from bod_core.operations.models import OperationPlan
from bod_core.operations.schemas import RevisionCommand
from bod_core.operations.service import execute, preview_validation, reject
from bod_core.users.models import utcnow
from fastapi import Query

from ..resources import RESOURCES
from ..rollover import (
    RolloverBlockingIssue,
    RolloverPreferenceReview,
    RolloverPreview,
    RolloverRequest,
    RolloverResult,
    RolloverSkippedWorkload,
    RolloverState,
    RolloverWorkloadReview,
    WorkloadComparison,
    WorkloadPeriodChange,
    apply_rollover,
    projected_students,
    revision,
)
from ..service import SchoolDomainService

router = domain_router("/school/year-rollovers", "school year rollover")


@router.post("/previews", response_model=RolloverPreview, status_code=201)
def preview(
    payload: RolloverRequest,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def action(fresh: AccessContext) -> RolloverPreview:
        students = projected_students(current, payload)
        from ..rollover_groups import group_plan

        group_rows, group_issues = group_plan(current, payload, students)
        groups = [{"id": row["source_group_id"]} for row in group_rows]
        dependent = (
            hook_results(
                "school.rollover_summary", current.repo, payload.source_school_year_id
            )
            if payload.copy_teaching_assignments
            else []
        )
        if sum(item["teaching_plan_count"] for item in dependent) > 0:
            current.access.require(fresh, "timetable.edit")
        assignments = [a for item in dependent for a in item["assignments"]]
        available = {a["id"] for a in assignments}
        requested = (
            {str(identity) for identity in payload.teaching_assignment_ids}
            if payload.teaching_assignment_ids is not None
            else available
        )
        require(requested <= available, "Výběr obsahuje neznámý úvazek.")
        group_ids = {str(g["id"]) for g in groups}
        copied = {
            a["id"]
            for a in assignments
            if a["id"] in requested and a["group_id"] in group_ids
        }
        targets = {
            str(target.assignment_id): target for target in payload.target_workloads
        }
        require(
            len(targets) == len(payload.target_workloads) and set(targets) <= copied,
            "Cílové dotace musí jednoznačně odkazovat na přenášené úvazky.",
        )
        comparisons: dict[str, WorkloadComparison] = {}
        for assignment in assignments:
            target = targets.get(assignment["id"])
            if target is None:
                continue
            current.user_role(target.teacher_id, "teacher")
            existing = {
                str(row["cycle_week_id"]): row["periods"]
                for row in assignment["periods"]
            }
            proposed = {str(row.cycle_week_id): row.periods for row in target.periods}
            require(
                len(proposed) == len(target.periods) and set(proposed) == set(existing),
                "Cílové dotace musí obsahovat právě stejné týdny cyklu.",
            )
            comparisons[assignment["id"]] = WorkloadComparison(
                target_teacher_id=target.teacher_id,
                teacher_changed=str(target.teacher_id) != assignment["teacher_id"],
                period_changes=[
                    WorkloadPeriodChange(
                        cycle_week_id=UUID(week),
                        current_periods=existing[week],
                        target_periods=proposed[week],
                    )
                    for week in sorted(existing)
                    if existing[week] != proposed[week]
                ],
            )
        assignments_by_teacher: dict[str, list[str]] = {}
        for assignment in assignments:
            if assignment["id"] in copied:
                assignments_by_teacher.setdefault(assignment["teacher_id"], []).append(
                    assignment["id"]
                )
        blocking_issues = [RolloverBlockingIssue(**issue) for issue in group_issues]
        for teacher_id, assignment_ids in sorted(assignments_by_teacher.items()):
            try:
                current.user_role(UUID(teacher_id), "teacher")
            except AccessError:
                blocking_issues.append(
                    RolloverBlockingIssue(
                        code="teacher_ineligible",
                        teacher_id=UUID(teacher_id),
                        assignment_ids=[
                            UUID(identity) for identity in sorted(assignment_ids)
                        ],
                    )
                )
        version_ids = {
            str(identity) for identity in payload.source_timetable_version_ids
        }
        versions = [
            v for item in dependent for v in item["versions"] if v["id"] in version_ids
        ]
        require(
            len(version_ids)
            == len(payload.source_timetable_version_ids)
            == len(versions)
            and len({v["teaching_plan_id"] for v in versions}) == len(versions),
            "Vyber nejvýše jednu existující variantu každého přenášeného plánu.",
        )
        preference_review = []
        teacher_eligibility: dict[UUID, bool] = {}
        room_availability: dict[UUID, bool] = {}
        for item in dependent:
            for rule in item["preferences"]:
                if rule["timetable_version_id"] not in version_ids:
                    continue
                parameters = rule["parameters"]
                require(
                    isinstance(parameters, dict),
                    "Pravidlo nemá platné parametry.",
                    reason="rollover_preference_parameters_invalid",
                    context={"preference_id": rule["id"]},
                )
                if payload.preference_targets.get(UUID(rule["id"])) == []:
                    preference_review.append(
                        RolloverPreferenceReview.model_validate(rule | {"warnings": []})
                    )
                    continue
                if (
                    parameters.get("group_id")
                    and str(parameters["group_id"]) not in group_ids
                ) or (
                    parameters.get("teaching_assignment_id")
                    and str(parameters["teaching_assignment_id"]) not in copied
                ):
                    reject(
                        "rollover_preference_scope_missing",
                        "Pravidlo odkazuje na nepřenesený záznam.",
                        preference_id=rule["id"],
                    )
                warnings = []
                if parameters.get("teacher_id"):
                    try:
                        preference_teacher_id = UUID(str(parameters["teacher_id"]))
                    except (TypeError, ValueError):
                        reject(
                            "rollover_preference_parameters_invalid",
                            "Pravidlo má neplatného učitele.",
                            preference_id=rule["id"],
                        )
                    if preference_teacher_id not in teacher_eligibility:
                        try:
                            current.user_role(preference_teacher_id, "teacher")
                        except AccessError:
                            teacher_eligibility[preference_teacher_id] = False
                        else:
                            teacher_eligibility[preference_teacher_id] = True
                    if not teacher_eligibility[preference_teacher_id]:
                        warnings.append("teacher_ineligible")
                for key in ("room_id", "office_room_id"):
                    if not parameters.get(key):
                        continue
                    try:
                        room_id = UUID(str(parameters[key]))
                    except (TypeError, ValueError):
                        reject(
                            "rollover_preference_parameters_invalid",
                            "Pravidlo má neplatnou učebnu.",
                            preference_id=rule["id"],
                        )
                    if room_id not in room_availability:
                        rooms = current.repo.rows("rooms", id=room_id)
                        room_availability[room_id] = bool(
                            rooms and rooms[0]["is_active"]
                        )
                    if (
                        not room_availability[room_id]
                        and "room_unavailable" not in warnings
                    ):
                        warnings.append("room_unavailable")
                preference_review.append(
                    RolloverPreferenceReview.model_validate(
                        rule | {"warnings": warnings}
                    )
                )
        preference_review.sort(
            key=lambda rule: (str(rule.timetable_version_id), rule.code, str(rule.id))
        )
        require(
            set(payload.block_actions)
            <= {UUID(b["block_id"]) for item in dependent for b in item["blocks"]}
            and set(payload.preference_targets) <= {r.id for r in preference_review},
            "Výběr odkazuje na nedostupný blok nebo pravidlo.",
            reason="rollover_selection_invalid",
        )
        for item in dependent:
            for block in item["blocks"]:
                if payload.block_actions.get(UUID(block["block_id"])) == "skip":
                    continue
                members = set(block["assignment_ids"])
                if members & copied and not members <= copied:
                    reject(
                        "rollover_block_incomplete",
                        "Nelze přenést neúplný souběžný blok.",
                        block_id=block["block_id"],
                        assignment_ids=sorted(members),
                    )
        plan_id = uuid4()
        if not blocking_issues:
            findings = preview_validation(
                current.repo,
                lambda: apply_rollover(
                    current,
                    fresh,
                    payload,
                    plan_id,
                    {"copied_assignment_ids": sorted(copied)},
                ),
            )
            if findings is not None:
                blocking_issues.append(
                    RolloverBlockingIssue(
                        code=findings.reason or findings.code,
                        context=findings.context or {},
                    )
                )
        plan = OperationPlan(
            id=plan_id,
            kind="school.year_rollover",
            created_by=fresh.user.id,
            revision=revision(current, payload.teaching_team_ids),
            data={
                "request": payload.model_dump(mode="json"),
                "students": [s.model_dump(mode="json") for s in students],
                "group_count": len(
                    {(row["target_class_name"], row["name"]) for row in group_rows}
                ),
                "group_targets": [
                    {
                        "source_group_id": str(row["source_group_id"]),
                        "target_group_id": str(
                            uuid5(
                                plan_id,
                                "group:" + str((row["target_class_name"], row["name"])),
                            )
                        ),
                        "target_class_name": row["target_class_name"],
                        "target_group_name": row["name"],
                        "name_source": row["name_source"],
                    }
                    for row in group_rows
                ],
                "teaching_plan_count": sum(s["teaching_plan_count"] for s in dependent),
                "copied_assignment_ids": sorted(copied),
                "blocking_issues": [
                    issue.model_dump(mode="json") for issue in blocking_issues
                ],
                "preference_review": [
                    rule.model_dump(mode="json") for rule in preference_review
                ],
            },
            expires_at=utcnow() + timedelta(hours=1),
        )
        current.repo.add(plan)
        current.repo.flush()
        return RolloverPreview(
            id=plan.id,
            revision=plan.revision,
            expires_at=plan.expires_at,
            classes=payload.classes,
            students=students[offset : offset + limit],
            total_students=len(students),
            offset=offset,
            limit=limit,
            group_targets=plan.data["group_targets"],
            group_count=len(
                {(row["target_class_name"], row["name"]) for row in group_rows}
            ),
            teaching_plan_count=sum(s["teaching_plan_count"] for s in dependent),
            copied_assignment_ids=sorted(copied),
            skipped_assignment_ids=sorted(available - copied),
            workload_review=[
                RolloverWorkloadReview.model_validate(
                    a | {"comparison": comparisons.get(a["id"])}
                )
                for a in assignments
                if a["id"] in copied
            ],
            skipped_workload_review=[
                RolloverSkippedWorkload.model_validate(
                    a
                    | {
                        "skip_reasons": [
                            reason
                            for reason, condition in (
                                ("not_selected", a["id"] not in requested),
                                ("group_not_copied", a["group_id"] not in group_ids),
                            )
                            if condition
                        ]
                    }
                )
                for a in assignments
                if a["id"] not in copied
            ],
            can_confirm=not blocking_issues,
            blocking_issues=blocking_issues,
            preference_review=preference_review,
            warnings=["division_memberships_require_review"]
            if payload.student_destinations
            else [],
        )

    return current.transaction(actor, "school.manage", action)


@router.post("/{plan_id}/confirm", response_model=RolloverResult)
def confirm(
    plan_id: UUID,
    payload: RevisionCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            plan = current.repo.entity(OperationPlan, {"id": plan_id})
            authorize(
                plan.kind == "school.year_rollover"
                and plan.created_by == fresh.user.id,
                "Přechod patří jinému uživateli.",
            )
            require(plan.status == "preview", "Přechod byl již potvrzen.")
            actual = revision(
                current,
                RolloverRequest.model_validate(plan.data["request"]).teaching_team_ids,
            )
            if (
                actual != plan.revision
                or actual != payload.expected_revision
                or instant(plan.expires_at) <= utcnow()
            ):
                reject(
                    "stale_rollover_preview",
                    "Podklady přechodu se změnily nebo náhled vypršel.",
                    current_revision=actual,
                )
            request = RolloverRequest.model_validate(plan.data["request"])
            if request.copy_teaching_assignments and plan.data["teaching_plan_count"]:
                current.access.require(fresh, "timetable.edit")
            if plan.data.get("blocking_issues"):
                reject(
                    "rollover_blocking_issues",
                    "Před potvrzením je nutné vyřešit blokující nálezy přechodu.",
                    issues=plan.data["blocking_issues"],
                )
            applied = apply_rollover(current, fresh, request, plan_id, plan.data)
            source = current.repo.one("school_years", id=request.source_school_year_id)
            target = current.repo.one("school_years", id=request.target_school_year_id)
            moving, projected = applied["moving"], applied["projected"]
            plan.status = "completed"
            plan.completed_at = utcnow()
            current.repo.add(plan)
            current.access.repo.audit(
                fresh,
                "school.year_rollover_completed",
                "core_operation_plans",
                str(plan_id),
                after={
                    "source_school_year_id": str(source["id"]),
                    "target_school_year_id": str(target["id"]),
                    "student_count": len(moving),
                },
                operation="updated",
            )
            response = RolloverResult(
                plan_id=plan_id,
                class_ids=applied["class_ids"],
                student_count=len(moving),
                graduated_student_ids=sorted(
                    {p.student_id for p in projected if p.graduated} - moving
                ),
                group_ids=applied["group_ids"],
                team_ids=applied["team_ids"],
            ).model_dump(mode="json")
            plan.data = plan.data | {"result": response}
            current.repo.add(plan)
            current.repo.flush()
            return response

        return execute(
            current.repo, fresh, payload, "school.year_rollover", plan_id, apply
        )

    return current.transaction(actor, "school.manage", action)


@router.get("/{plan_id}", response_model=RolloverState)
def state(
    plan_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def read(fresh: AccessContext) -> dict[str, Any]:
        plan = current.repo.one("core_operation_plans", id=plan_id)
        authorize(
            plan["kind"] == "school.year_rollover"
            and plan["created_by"] == fresh.user.id,
            "Přechod není dostupný.",
        )
        students = plan["data"]["students"]
        request = RolloverRequest.model_validate(plan["data"]["request"])
        requires_timetable = request.copy_teaching_assignments and bool(
            plan["data"].get("teaching_plan_count", 0)
        )
        if requires_timetable:
            current.access.require(fresh, "timetable.edit")
        stale = plan["revision"] != revision(
            current,
            RolloverRequest.model_validate(plan["data"]["request"]).teaching_team_ids,
        )
        blocking_issues = plan["data"].get("blocking_issues", [])
        return {
            "id": plan_id,
            "revision": plan["revision"],
            "status": plan["status"],
            "expires_at": plan["expires_at"],
            "completed_at": plan["completed_at"],
            "request": request,
            "stale": stale,
            "can_confirm": (
                plan["status"] == "preview"
                and instant(plan["expires_at"]) > utcnow()
                and not stale
                and not blocking_issues
                and (not requires_timetable or "timetable.edit" in fresh.permissions)
            ),
            "blocking_issues": blocking_issues,
            "preference_review": plan["data"].get("preference_review", []),
            "group_targets": plan["data"].get("group_targets", []),
            "students": students[offset : offset + limit],
            "total_students": len(students),
            "offset": offset,
            "limit": limit,
            "result": plan["data"].get("result"),
        }

    return current.transaction(actor, "school.manage", read)
