from datetime import datetime, timedelta
from typing import Any, Literal
from uuid import UUID, uuid5

from bod_core.access.service import AccessContext
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import require
from bod_core.modules import hook_results, run_hooks
from bod_core.operations.service import digest
from pydantic import Field

from .group_preview import selection_revision
from .models import ClassEnrollments, Classes
from .repository import active_on
from .resources import RESOURCES
from .service import SchoolDomainService


class ClassTransition(DomainInput):
    source_class_id: UUID
    target_class_id: UUID | None = None
    target_name: str = Field(min_length=1, max_length=30)
    target_grade_level: int | None = Field(default=None, ge=1, le=13)
    class_teacher_id: UUID | None = None
    default_for_source: bool = True


class StudentDestination(DomainInput):
    source_class_id: UUID | None = Field(
        default=None, description="Povinné u žáka s více převáděnými studii."
    )
    target_class_id: UUID | None = None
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


class GroupDestination(DomainInput):
    source_group_id: UUID
    target_class_name: str | None = Field(default=None, max_length=30)
    target_class_id: UUID | None = None
    target_group_name: str | None = Field(default=None, min_length=1, max_length=100)


class RolloverRequest(DomainInput):
    block_actions: dict[UUID, Literal["transfer", "split", "merge", "skip"]] = Field(
        default_factory=dict, max_length=1000
    )
    preference_targets: dict[UUID, list[int]] = Field(
        default_factory=dict, max_length=2000
    )
    teaching_team_ids: list[UUID] = Field(default_factory=list, max_length=100)

    source_school_year_id: UUID
    target_school_year_id: UUID
    classes: list[ClassTransition] = Field(default_factory=list, max_length=200)
    graduate_class_ids: list[UUID] = Field(default_factory=list, max_length=200)
    skip_class_ids: list[UUID] = Field(default_factory=list, max_length=200)
    student_destinations: list[StudentDestination] = Field(
        default_factory=list, max_length=10000
    )
    group_destinations: list[GroupDestination] = Field(
        default_factory=list, max_length=2000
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
    study_field_id: UUID | None = None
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
    code: str
    teacher_id: UUID | None = None
    assignment_ids: list[UUID] = Field(default_factory=list)
    context: dict[str, Any] = Field(default_factory=dict)


class RolloverPreferenceReview(DomainRead):
    id: UUID
    timetable_version_id: UUID
    code: str
    weight: int
    parameters: dict[str, Any]
    warnings: list[Literal["teacher_ineligible", "room_unavailable"]]


class RolloverGroupTarget(DomainRead):
    source_group_id: UUID
    target_group_id: UUID
    target_class_name: str | None
    target_group_name: str
    name_source: Literal["source_group", "target_class", "explicit"] | None = Field(
        default=None,
        description="Zdroj cílového názvu skupiny. U starších náhledů nemusí být znám.",
    )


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
    group_targets: list[RolloverGroupTarget] = Field(default_factory=list)
    teaching_plan_count: int
    copied_assignment_ids: list[UUID] = Field(default_factory=list)
    skipped_assignment_ids: list[UUID] = Field(default_factory=list)
    workload_review: list[RolloverWorkloadReview] = Field(default_factory=list)
    skipped_workload_review: list[RolloverSkippedWorkload] = Field(default_factory=list)
    can_confirm: bool = True
    blocking_issues: list[RolloverBlockingIssue] = Field(default_factory=list)
    preference_review: list[RolloverPreferenceReview] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


def revision(current: SchoolDomainService, teams: list[UUID] | None = None) -> str:
    return digest(
        {
            **(
                {
                    "teams": hook_results(
                        "school.rollover_team_inputs", current.repo, teams
                    )
                }
                if teams
                else {}
            ),
            "group_naming_revision": 2,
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
    target_specs: dict[str, ClassTransition] = {}
    target_ids: dict[UUID, str] = {}
    for transition in payload.classes:
        previous = target_specs.get(transition.target_name)
        require(
            previous is None
            or (
                previous.target_class_id == transition.target_class_id
                and previous.target_grade_level == transition.target_grade_level
                and previous.class_teacher_id == transition.class_teacher_id
            ),
            "Společný cíl má rozdílné údaje.",
            reason="rollover_target_conflict",
            context={"target_class_name": transition.target_name},
        )
        target_specs[transition.target_name] = transition
        if transition.target_class_id:
            require(
                transition.target_class_id not in target_ids
                or target_ids[transition.target_class_id] == transition.target_name,
                "Cíl má více názvů.",
                reason="rollover_target_conflict",
            )
            target_ids[transition.target_class_id] = transition.target_name
            require(
                not current.repo.rows("classes", id=transition.target_class_id),
                "Cílová identita již existuje.",
                reason="rollover_target_exists",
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
    included = set(defaults) | graduates
    rows = [
        e
        for e in current.repo.rows("class_enrollments")
        if e["class_id"] in included
        and active_on(e, source["ends_on"] - timedelta(days=1))
    ]
    sources: dict[UUID, set[UUID]] = {}
    for row in rows:
        sources.setdefault(row["student_id"], set()).add(row["class_id"])
    overrides: dict[tuple[UUID, UUID], str | None] = {}
    for student in payload.student_destinations:
        name = student.target_class_name
        if student.target_class_id:
            require(
                student.target_class_id in target_ids,
                "Cílová identita žáka není v plánu.",
                reason="rollover_student_target_unknown",
            )
            resolved = target_ids[student.target_class_id]
            require(
                name is None or name == resolved,
                "Cíl žáka si odporuje.",
                reason="rollover_student_target_conflict",
            )
            name = resolved
        choices = sources.get(student.student_id, set())
        require(
            student.source_class_id in choices
            if student.source_class_id
            else len(choices) == 1,
            "Výjimka musí určit právě jednu zdrojovou třídu žáka.",
            reason="rollover_student_source_invalid",
        )
        key = (student.student_id, student.source_class_id or next(iter(choices)))
        require(key not in overrides, "Žák má více výjimek pro stejné studium.")
        overrides[key] = name
    assigned: set[tuple[UUID, str]] = set()
    targets = {c.target_name for c in payload.classes}
    result = []
    for row in rows:
        destination = overrides.get(
            (row["student_id"], row["class_id"]), defaults.get(row["class_id"])
        )
        if destination is not None:
            require(
                (row["student_id"], destination) not in assigned,
                "Souběžná studia žáka nelze sloučit do jedné třídy.",
                reason="rollover_duplicate_student_target",
            )
            assigned.add((row["student_id"], destination))
        require(
            destination is None or destination in targets,
            "Cíl žáka není mezi navrženými třídami.",
        )
        result.append(
            RolloverStudent(
                student_id=row["student_id"],
                source_class_id=row["class_id"],
                study_field_id=row["study_field_id"],
                target_class_name=destination,
                graduated=destination is None,
            )
        )
    return result


class RolloverResult(DomainRead):
    plan_id: UUID
    status: str = "completed"
    class_ids: list[UUID]
    student_count: int
    graduated_student_ids: list[UUID]
    group_ids: list[UUID]
    team_ids: list[UUID] = Field(default_factory=list)


def apply_rollover(
    current: SchoolDomainService,
    fresh: AccessContext,
    request: RolloverRequest,
    plan_id: UUID,
    plan_data: dict[str, Any],
) -> dict[str, Any]:
    projected = projected_students(current, request)
    source = current.repo.one("school_years", id=request.source_school_year_id)
    target = current.repo.one("school_years", id=request.target_school_year_id)
    class_map: dict[UUID, UUID] = {}
    group_map: dict[UUID, list[UUID]] = {}
    class_ids: dict[str, UUID] = {}

    def create(name: str, model: Any, data: dict[str, Any]) -> Any:
        current_service = SchoolDomainService(
            current.repo.db, next(r for r in RESOURCES if r.name == name)
        )
        current_service.validate(data, None, fresh)
        entity = model.model_validate(data)
        current.repo.add(entity)
        current.repo.flush()
        current_service.after_write(entity.model_dump(), None, fresh)
        current_service.audit(fresh, entity, "created", None)
        return entity

    for transition in request.classes:
        if transition.target_name in class_ids:
            if transition.default_for_source:
                class_map[transition.source_class_id] = class_ids[
                    transition.target_name
                ]
            continue
        entity = create(
            "classes",
            Classes,
            {
                "id": transition.target_class_id
                or uuid5(plan_id, "class:" + transition.target_name),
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
        (r["student_id"], r["class_id"]): r
        for r in current.repo.rows("class_enrollments")
        if r["class_id"] in (set(class_map) | set(request.graduate_class_ids))
        and active_on(r, source["ends_on"] - timedelta(days=1))
    }
    moving = {p.student_id for p in projected if not p.graduated}
    for student in projected:
        old = enrollments[student.student_id, student.source_class_id]
        if old["valid_to"] is None:
            # starsi otevrene zarazeni uzavreme hranici jeho skolniho roku
            enrollment_service = SchoolDomainService(
                current.repo.db,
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
        if student.graduated:
            continue
        create(
            "class_enrollments",
            ClassEnrollments,
            {
                "id": uuid5(plan_id, "enrollment:" + str(old["id"])),
                "student_id": student.student_id,
                "class_id": class_ids[str(student.target_class_name)],
                "valid_from": target["starts_on"],
                "valid_to": target["ends_on"],
                "study_field_id": old["study_field_id"],
                "specialization_id": old["specialization_id"],
            },
        )
    if request.copy_groups:
        from .rollover_groups import copy_groups

        group_map = copy_groups(
            current, fresh, request, projected, plan_id, class_ids, create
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
            [UUID(identity) for identity in plan_data["copied_assignment_ids"]]
            if "copied_assignment_ids" in plan_data
            else request.teaching_assignment_ids,
            request.source_timetable_version_ids,
            request.block_actions,
            request.preference_targets,
        )
    teams: list[UUID] = []
    if request.teaching_team_ids:
        require(
            request.copy_teaching_assignments
            and len(request.teaching_team_ids) == len(set(request.teaching_team_ids)),
            "Vyberte navazující výuku.",
            reason="rollover_team_invalid",
        )
        copies = hook_results(
            "school.rollover_teams",
            current.repo,
            fresh,
            request.teaching_team_ids,
            source,
            target,
            group_map,
            plan_id,
        )
        require(
            len(copies) == 1,
            "Komunikace není dostupná.",
            reason="rollover_team_unavailable",
        )
        teams = copies[0]
    return {
        "team_ids": teams,
        "class_ids": list(class_ids.values()),
        "moving": moving,
        "projected": projected,
        "group_ids": sorted(
            {identity for values in group_map.values() for identity in values}, key=str
        ),
    }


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
    group_targets: list[RolloverGroupTarget] = Field(default_factory=list)
    students: list[RolloverStudent]
    total_students: int
    offset: int
    limit: int
    result: RolloverResult | None
