from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.service import authorize, require
from bod_core.domain.workflows import audit, check_revision, service
from bod_core.operations.schemas import RevisionCommand
from bod_core.operations.service import execute
from bod_core.users.models import utcnow
from bod_school.audiences import teaches_group
from bod_school.repository import group_students
from sqlmodel import Session

from .models import GradeAssignmentLink, GradeRevision, StudentGrade
from .schemas import (
    CreateGrade,
    GradeCorrection,
    GradeRead,
    WithdrawGrade,
)
from .service import (
    authorize_assignment_attempt,
    editable,
    grade_command_response,
    validate_scale_values,
    view,
    view_with_assessment,
)


def create(*, payload: CreateGrade, actor: AccessContext, session: Session) -> object:
    current = service(session, "student_grades", StudentGrade, "grading.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(
            teaches_group(
                current.repo,
                fresh,
                payload.group_id,
                payload.graded_on,
                payload.subject_id,
            )
            or "grading.manage" in fresh.permissions,
            "Hodnocení se týká cizí výuky.",
        )

        if payload.assignment_attempt_id:
            authorize_assignment_attempt(
                current.repo,
                fresh,
                payload.model_dump() | {"created_by": fresh.user.id},
                payload.assignment_attempt_id,
            )

        def apply() -> dict[str, Any]:
            authorize(
                teaches_group(
                    current.repo,
                    fresh,
                    payload.group_id,
                    payload.graded_on,
                    payload.subject_id,
                )
                or "grading.manage" in fresh.permissions,
                "Hodnocení se týká cizí výuky.",
            )
            require(
                payload.period_from <= payload.graded_on < payload.period_to,
                "Datum hodnocení je mimo období.",
                reason="grade_date_outside_period",
            )
            group = current.repo.one("teaching_groups", id=payload.group_id)
            year = current.repo.one("school_years", id=group["school_year_id"])
            require(
                year["starts_on"]
                <= payload.period_from
                < payload.period_to
                <= year["ends_on"],
                "Období je mimo školní rok.",
                reason="grade_period_outside_school_year",
            )
            require(
                payload.student_id
                in group_students(current.repo, payload.group_id, payload.graded_on),
                "Žák není členem výuky k datu hodnocení.",
                reason="grade_student_not_in_group",
            )
            require(
                len(set(payload.scale)) == len(payload.scale)
                and payload.value in payload.scale
                and all(0 < len(v.strip()) <= 100 for v in payload.scale),
                "Hodnota musí patřit do jednoznačné škály.",
                reason="grade_scale_invalid",
            )
            validate_scale_values(payload.scale, payload.scale_values)
            current.repo.one("subjects", id=payload.subject_id)
            assessment = None
            if payload.assessment_id is not None:
                assessment = current.repo.one(
                    "grading_assessments", id=payload.assessment_id
                )
                authorize(
                    "grading.manage" in fresh.permissions
                    or assessment["created_by"] == fresh.user.id,
                    "Hodnocené zadání patří jinému učiteli.",
                )
                existing_grades = current.repo.rows(
                    "student_grades",
                    assessment_id=payload.assessment_id,
                    student_id=payload.student_id,
                )
                require(
                    not any(row["status"] != "withdrawn" for row in existing_grades),
                    "Žák již má pro toto zadání aktivní hodnocení.",
                    reason="grade_assessment_duplicate",
                )
                outcomes = current.repo.rows(
                    "grading_assessment_outcomes",
                    assessment_id=payload.assessment_id,
                    student_id=payload.student_id,
                )
                require(
                    not outcomes or outcomes[0]["status"] == "void",
                    "Před zápisem známky zruš stav neúčasti nebo nehodnocení.",
                    reason="assessment_outcome_active",
                )
                require(
                    assessment["status"] == "published"
                    and str(payload.student_id) in assessment["recipient_ids"]
                    and all(
                        assessment[key] == getattr(payload, key)
                        for key in (
                            "group_id",
                            "subject_id",
                            "period_from",
                            "period_to",
                            "graded_on",
                            "scale",
                            "scale_values",
                            "weight",
                        )
                    ),
                    "Hodnocení musí odpovídat zveřejněnému zadání a jeho příjemci.",
                    reason="grade_assessment_mismatch",
                )
            entity = StudentGrade(
                **payload.model_dump(exclude={"command_id", "assignment_attempt_id"}),
                created_by=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            if payload.assignment_attempt_id:
                link = GradeAssignmentLink(
                    grade_id=entity.id,
                    attempt_id=payload.assignment_attempt_id,
                    created_by=fresh.user.id,
                )
                current.repo.add(link)
                current.repo.flush()
                audit(current, fresh, "grading.assignment_linked", link)
            audit(current, fresh, "grading.grade_created", entity)
            return view(entity.model_dump(mode="json")) | {
                "assessment_title": assessment["title"] if assessment else None
            }

        return grade_command_response(
            execute(current.repo, fresh, payload, "grading.create", None, apply)
        )

    return current.transaction(actor, "grading.write", action)


def correct(
    *, grade_id: UUID, payload: GradeCorrection, actor: AccessContext, session: Session
) -> object:
    current = service(session, "student_grades", StudentGrade, "grading.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(
            editable(fresh, current.repo.one("student_grades", id=grade_id)),
            "Hodnocení patří jinému učiteli.",
        )

        def apply() -> dict[str, Any]:
            entity = current.repo.entity(StudentGrade, {"id": grade_id})
            old = entity.model_dump(mode="json")
            authorize(
                editable(fresh, entity.model_dump()), "Hodnocení patří jinému učiteli."
            )
            check_revision(payload, old)
            require(
                entity.status != "withdrawn",
                "Zrušené hodnocení nelze opravit.",
                reason="grade_withdrawn",
            )
            scale = payload.scale if payload.scale is not None else entity.scale
            scale_values = (
                payload.scale_values
                if payload.scale_values is not None
                else entity.scale_values
            )
            require(
                len(set(scale)) == len(scale)
                and all(0 < len(value.strip()) <= 100 for value in scale)
                and payload.value in scale,
                "Hodnota musí patřit do jednoznačné neprázdné škály.",
                reason="grade_scale_invalid",
            )
            validate_scale_values(scale, scale_values)
            graded_on = payload.graded_on or entity.graded_on
            require(
                entity.period_from <= graded_on < entity.period_to,
                "Datum je mimo hodnocené období.",
                reason="grade_date_outside_period",
            )
            if graded_on != entity.graded_on:
                authorize(
                    "grading.manage" in fresh.permissions
                    or teaches_group(
                        current.repo,
                        fresh,
                        entity.group_id,
                        graded_on,
                        entity.subject_id,
                    ),
                    "K novému datu nemáš oprávnění hodnotit tuto výuku.",
                )
            require(
                entity.student_id
                in group_students(current.repo, entity.group_id, graded_on),
                "Žák není k datu členem výuky.",
                reason="grade_student_not_in_group",
            )
            if entity.assessment_id is not None:
                assessment = current.repo.one(
                    "grading_assessments", id=entity.assessment_id
                )
                require(
                    graded_on == assessment["graded_on"]
                    and scale == assessment["scale"]
                    and scale_values == assessment["scale_values"]
                    and (
                        payload.weight if payload.weight is not None else entity.weight
                    )
                    == assessment["weight"],
                    "Datum, škála a váha musí odpovídat společnému zadání.",
                    reason="grade_assessment_mismatch",
                )
            entity.graded_on = graded_on
            entity.scale = scale
            entity.scale_values = scale_values
            if payload.weight is not None:
                entity.weight = payload.weight
            current.repo.add(
                GradeRevision(
                    grade_id=grade_id,
                    changed_by=fresh.user.id,
                    reason=payload.reason,
                    data=old,
                )
            )
            entity.value = payload.value
            entity.comment = payload.comment
            entity.updated_at = utcnow()
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "grading.grade_corrected", entity, old)
            return view_with_assessment(current.repo, entity.model_dump(mode="json"))

        return grade_command_response(
            execute(current.repo, fresh, payload, "grading.correct", grade_id, apply)
        )

    return current.transaction(actor, "grading.write", action)


