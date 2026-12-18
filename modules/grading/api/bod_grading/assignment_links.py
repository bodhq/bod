from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.service import authorize, require
from bod_core.domain.workflows import audit, check_revision, record_revision, service
from bod_core.operations.service import execute
from sqlmodel import Session

from .models import GradeAssignmentLink, StudentGrade
from .schemas import (
    GradeAssignmentLinkRead,
    GradeAssignmentUnlinkRead,
    LinkAssignmentAttempt,
    UnlinkAssignmentAttempt,
)
from .service import (
    authorize_assignment_attempt,
    editable,
    media_authorize,
    touch_linked_grade,
)


def link_assignment_attempt(
    *,
    grade_id: UUID,
    payload: LinkAssignmentAttempt,
    actor: AccessContext,
    session: Session,
) -> object:
    current = service(session, "student_grades", StudentGrade, "grading.write")
    permission = (
        "grading.write" if "grading.write" in actor.permissions else "grading.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        grade = current.repo.one("student_grades", id=grade_id)
        authorize_assignment_attempt(current.repo, fresh, grade, payload.attempt_id)

        def apply() -> dict[str, Any]:
            grade = current.repo.one("student_grades", id=grade_id)
            authorize_assignment_attempt(current.repo, fresh, grade, payload.attempt_id)
            check_revision(payload, grade)
            require(
                grade["status"] == "draft",
                "Odevzdání lze připojit pouze ke konceptu hodnocení.",
                reason="grade_assignment_link_not_draft",
            )
            require(
                not current.repo.rows("grade_assignment_links", grade_id=grade_id),
                "Hodnocení již má připojený pokus.",
                reason="grade_assignment_link_exists",
            )
            entity = GradeAssignmentLink(
                grade_id=grade_id,
                attempt_id=payload.attempt_id,
                created_by=fresh.user.id,
            )
            current.repo.add(entity)
            grade_entity = current.repo.entity(StudentGrade, {"id": grade_id})
            touch_linked_grade(grade_entity)
            current.repo.add(grade_entity)
            current.repo.flush()
            audit(current, fresh, "grading.assignment_linked", entity)
            return GradeAssignmentLinkRead.model_validate(
                entity.model_dump()
                | {
                    "grade_revision": record_revision(
                        current.repo.one("student_grades", id=grade_id)
                    )
                }
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "grading.link_assignment", grade_id, apply
        )

    return current.transaction(actor, permission, action)


def unlink_assignment_attempt(
    *,
    grade_id: UUID,
    payload: UnlinkAssignmentAttempt,
    actor: AccessContext,
    session: Session,
) -> object:
    current = service(session, "student_grades", StudentGrade, "grading.write")
    permission = (
        "grading.write" if "grading.write" in actor.permissions else "grading.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        grade = current.repo.one("student_grades", id=grade_id)
        authorize_assignment_attempt(current.repo, fresh, grade, payload.attempt_id)

        def apply() -> dict[str, Any]:
            grade = current.repo.one("student_grades", id=grade_id)
            authorize_assignment_attempt(current.repo, fresh, grade, payload.attempt_id)
            check_revision(payload, grade)
            require(
                grade["status"] == "draft",
                "Vazbu lze odebrat pouze z konceptu hodnocení.",
                reason="grade_assignment_link_not_draft",
            )
            links = current.repo.rows("grade_assignment_links", grade_id=grade_id)
            require(
                len(links) == 1 and links[0]["attempt_id"] == payload.attempt_id,
                "Vazba na zadaný pokus neexistuje.",
                reason="grade_assignment_link_missing",
            )
            entity = current.repo.entity(GradeAssignmentLink, {"id": links[0]["id"]})
            current.access.repo.audit(
                fresh,
                "grading.assignment_unlinked",
                "grade_assignment_links",
                str(entity.id),
                before=entity.model_dump(mode="json"),
                after={"reason": payload.reason},
                operation="deleted",
            )
            current.repo.remove(entity)
            grade_entity = current.repo.entity(StudentGrade, {"id": grade_id})
            touch_linked_grade(grade_entity)
            current.repo.add(grade_entity)
            current.repo.flush()
            return GradeAssignmentUnlinkRead(
                grade_id=grade_id,
                attempt_id=payload.attempt_id,
                grade_revision=record_revision(
                    current.repo.one("student_grades", id=grade_id)
                ),
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "grading.unlink_assignment", grade_id, apply
        )

    return current.transaction(actor, permission, action)


def get_assignment_attempt_link(
    *, grade_id: UUID, actor: AccessContext, session: Session
) -> object:
    current = service(session, "student_grades", StudentGrade, "grading.write")
    permission = next(
        (
            code
            for code in ("grading.write", "grading.manage", "grading.read")
            if code in actor.permissions
        ),
        "grading.read",
    )

    def read(fresh: AccessContext) -> dict[str, Any] | None:
        from bod_core.media.service import permitted

        grade = current.repo.one("student_grades", id=grade_id)
        authorize(
            bool(
                media_authorize(current.repo, fresh, "student_grades", grade_id, False)
            ),
            "Hodnocení není dostupné.",
        )
        links = current.repo.rows("grade_assignment_links", grade_id=grade_id)
        if not links:
            return None
        link = links[0]
        if editable(fresh, grade):
            authorize_assignment_attempt(current.repo, fresh, grade, link["attempt_id"])
        elif not permitted(
            current, fresh, "assignment_attempts", link["attempt_id"], False
        ):
            return None
        attempt = current.repo.one("assignment_attempts", id=link["attempt_id"])
        version = current.repo.one(
            "assignment_versions",
            assignment_id=attempt["assignment_id"],
            number=attempt["assignment_version_number"],
        )
        can_open = permitted(
            current, fresh, "assignment_attempts", link["attempt_id"], False
        )
        submission_id = attempt["submission_id"]
        return link | {
            "grade_revision": record_revision(grade),
            "assignment_id": attempt["assignment_id"],
            "assignment_title": version["title"],
            "submission_id": attempt["submission_id"],
            "attempt_number": attempt["number"],
            "attempts_path": f"/api/v1/assignments/submissions/{submission_id}/attempts"
            if can_open
            else None,
        }

    return current.transaction(actor, permission, read)
