from datetime import date, datetime
from typing import Any, ClassVar, Literal
from uuid import UUID

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.services import require
from bod_core.operations.service import RevisionCommand, digest, execute, reject
from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import select

from .domain_service import SchoolDomainService
from .models import (
    ClassEnrollments,
    RetiredClassEnrollment,
    RetiredGroupMembership,
    TeachingGroupMemberships,
)
from .repository import active_on
from .resources import RESOURCES

router = APIRouter(
    prefix="/school",
    tags=["school enrollment previews"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class EnrollmentTransfer(DomainInput):
    student_id: UUID
    target_class_id: UUID


class EnrollmentTransferPreviewRequest(DomainInput):
    school_year_id: UUID
    effective_on: date
    transfers: list[EnrollmentTransfer] = Field(min_length=1, max_length=500)
    close_membership_ids: list[UUID] = Field(
        default_factory=list,
        max_length=5000,
        description="Výslovně vybraná členství k ukončení nebo zaznamenanému odebrání.",
    )
    retire_enrollment_ids: list[UUID] = Field(
        default_factory=list,
        max_length=500,
        description="Výslovně vybraná původní zařazení začínající v den přesunu.",
    )


class AffectedMembership(DomainRead):
    membership_id: UUID
    group_id: UUID
    group_name: str
    source_class_id: UUID
    valid_from: date
    valid_to: date | None
    can_close: bool
    can_retire: bool
    selected_for_closure: bool
    planned_action: Literal["close", "retire"] = Field(
        description=(
            "Starší členství se ukončí; členství začínající v den přesunu "
            "nebo později se po výběru uloží do historie a odebere."
        )
    )


class EnrollmentGroupImpact(DomainRead):
    group_id: UUID
    group_name: str
    membership_type: Literal["class_enrollment", "division_membership"]
    valid_from: date
    valid_to: date


class EnrollmentTransferPreviewRow(DomainRead):
    student_id: UUID
    student_name: str | None
    target_class_id: UUID
    target_class_name: str | None
    current_enrollment_id: UUID | None
    current_class_id: UUID | None
    current_class_name: str | None
    current_enrollment_action: Literal["none", "close", "retire"]
    selected_for_retirement: bool
    conflicts: list[
        Literal[
            "duplicate_student",
            "student_missing_or_inactive",
            "student_role_missing",
            "target_class_invalid",
            "already_in_target_class",
            "multiple_current_enrollments",
            "current_enrollment_starts_on_date",
            "future_enrollment_overlap",
            "membership_requires_resolution",
            "membership_cannot_close",
            "study_field_inactive",
            "specialization_inactive",
        ]
    ]
    affected_memberships: list[AffectedMembership]
    leaving_groups: list[EnrollmentGroupImpact]
    joining_groups: list[EnrollmentGroupImpact]


class EnrollmentTransferPreview(DomainRead):
    school_year_id: UUID
    effective_on: date
    planned_until: date
    preview_revision: str
    rows: list[EnrollmentTransferPreviewRow]
    conflict_count: int = Field(description="Počet řádků s alespoň jedním konfliktem.")
    published_audiences_change_automatically: Literal[False] = Field(
        default=False,
        description=(
            "Uložené seznamy příjemců již zveřejněných úkolů, formulářů "
            "a událostí se tímto příkazem automaticky nemění."
        ),
    )
    confirmation_available: bool = Field(
        description=(
            "Náhled neobsahuje zjištěný konflikt; při potvrzení se znovu "
            "ověřují i pravidla školy a návazné agendy."
        )
    )


def calculate_preview(
    current: SchoolDomainService, payload: EnrollmentTransferPreviewRequest
) -> EnrollmentTransferPreview:
    repo = current.repo
    year = repo.one("school_years", id=payload.school_year_id)
    require(
        year["starts_on"] <= payload.effective_on < year["ends_on"],
        "Datum musí patřit do zvoleného školního roku.",
        reason="school_bulk_enrollment_date_invalid",
    )
    selected_memberships = set(payload.close_membership_ids)
    require(
        len(selected_memberships) == len(payload.close_membership_ids),
        "Členství je uvedeno vícekrát.",
        reason="school_bulk_membership_duplicate",
    )
    selected_enrollments = set(payload.retire_enrollment_ids)
    require(
        len(selected_enrollments) == len(payload.retire_enrollment_ids),
        "Zařazení je uvedeno vícekrát.",
        reason="school_bulk_enrollment_duplicate",
    )
    student_ids = {item.student_id for item in payload.transfers}
    users_table = repo.table("users")
    students = {
        row["id"]: dict(row)
        for row in repo.db.execute(
            select(
                users_table.c.id,
                users_table.c.is_active,
                users_table.c.first_name,
                users_table.c.last_name,
                users_table.c.display_name,
                users_table.c.username,
            ).where(users_table.c.id.in_(student_ids))
        ).mappings()
    }
    role_scopes = {
        row["role_code"]: row["school_role_code"]
        for row in repo.rows("role_school_scopes")
    }
    roles_table = repo.table("user_roles")
    roles = [
        dict(row)
        for row in repo.db.execute(
            select(roles_table).where(roles_table.c.user_id.in_(student_ids))
        ).mappings()
    ]
    student_role_ids = {
        row["user_id"]
        for row in roles
        if row["role_code"] == "student"
        or role_scopes.get(row["role_code"]) == "student"
    }
    classes = {row["id"]: row for row in repo.rows("classes")}
    enrollments_table = repo.table("class_enrollments")
    enrollments = [
        dict(row)
        for row in repo.db.execute(
            select(enrollments_table).where(
                enrollments_table.c.student_id.in_(student_ids)
            )
        ).mappings()
    ]
    memberships_table = repo.table("teaching_group_memberships")
    memberships = [
        dict(row)
        for row in repo.db.execute(
            select(memberships_table).where(
                memberships_table.c.student_id.in_(student_ids)
            )
        ).mappings()
    ]
    groups = {row["id"]: row for row in repo.rows("teaching_groups")}
    divisions = {row["id"]: row for row in repo.rows("group_divisions")}
    study_fields = {row["id"]: row for row in repo.rows("study_fields")}
    specializations = {row["id"]: row for row in repo.rows("specializations")}
    counts: dict[UUID, int] = {}
    for item in payload.transfers:
        counts[item.student_id] = counts.get(item.student_id, 0) + 1
    results: list[EnrollmentTransferPreviewRow] = []
    for item in payload.transfers:
        student = students.get(item.student_id)
        target = classes.get(item.target_class_id)
        own = [row for row in enrollments if row["student_id"] == item.student_id]
        active = [row for row in own if active_on(row, payload.effective_on)]
        source = active[0] if len(active) == 1 else None
        conflicts: list[Any] = []
        if counts[item.student_id] > 1:
            conflicts.append("duplicate_student")
        if student is None or not student["is_active"]:
            conflicts.append("student_missing_or_inactive")
        elif item.student_id not in student_role_ids:
            conflicts.append("student_role_missing")
        if target is None or target["school_year_id"] != payload.school_year_id:
            conflicts.append("target_class_invalid")
        if len(active) > 1:
            conflicts.append("multiple_current_enrollments")
        if source and source["class_id"] == item.target_class_id:
            conflicts.append("already_in_target_class")
        if (
            source
            and source["valid_from"] == payload.effective_on
            and source["id"] not in selected_enrollments
        ):
            conflicts.append("current_enrollment_starts_on_date")
        if source and source["study_field_id"] is not None:
            study_field = study_fields.get(source["study_field_id"])
            if study_field is None or not study_field["is_active"]:
                conflicts.append("study_field_inactive")
        if source and source["specialization_id"] is not None:
            specialization = specializations.get(source["specialization_id"])
            if specialization is None or not specialization["is_active"]:
                conflicts.append("specialization_inactive")
        if any(
            row["valid_from"] > payload.effective_on
            and row["valid_from"] < year["ends_on"]
            for row in own
        ):
            conflicts.append("future_enrollment_overlap")
        affected = []
        if source:
            for membership in memberships:
                group = groups[membership["group_id"]]
                division = divisions.get(group["division_id"])
                if (
                    membership["student_id"] == item.student_id
                    and division is not None
                    and division["class_id"] == source["class_id"]
                    and membership["valid_from"] < year["ends_on"]
                    and (
                        membership["valid_to"] is None
                        or membership["valid_to"] > payload.effective_on
                    )
                ):
                    affected.append(
                        AffectedMembership(
                            membership_id=membership["id"],
                            group_id=group["id"],
                            group_name=group["name"],
                            source_class_id=source["class_id"],
                            valid_from=membership["valid_from"],
                            valid_to=membership["valid_to"],
                            can_close=membership["valid_from"] < payload.effective_on,
                            can_retire=membership["valid_from"] >= payload.effective_on,
                            selected_for_closure=membership["id"]
                            in selected_memberships,
                            planned_action="close"
                            if membership["valid_from"] < payload.effective_on
                            else "retire",
                        )
                    )
        if any(not membership.selected_for_closure for membership in affected):
            conflicts.append("membership_requires_resolution")
        name = None
        if student:
            name = (
                student["display_name"]
                or " ".join(
                    part
                    for part in (student["first_name"], student["last_name"])
                    if part
                )
                or student["username"]
            )
        source_class = classes.get(source["class_id"]) if source else None
        leaving_groups: list[EnrollmentGroupImpact] = []
        joining_groups: list[EnrollmentGroupImpact] = []
        if source is None or source["class_id"] != item.target_class_id:
            for group in groups.values():
                if group["membership_mode"] != "class_enrollment":
                    continue
                if source and group["source_class_id"] == source["class_id"]:
                    leaving_groups.append(
                        EnrollmentGroupImpact(
                            group_id=group["id"],
                            group_name=group["name"],
                            membership_type="class_enrollment",
                            valid_from=payload.effective_on,
                            valid_to=source["valid_to"] or year["ends_on"],
                        )
                    )
                if (
                    target
                    and target["school_year_id"] == payload.school_year_id
                    and group["source_class_id"] == target["id"]
                ):
                    joining_groups.append(
                        EnrollmentGroupImpact(
                            group_id=group["id"],
                            group_name=group["name"],
                            membership_type="class_enrollment",
                            valid_from=payload.effective_on,
                            valid_to=year["ends_on"],
                        )
                    )
            for affected_membership in affected:
                leaving_groups.append(
                    EnrollmentGroupImpact(
                        group_id=affected_membership.group_id,
                        group_name=affected_membership.group_name,
                        membership_type="division_membership",
                        valid_from=max(
                            affected_membership.valid_from, payload.effective_on
                        ),
                        valid_to=affected_membership.valid_to or year["ends_on"],
                    )
                )
        results.append(
            EnrollmentTransferPreviewRow(
                student_id=item.student_id,
                student_name=name,
                target_class_id=item.target_class_id,
                target_class_name=target["name"] if target else None,
                current_enrollment_id=source["id"] if source else None,
                current_class_id=source["class_id"] if source else None,
                current_class_name=source_class["name"] if source_class else None,
                current_enrollment_action=(
                    "none"
                    if source is None
                    else "retire"
                    if source["valid_from"] == payload.effective_on
                    else "close"
                ),
                selected_for_retirement=bool(
                    source and source["id"] in selected_enrollments
                ),
                conflicts=conflicts,
                affected_memberships=sorted(
                    affected, key=lambda row: str(row.membership_id)
                ),
                leaving_groups=sorted(
                    leaving_groups,
                    key=lambda row: (row.group_name, str(row.group_id), row.valid_from),
                ),
                joining_groups=sorted(
                    joining_groups,
                    key=lambda row: (row.group_name, str(row.group_id), row.valid_from),
                ),
            )
        )
    affected_ids = {
        membership.membership_id
        for result in results
        for membership in result.affected_memberships
    }
    require(
        selected_memberships <= affected_ids,
        "Výběr obsahuje členství mimo navržené přesuny.",
        reason="school_bulk_membership_not_affected",
    )
    retireable_ids = {
        row.current_enrollment_id
        for row in results
        if row.current_enrollment_action == "retire"
        and row.current_enrollment_id is not None
    }
    require(
        selected_enrollments <= retireable_ids,
        "Výběr obsahuje zařazení, které nezačíná v den přesunu.",
        reason="school_bulk_enrollment_not_retireable",
    )
    revision = digest(
        {
            "algorithm_version": "bulk_enrollment_4",
            "request": payload.model_dump(mode="json"),
            "year": year,
            "students": [
                {
                    key: value
                    for key, value in row.items()
                    if key
                    in {
                        "id",
                        "is_active",
                        "first_name",
                        "last_name",
                        "display_name",
                        "username",
                    }
                }
                for row in sorted(students.values(), key=lambda row: str(row["id"]))
            ],
            "roles": sorted(roles, key=digest),
            "role_scopes": role_scopes,
            "classes": sorted(classes.values(), key=digest),
            "enrollments": sorted(enrollments, key=digest),
            "memberships": sorted(memberships, key=digest),
            "groups": sorted(groups.values(), key=digest),
            "divisions": sorted(divisions.values(), key=digest),
            "study_fields": sorted(study_fields.values(), key=digest),
            "specializations": sorted(specializations.values(), key=digest),
        }
    )
    return EnrollmentTransferPreview(
        school_year_id=payload.school_year_id,
        effective_on=payload.effective_on,
        planned_until=year["ends_on"],
        preview_revision=revision,
        rows=results,
        conflict_count=sum(bool(row.conflicts) for row in results),
        confirmation_available=all(not row.conflicts for row in results),
    )


@router.post(
    "/class-enrollments/bulk-preview", response_model=EnrollmentTransferPreview
)
def preview_enrollment_transfers(
    payload: EnrollmentTransferPreviewRequest,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])
    return current.transaction(
        actor, "school.manage", lambda _fresh: calculate_preview(current, payload)
    )


class EnrollmentTransferConfirm(EnrollmentTransferPreviewRequest, RevisionCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset(
        {"retire_enrollment_ids"}
    )
    legacy_default_field_sets: ClassVar[tuple[frozenset[str], ...]] = (
        frozenset({"close_membership_ids", "retire_enrollment_ids"}),
    )


class EnrollmentTransferResultRow(DomainRead):
    student_id: UUID
    previous_enrollment_id: UUID | None
    new_enrollment_id: UUID
    target_class_id: UUID
    previous_enrollment_retired: bool = False
    closed_membership_ids: list[UUID] = Field(default_factory=list)
    retired_membership_ids: list[UUID] = Field(default_factory=list)


class EnrollmentTransferResult(DomainRead):
    school_year_id: UUID
    effective_on: date
    rows: list[EnrollmentTransferResultRow]


class RetiredMembershipRead(DomainRead):
    id: UUID
    membership_id: UUID
    student_id: UUID
    group_id: UUID
    effective_on: date
    command_id: UUID
    retired_by: UUID
    original_data: dict[str, Any]
    retired_at: datetime


class RetiredEnrollmentRead(DomainRead):
    id: UUID
    enrollment_id: UUID
    student_id: UUID
    class_id: UUID
    effective_on: date
    command_id: UUID
    retired_by: UUID
    original_data: dict[str, Any]
    retired_at: datetime


@router.get(
    "/students/{student_id}/retired-class-enrollments",
    response_model=list[RetiredEnrollmentRead],
)
def retired_enrollment_history(
    student_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def read(_fresh: AccessContext) -> list[RetiredEnrollmentRead]:
        current.repo.one("users", id=student_id)
        table = current.repo.table("retired_class_enrollments")
        rows = current.repo.db.execute(
            select(table)
            .where(table.c.student_id == student_id)
            .order_by(table.c.retired_at.desc(), table.c.id.desc())
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [RetiredEnrollmentRead.model_validate(row) for row in rows]

    return current.transaction(actor, "school.manage", read)


@router.get(
    "/students/{student_id}/retired-group-memberships",
    response_model=list[RetiredMembershipRead],
)
def retired_membership_history(
    student_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = SchoolDomainService(session, RESOURCES[0])

    def read(_fresh: AccessContext) -> list[RetiredMembershipRead]:
        current.repo.one("users", id=student_id)
        table = current.repo.table("retired_group_memberships")
        rows = current.repo.db.execute(
            select(table)
            .where(table.c.student_id == student_id)
            .order_by(table.c.retired_at.desc(), table.c.id.desc())
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [RetiredMembershipRead.model_validate(row) for row in rows]

    return current.transaction(actor, "school.manage", read)


@router.post("/class-enrollments/bulk-confirm", response_model=EnrollmentTransferResult)
def confirm_enrollment_transfers(
    payload: EnrollmentTransferConfirm,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = SchoolDomainService(
        session, next(item for item in RESOURCES if item.name == "class_enrollments")
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            request = EnrollmentTransferPreviewRequest.model_validate(
                payload.model_dump(exclude={"command_id", "expected_revision"})
            )
            preview = calculate_preview(current, request)
            if payload.expected_revision != preview.preview_revision:
                reject(
                    "stale_preview",
                    "Podklady se změnily; zkontroluj nový náhled.",
                    expected_revision=payload.expected_revision,
                    current_revision=preview.preview_revision,
                )
            if not preview.confirmation_available:
                reject(
                    "school_bulk_enrollment_conflict",
                    "Před potvrzením vyřeš konflikty v náhledu.",
                    conflicts=[
                        {"student_id": str(row.student_id), "reasons": row.conflicts}
                        for row in preview.rows
                        if row.conflicts
                    ],
                )
            changed_rows: list[dict[str, Any]] = []
            result = []
            memberships = SchoolDomainService(
                session,
                next(
                    item
                    for item in RESOURCES
                    if item.name == "teaching_group_memberships"
                ),
            )
            for item in preview.rows:
                closed_membership_ids = []
                retired_membership_ids = []
                for affected in item.affected_memberships:
                    membership = current.repo.entity(
                        TeachingGroupMemberships, {"id": affected.membership_id}
                    )
                    old_membership = membership.model_dump()
                    if affected.planned_action == "close":
                        updated_membership = old_membership | {
                            "valid_to": request.effective_on
                        }
                        memberships.validate(updated_membership, old_membership, fresh)
                        membership.valid_to = request.effective_on
                        current.repo.add(membership)
                        current.repo.flush()
                        memberships.audit(fresh, membership, "updated", old_membership)
                        changed_rows.extend([old_membership, membership.model_dump()])
                        closed_membership_ids.append(membership.id)
                    elif affected.planned_action == "retire":
                        memberships.validate_delete(old_membership, fresh)
                        retired = RetiredGroupMembership(
                            membership_id=membership.id,
                            student_id=membership.student_id,
                            group_id=membership.group_id,
                            effective_on=request.effective_on,
                            command_id=payload.command_id,
                            retired_by=fresh.user.id,
                            original_data=membership.model_dump(mode="json"),
                        )
                        current.repo.add(retired)
                        current.repo.flush()
                        memberships.audit(fresh, membership, "deleted", old_membership)
                        current.repo.remove(membership)
                        current.repo.flush()
                        changed_rows.append(old_membership)
                        retired_membership_ids.append(retired.membership_id)
                    else:
                        reject(
                            "school_bulk_membership_unresolved",
                            "Členství vyžaduje samostatné vyřešení.",
                            membership_id=str(affected.membership_id),
                        )
                source: dict[str, Any] | None = None
                if item.current_enrollment_id is not None:
                    previous = current.repo.entity(
                        ClassEnrollments, {"id": item.current_enrollment_id}
                    )
                    source = previous.model_dump()
                    if item.current_enrollment_action == "retire":
                        current.validate_delete(source, fresh)
                        retired_enrollment = RetiredClassEnrollment(
                            enrollment_id=previous.id,
                            student_id=previous.student_id,
                            class_id=previous.class_id,
                            effective_on=request.effective_on,
                            command_id=payload.command_id,
                            retired_by=fresh.user.id,
                            original_data=previous.model_dump(mode="json"),
                        )
                        current.repo.add(retired_enrollment)
                        current.repo.flush()
                        current.audit(fresh, previous, "deleted", source)
                        current.repo.remove(previous)
                        current.repo.flush()
                        changed_rows.append(source)
                    else:
                        updated = source | {"valid_to": request.effective_on}
                        current.validate(updated, source, fresh)
                        previous.valid_to = request.effective_on
                        current.repo.add(previous)
                        current.repo.flush()
                        current.audit(fresh, previous, "updated", source)
                        changed_rows.extend([source, previous.model_dump()])
                data = {
                    "student_id": item.student_id,
                    "class_id": item.target_class_id,
                    "study_field_id": source["study_field_id"] if source else None,
                    "specialization_id": source["specialization_id"]
                    if source
                    else None,
                    "valid_from": request.effective_on,
                    "valid_to": preview.planned_until,
                }
                current.validate(data, None, fresh)
                entity = ClassEnrollments.model_validate(data)
                current.repo.add(entity)
                current.repo.flush()
                current.audit(fresh, entity, "created", None)
                changed_rows.append(entity.model_dump())
                result.append(
                    EnrollmentTransferResultRow(
                        student_id=item.student_id,
                        previous_enrollment_id=item.current_enrollment_id,
                        previous_enrollment_retired=item.current_enrollment_action
                        == "retire",
                        new_enrollment_id=entity.id,
                        target_class_id=item.target_class_id,
                        closed_membership_ids=closed_membership_ids,
                        retired_membership_ids=retired_membership_ids,
                    )
                )
            current.validate_school()
            current.validate_roster_changes(changed_rows)
            return EnrollmentTransferResult(
                school_year_id=request.school_year_id,
                effective_on=request.effective_on,
                rows=result,
            ).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "school.bulk_enrollment",
            payload.school_year_id,
            apply,
        )

    return current.transaction(actor, "school.manage", action)
