from datetime import datetime, timedelta
from typing import Any, Literal
from uuid import UUID, uuid5

from bod_core.access.repository import AccessError
from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.services import authorize, instant, require
from bod_core.modules import hook_results, run_hooks
from bod_core.operations.models import OperationPlan
from bod_core.operations.service import RevisionCommand, digest, execute, reject
from bod_core.users.models import utcnow
from fastapi import APIRouter, Depends, Query
from pydantic import Field

from .domain_service import SchoolDomainService
from .group_preview import selection_revision
from .models import (
    ClassEnrollments,
    Classes,
    GroupDivisions,
    GroupSpecializationRules,
    GroupStudyFieldRules,
    TeachingGroupMemberships,
    TeachingGroups,
)
from .repository import active_on, group_students
from .resources import RESOURCES

router = APIRouter(
    prefix="/school/year-rollovers",
    tags=["school year rollover"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class ClassTransition(DomainInput):
    source_class_id: UUID
    target_name: str = Field(min_length=1, max_length=100)
    target_grade_level: int | None = Field(default=None, ge=1, le=13)
    class_teacher_id: UUID | None = None
    default_for_source: bool = True


class StudentDestination(DomainInput):
    student_id: UUID
    target_class_name: str | None = Field(
        default=None,
        max_length=100,
        description="null označuje absolventa bez zařazení do cílového roku.",
    )


class TargetWorkloadPeriod(DomainInput):
    cycle_week_id: UUID
    periods: int = Field(ge=0, le=100)


class TargetWorkload(DomainInput):
    assignment_id: UUID
    teacher_id: UUID
    periods: list[TargetWorkloadPeriod] = Field(max_length=100)


class RolloverRequest(DomainInput):
    source_school_year_id: UUID
    target_school_year_id: UUID
    classes: list[ClassTransition] = Field(default_factory=list, max_length=200)
    graduate_class_ids: list[UUID] = Field(default_factory=list, max_length=200)
    skip_class_ids: list[UUID] = Field(default_factory=list, max_length=200)
    student_destinations: list[StudentDestination] = Field(
        default_factory=list, max_length=10000
    )
    copy_groups: bool = True
    copy_teaching_assignments: bool = True
    teaching_assignment_ids: list[UUID] | None = Field(default=None, max_length=10000)
    source_timetable_version_ids: list[UUID] = Field(
        default_factory=list, max_length=200
    )
    target_workloads: list[TargetWorkload] = Field(
        default_factory=list, max_length=10000
    )


class RolloverStudent(DomainRead):
    student_id: UUID
    source_class_id: UUID
    target_class_name: str | None
    graduated: bool


class RolloverWorkloadPeriod(DomainRead):
    cycle_week_id: UUID
    cycle_week_name: str | None = None
    periods: int


class WorkloadPeriodChange(DomainRead):
    cycle_week_id: UUID
    current_periods: int
    target_periods: int


class WorkloadComparison(DomainRead):
    basis: Literal["user_supplied"] = "user_supplied"
    target_teacher_id: UUID
    teacher_changed: bool
    period_changes: list[WorkloadPeriodChange]
    automatically_applied: Literal[False] = False


class RolloverWorkloadReview(DomainRead):
    id: UUID
    group_id: UUID
    group_name: str | None = None
    teacher_id: UUID
    teacher_name: str | None = None
    subject_id: UUID
    subject_name: str | None = None
    periods: list[RolloverWorkloadPeriod]
    review_required: bool = True
    comparison: WorkloadComparison | None = None


class RolloverSkippedWorkload(RolloverWorkloadReview):
    skip_reasons: list[Literal["not_selected", "group_not_copied"]]


class RolloverBlockingIssue(DomainRead):
    code: Literal["teacher_ineligible"]
    teacher_id: UUID
    assignment_ids: list[UUID]


class RolloverPreferenceReview(DomainRead):
    id: UUID
    timetable_version_id: UUID
    code: str
    weight: int
    parameters: dict[str, Any]
    warnings: list[Literal["teacher_ineligible", "room_unavailable"]]


class RolloverPreview(DomainRead):
    status: str = "preview"
    total_students: int
    offset: int
    limit: int
    id: UUID
    revision: str
    expires_at: datetime
    classes: list[ClassTransition]
    students: list[RolloverStudent]
    group_count: int
    teaching_plan_count: int
    copied_assignment_ids: list[UUID] = Field(default_factory=list)
    skipped_assignment_ids: list[UUID] = Field(default_factory=list)
    workload_review: list[RolloverWorkloadReview] = Field(default_factory=list)
    skipped_workload_review: list[RolloverSkippedWorkload] = Field(default_factory=list)
    can_confirm: bool = True
    blocking_issues: list[RolloverBlockingIssue] = Field(default_factory=list)
    preference_review: list[RolloverPreferenceReview] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


def revision(current: SchoolDomainService) -> str:
    return digest(
        {
            "school": selection_revision(current),
            "group_rules": {
                name: sorted(current.repo.rows(name), key=digest)
                for name in ("group_specialization_rules", "group_study_field_rules")
            },
            "subjects": sorted(current.repo.rows("subjects"), key=digest),
            "dependent_inputs": hook_results("school.rollover_inputs", current.repo),
        }
    )


def projected_students(
    current: SchoolDomainService, payload: RolloverRequest
) -> list[RolloverStudent]:
    source = current.repo.one("school_years", id=payload.source_school_year_id)
    target = current.repo.one("school_years", id=payload.target_school_year_id)
    require(
        not payload.copy_teaching_assignments or payload.copy_groups,
        "Přenos úvazků vyžaduje přenos skupin.",
    )
    require(
        payload.copy_teaching_assignments
        or (
            payload.teaching_assignment_ids is None
            and not payload.source_timetable_version_ids
        ),
        "Výběr úvazků a variant vyžaduje přenos úvazků.",
    )
    if payload.teaching_assignment_ids is not None:
        require(
            len(set(payload.teaching_assignment_ids))
            == len(payload.teaching_assignment_ids),
            "Výběr obsahuje stejný úvazek vícekrát.",
        )
    require(
        source["ends_on"] <= target["starts_on"],
        "Cílový rok musí následovat po zdrojovém.",
    )
    require(
        len({c.target_name for c in payload.classes}) == len(payload.classes),
        "Cílové názvy tříd se opakují.",
    )
    defaults = {
        c.source_class_id: c.target_name
        for c in payload.classes
        if c.default_for_source
    }
    graduates = set(payload.graduate_class_ids)
    skipped = set(payload.skip_class_ids)
    require(
        len(graduates) == len(payload.graduate_class_ids)
        and len(skipped) == len(payload.skip_class_ids)
        and not (graduates & skipped)
        and not ({c.source_class_id for c in payload.classes} & (graduates | skipped)),
        "Zdrojová třída má více postupů.",
    )
    require(bool(payload.classes or graduates or skipped), "Vyber alespoň jednu třídu.")
    for class_id in graduates | skipped:
        cls = current.repo.one("classes", id=class_id)
        require(
            cls["school_year_id"] == source["id"], "Zdrojová třída je z jiného roku."
        )
    require(
        len(defaults) == sum(c.default_for_source for c in payload.classes),
        "Zdrojová třída má více výchozích cílů.",
    )
    require(
        {c.source_class_id for c in payload.classes} <= set(defaults),
        "Každá postupující třída musí mít výchozí cíl.",
    )
    for transition in payload.classes:
        cls = current.repo.one("classes", id=transition.source_class_id)
        require(
            cls["school_year_id"] == source["id"], "Zdrojová třída je z jiného roku."
        )
        if transition.class_teacher_id:
            current.user_role(transition.class_teacher_id, "teacher")
        require(
            not current.repo.rows(
                "classes", school_year_id=target["id"], name=transition.target_name
            ),
            "Cílová třída již existuje.",
        )
    require(
        len({s.student_id for s in payload.student_destinations})
        == len(payload.student_destinations),
        "Žák má více výjimek.",
    )
    overrides = {
        s.student_id: s.target_class_name for s in payload.student_destinations
    }
    rows = [
        e
        for e in current.repo.rows("class_enrollments")
        if e["class_id"] in (set(defaults) | graduates)
        and active_on(e, source["ends_on"] - timedelta(days=1))
    ]
    require(
        set(overrides) <= {r["student_id"] for r in rows},
        "Výjimka obsahuje žáka mimo přecházející třídy.",
    )
    targets = {c.target_name for c in payload.classes}
    result = []
    for row in rows:
        destination = overrides.get(row["student_id"], defaults.get(row["class_id"]))
        require(
            row["class_id"] not in graduates or destination is None,
            "Žák ukončované třídy nemůže mít cílovou třídu.",
        )
        require(
            destination is None or destination in targets,
            "Cíl žáka není mezi navrženými třídami.",
        )
        result.append(
            RolloverStudent(
                student_id=row["student_id"],
                source_class_id=row["class_id"],
                target_class_name=destination,
                graduated=destination is None,
            )
        )
    return result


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
        groups = (
            current.repo.rows(
                "teaching_groups", school_year_id=payload.source_school_year_id
            )
            if payload.copy_groups
            else []
        )
        defaults = {c.source_class_id for c in payload.classes if c.default_for_source}
        divisions = {d["id"]: d for d in current.repo.rows("group_divisions")}
        groups = [
            g
            for g in groups
            if (g["source_class_id"] is None or g["source_class_id"] in defaults)
            and (
                g["division_id"] is None
                or divisions[g["division_id"]]["class_id"] in defaults
            )
        ]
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
        blocking_issues = []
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
        for item in dependent:
            for block in item["blocks"]:
                members = set(block["assignment_ids"])
                if members & copied and not members <= copied:
                    reject(
                        "rollover_block_incomplete",
                        "Nelze přenést neúplný souběžný blok.",
                        block_id=block["block_id"],
                        assignment_ids=sorted(members),
                    )
        plan = OperationPlan(
            kind="school.year_rollover",
            created_by=fresh.user.id,
            revision=revision(current),
            data={
                "request": payload.model_dump(mode="json"),
                "students": [s.model_dump(mode="json") for s in students],
                "group_count": len(groups),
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
            group_count=len(groups),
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


class RolloverResult(DomainRead):
    plan_id: UUID
    status: str = "completed"
    class_ids: list[UUID]
    student_count: int
    graduated_student_ids: list[UUID]
    group_ids: list[UUID]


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
            actual = revision(current)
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
            projected = projected_students(current, request)
            source = current.repo.one("school_years", id=request.source_school_year_id)
            target = current.repo.one("school_years", id=request.target_school_year_id)
            class_map = {}
            group_map = {}
            class_ids = {}

            def create(name: str, model: Any, data: dict[str, Any]) -> Any:
                current_service = SchoolDomainService(
                    session, next(r for r in RESOURCES if r.name == name)
                )
                current_service.validate(data, None, fresh)
                entity = model.model_validate(data)
                current.repo.add(entity)
                current.repo.flush()
                current_service.after_write(entity.model_dump(), None, fresh)
                current_service.audit(fresh, entity, "created", None)
                return entity

            for transition in request.classes:
                entity = create(
                    "classes",
                    Classes,
                    {
                        "id": uuid5(plan_id, "class:" + transition.target_name),
                        "school_year_id": target["id"],
                        "name": transition.target_name,
                        "grade_level": transition.target_grade_level,
                        "class_teacher_id": transition.class_teacher_id,
                    },
                )
                class_ids[transition.target_name] = entity.id
                if transition.default_for_source:
                    class_map[transition.source_class_id] = entity.id
            enrollments = {
                r["student_id"]: r
                for r in current.repo.rows("class_enrollments")
                if r["class_id"] in class_map
                and active_on(r, source["ends_on"] - timedelta(days=1))
            }
            moving = {p.student_id for p in projected if not p.graduated}
            for student in projected:
                if student.graduated:
                    continue
                old = enrollments[student.student_id]
                if old["valid_to"] is None:
                    # starsi otevrene zarazeni uzavreme hranici jeho skolniho roku
                    enrollment_service = SchoolDomainService(
                        session,
                        next(r for r in RESOURCES if r.name == "class_enrollments"),
                    )
                    closed = old | {"valid_to": source["ends_on"]}
                    enrollment_service.validate(closed, old, fresh)
                    previous = current.repo.entity(ClassEnrollments, {"id": old["id"]})
                    previous.valid_to = source["ends_on"]
                    current.repo.add(previous)
                    current.repo.flush()
                    enrollment_service.after_write(closed, old, fresh)
                    enrollment_service.audit(fresh, previous, "updated", old)
                create(
                    "class_enrollments",
                    ClassEnrollments,
                    {
                        "id": uuid5(plan_id, "enrollment:" + str(student.student_id)),
                        "student_id": student.student_id,
                        "class_id": class_ids[str(student.target_class_name)],
                        "valid_from": target["starts_on"],
                        "valid_to": target["ends_on"],
                        "study_field_id": old["study_field_id"],
                        "specialization_id": old["specialization_id"],
                    },
                )
            if request.copy_groups:
                division_map = {}
                for division in current.repo.rows("group_divisions"):
                    if division["class_id"] not in class_map:
                        continue
                    new_division = create(
                        "group_divisions",
                        GroupDivisions,
                        {
                            "id": uuid5(plan_id, "division:" + str(division["id"])),
                            "class_id": class_map[division["class_id"]],
                            "name": division["name"],
                            "method": division["method"],
                            "effective_from": target["starts_on"],
                            "created_by": fresh.user.id,
                        },
                    )
                    division_map[division["id"]] = new_division.id
                target_by_student = {
                    p.student_id: class_ids[str(p.target_class_name)]
                    for p in projected
                    if not p.graduated
                }
                source_divisions = {
                    d["id"]: d for d in current.repo.rows("group_divisions")
                }
                for group in current.repo.rows(
                    "teaching_groups", school_year_id=source["id"]
                ):
                    if (
                        group["source_class_id"] is not None
                        and group["source_class_id"] not in class_map
                    ):
                        continue
                    if (
                        group["division_id"]
                        and group["division_id"] not in division_map
                    ):
                        continue
                    name = group["name"]
                    source_class_id = group["source_class_id"] or source_divisions.get(
                        group["division_id"], {}
                    ).get("class_id")
                    if source_class_id in class_map:
                        source_name = current.repo.one("classes", id=source_class_id)[
                            "name"
                        ]
                        target_name = current.repo.one(
                            "classes", id=class_map[source_class_id]
                        )["name"]
                        # odvozene nazvy sleduji tridu, vlastni nazvy skupin zachovame
                        if group["membership_mode"] == "class_enrollment":
                            name = target_name
                        elif name.startswith(source_name + " / "):
                            name = target_name + name[len(source_name) :]
                    new_group = create(
                        "teaching_groups",
                        TeachingGroups,
                        {
                            "id": uuid5(plan_id, "group:" + str(group["id"])),
                            "school_year_id": target["id"],
                            "name": name,
                            "membership_mode": group["membership_mode"],
                            "source_class_id": class_map.get(group["source_class_id"]),
                            "division_id": division_map.get(group["division_id"]),
                            "position": group["position"],
                            "description": group["description"],
                        },
                    )
                    group_map[group["id"]] = new_group.id
                    if group["membership_mode"] == "explicit":
                        for student_id in (
                            group_students(
                                current.repo,
                                group["id"],
                                source["ends_on"] - timedelta(days=1),
                            )
                            & moving
                        ):
                            if (
                                group["division_id"]
                                and target_by_student[student_id]
                                != class_map[
                                    source_divisions[group["division_id"]]["class_id"]
                                ]
                            ):
                                continue
                            create(
                                "teaching_group_memberships",
                                TeachingGroupMemberships,
                                {
                                    "id": uuid5(
                                        plan_id,
                                        "membership:"
                                        + str(group["id"])
                                        + ":"
                                        + str(student_id),
                                    ),
                                    "group_id": new_group.id,
                                    "student_id": student_id,
                                    "valid_from": target["starts_on"],
                                    "valid_to": target["ends_on"],
                                    "origin": "manual",
                                    "created_by": fresh.user.id,
                                },
                            )
                for rule_table, rule_model, field in (
                    (
                        "group_specialization_rules",
                        GroupSpecializationRules,
                        "specialization_id",
                    ),
                    ("group_study_field_rules", GroupStudyFieldRules, "study_field_id"),
                ):
                    for rule in current.repo.rows(rule_table):
                        if rule["group_id"] in group_map:
                            create(
                                rule_table,
                                rule_model,
                                {
                                    "group_id": group_map[rule["group_id"]],
                                    field: rule[field],
                                },
                            )
            if request.copy_teaching_assignments:
                require(request.copy_groups, "Přenos úvazků vyžaduje přenos skupin.")
                run_hooks(
                    "school.rollover_apply",
                    current.repo,
                    fresh,
                    source,
                    target,
                    group_map,
                    plan_id,
                    [UUID(identity) for identity in plan.data["copied_assignment_ids"]]
                    if "copied_assignment_ids" in plan.data
                    else request.teaching_assignment_ids,
                    request.source_timetable_version_ids,
                )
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
                class_ids=list(class_ids.values()),
                student_count=len(moving),
                graduated_student_ids=[p.student_id for p in projected if p.graduated],
                group_ids=list(group_map.values()),
            ).model_dump(mode="json")
            plan.data = plan.data | {"result": response}
            current.repo.add(plan)
            current.repo.flush()
            return response

        return execute(
            current.repo, fresh, payload, "school.year_rollover", plan_id, apply
        )

    return current.transaction(actor, "school.manage", action)


class RolloverState(DomainRead):
    id: UUID
    revision: str
    status: str
    expires_at: datetime
    completed_at: datetime | None
    request: RolloverRequest
    stale: bool
    can_confirm: bool
    blocking_issues: list[RolloverBlockingIssue] = Field(default_factory=list)
    preference_review: list[RolloverPreferenceReview] = Field(default_factory=list)
    students: list[RolloverStudent]
    total_students: int
    offset: int
    limit: int
    result: RolloverResult | None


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
        stale = plan["revision"] != revision(current)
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
            "students": students[offset : offset + limit],
            "total_students": len(students),
            "offset": offset,
            "limit": limit,
            "result": plan["data"].get("result"),
        }

    return current.transaction(actor, "school.manage", read)