def publish(
    *, grade_id: UUID, payload: RevisionCommand, actor: AccessContext, session: Session
) -> object:
    current = service(session, "student_grades", StudentGrade, "grading.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            entity = current.repo.entity(StudentGrade, {"id": grade_id})
            old = entity.model_dump(mode="json")
            authorize(
                editable(fresh, entity.model_dump()), "Hodnocení patří jinému učiteli."
            )
            check_revision(payload, old)
            if entity.status == "draft":
                pending = current.repo.rows(
                    "grade_retake_plans", retake_grade_id=grade_id
                )
                require(
                    not any(row["status"] == "draft" for row in pending),
                    "Opravný pokus zveřejni potvrzením jeho režimu.",
                    reason="grade_retake_decision_required",
                )
                entity.status = "published"
                entity.published_at = utcnow()
                entity.updated_at = utcnow()
                current.repo.add(entity)
                current.repo.flush()
                audit(current, fresh, "grading.grade_published", entity, old)
            return view_with_assessment(current.repo, entity.model_dump(mode="json"))

        return grade_command_response(
            execute(current.repo, fresh, payload, "grading.publish", grade_id, apply)
        )

    return current.transaction(actor, "grading.write", action)


def withdraw_grade(
    *, grade_id: UUID, payload: WithdrawGrade, actor: AccessContext, session: Session
) -> object:
    current = service(session, "student_grades", StudentGrade, "grading.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            entity = current.repo.entity(StudentGrade, {"id": grade_id})
            before = entity.model_dump()
            authorize(editable(fresh, before), "Hodnocení patří jinému učiteli.")
            check_revision(payload, before)
            require(entity.status != "withdrawn", "Hodnocení je již zrušené.")
            current.repo.add(
                GradeRevision(
                    grade_id=grade_id,
                    changed_by=fresh.user.id,
                    reason=payload.reason,
                    data=entity.model_dump(mode="json"),
                )
            )
            entity.status = "withdrawn"
            entity.updated_at = utcnow()
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "grading.grade_withdrawn", entity, before)
            return GradeRead.model_validate(
                view_with_assessment(current.repo, entity.model_dump())
            ).model_dump(mode="json")

        return grade_command_response(
            execute(current.repo, fresh, payload, "grading.withdraw", grade_id, apply)
        )

    return current.transaction(actor, "grading.write", action)
