from typing import Any, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.service import authorize
from bod_core.domain.workflows import record_revision, service
from bod_core.users.models import utcnow
from bod_school.audiences import SchoolAudience
from sqlalchemy import and_, false, or_, select, true
from sqlmodel import Session

from .models import SchoolAssignment
from .schemas import (
    AssignmentProgress,
    AssignmentProgressStudent,
)
from .service import editable, project_submissions, view, within_submission_window


def assignments(
    *, actor: AccessContext, session: Session, offset: int, limit: int
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.read"
    )
    permission = next(
        (
            p
            for p in ("assignments.read", "assignments.write", "assignments.manage")
            if p in actor.permissions
        ),
        "assignments.read",
    )

    def read(fresh: AccessContext) -> object:
        audience = SchoolAudience(current.repo, fresh)
        table = current.repo.table("school_assignments")
        candidate_students = (
            {fresh.person_id}
            if fresh.context_type == "student"
            else audience.access.students()
            if audience.access is not None
            else set()
        )
        manager_scope = (
            true()
            if "assignments.manage" in fresh.permissions
            else table.c.created_by == fresh.user.id
            if "assignments.write" in fresh.permissions
            else false()
        )
        recipient_scope = and_(
            table.c.status.in_(["published", "withdrawn", "archived"]),
            or_(
                false(),
                *[
                    table.c.recipient_ids.contains([str(identity)])
                    for identity in candidate_students
                ],
            ),
        )
        query = (
            select(table)
            .where(or_(manager_scope, recipient_scope))
            .order_by(table.c.created_at.desc(), table.c.id.desc())
        )
        visible: list[dict[str, Any]] = []
        cursor = 0
        matched = 0
        while len(visible) < limit:
            batch = [
                dict(row)
                for row in current.repo.db.execute(
                    query.offset(cursor).limit(100)
                ).mappings()
            ]
            if not batch:
                break
            for row in batch:
                if not (
                    editable(fresh, row)
                    or row["status"] in {"published", "withdrawn", "archived"}
                    and audience.recipient_allowed(row)
                ):
                    continue
                if matched >= offset:
                    visible.append(row)
                    if len(visible) >= limit:
                        break
                matched += 1
            cursor += len(batch)
            if len(batch) < 100:
                break
        if not visible:
            return []
        group_table = current.repo.table("teaching_groups")
        subject_table = current.repo.table("subjects")
        user_table = current.repo.table("users")
        groups = {
            row.id: row.name
            for row in current.repo.db.execute(
                select(group_table.c.id, group_table.c.name).where(
                    group_table.c.id.in_({r["group_id"] for r in visible})
                )
            )
        }
        subjects = {
            row.id: row.name
            for row in current.repo.db.execute(
                select(subject_table.c.id, subject_table.c.name).where(
                    subject_table.c.id.in_({r["subject_id"] for r in visible})
                )
            )
        }
        authors = {
            row["id"]: row
            for row in current.repo.db.execute(
                select(
                    user_table.c.id,
                    user_table.c.display_name,
                    user_table.c.first_name,
                    user_table.c.last_name,
                    user_table.c.username,
                ).where(user_table.c.id.in_({r["created_by"] for r in visible}))
            ).mappings()
        }
        eligible_by_assignment = {
            row["id"]: audience.students(row) & {UUID(i) for i in row["recipient_ids"]}
            for row in visible
        }
        eligible_students = set().union(*eligible_by_assignment.values())
        draft_assignment_ids: set[UUID] = set()
        if fresh.context_type == "student":
            drafts = current.repo.table("assignment_drafts")
            draft_assignment_ids = set(
                current.repo.db.execute(
                    select(drafts.c.assignment_id).where(
                        drafts.c.student_id == fresh.person_id,
                        drafts.c.assignment_id.in_(eligible_by_assignment),
                    )
                ).scalars()
            )
        submissions_by_assignment: dict[UUID, list[dict[str, Any]]] = {}
        if eligible_students:
            submissions_table = current.repo.table("assignment_submissions")
            for submission in current.repo.db.execute(
                select(submissions_table).where(
                    submissions_table.c.assignment_id.in_(eligible_by_assignment),
                    submissions_table.c.student_id.in_(eligible_students),
                )
            ).mappings():
                if (
                    submission["student_id"]
                    in eligible_by_assignment[submission["assignment_id"]]
                ):
                    submissions_by_assignment.setdefault(
                        submission["assignment_id"], []
                    ).append(dict(submission))
        projected = project_submissions(
            current.repo,
            [row for group in submissions_by_assignment.values() for row in group],
        )
        submissions_by_assignment = {}
        for projected_submission in projected:
            submissions_by_assignment.setdefault(
                projected_submission["assignment_id"], []
            ).append(projected_submission)
        output = []
        now = utcnow()
        for row in visible:
            eligible = eligible_by_assignment[row["id"]]
            own = submissions_by_assignment.get(row["id"], [])
            is_recipient = (
                fresh.context_type == "student" and fresh.person_id in eligible
            )
            can_submit = (
                is_recipient
                and "assignments.submit" in fresh.permissions
                and row["status"] == "published"
                and within_submission_window(row["due_at"], row["allow_late"], now)
                and (
                    row["allow_resubmission"]
                    or not own
                    or own[0]["workflow_status"] == "returned"
                )
            )
            author = authors[row["created_by"]]
            author_name = (
                author["display_name"]
                or " ".join(
                    part for part in (author["first_name"], author["last_name"]) if part
                )
                or author["username"]
            )
            output.append(
                view(row)
                | {
                    "group_name": groups[row["group_id"]],
                    "subject_name": subjects[row["subject_id"]],
                    "author_name": author_name,
                    "own_submissions": own,
                    "can_submit": can_submit,
                    "own_workflow_state": (
                        "draft"
                        if row["id"] in draft_assignment_ids
                        else own[0]["workflow_status"]
                        if own
                        else "missing"
                    )
                    if is_recipient
                    else None,
                }
            )
        return output

    return current.transaction(actor, permission, read)


def progress(
    *,
    assignment_id: UUID,
    actor: AccessContext,
    session: Session,
    state: Literal["missing", "submitted", "returned", "reviewed"] | None,
    late: bool | None,
    offset: int,
    limit: int,
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.write"
    )
    permission = (
        "assignments.write"
        if "assignments.write" in actor.permissions
        else "assignments.manage"
    )

    def read(fresh: AccessContext) -> AssignmentProgress:
        assignment = current.repo.one("school_assignments", id=assignment_id)
        authorize(editable(fresh, assignment), "Přehled patří autorovi úkolu.")
        expected = {UUID(identity) for identity in assignment["recipient_ids"]}
        submissions = {
            row["student_id"]: row
            for row in current.repo.rows(
                "assignment_submissions", assignment_id=assignment_id
            )
            if row["student_id"] in expected
        }
        users = current.repo.table("people")
        people = current.repo.db.execute(
            select(
                users.c.id,
                users.c.display_name,
                users.c.first_name,
                users.c.last_name,
                users.c.username,
            ).where(users.c.id.in_(expected))
        ).mappings()
        names = {
            person["id"]: person["display_name"]
            or " ".join(
                part for part in (person["first_name"], person["last_name"]) if part
            )
            or person["username"]
            for person in people
        }
        selected = sorted(
            (
                identity
                for identity in expected
                if (
                    state is None
                    or (
                        "missing"
                        if identity not in submissions
                        else submissions[identity]["workflow_status"]
                    )
                    == state
                )
                and (
                    late is None
                    or identity in submissions
                    and submissions[identity]["late"] == late
                )
            ),
            key=lambda identity: (names.get(identity) or "", str(identity)),
        )
        page = selected[offset : offset + limit]
        projected = {
            row["student_id"]: row
            for row in project_submissions(
                current.repo,
                [submissions[identity] for identity in page if identity in submissions],
            )
        }
        result = []
        receives_submissions = assignment[
            "status"
        ] == "published" and within_submission_window(
            assignment["due_at"], assignment["allow_late"], utcnow()
        )
        for identity in page:
            submission = submissions.get(identity)
            row_state: Literal["missing", "submitted", "returned", "reviewed"] = (
                "missing" if submission is None else submission["workflow_status"]
            )
            next_action: Literal[
                "await_submission",
                "review_submission",
                "await_revision",
                "completed",
                "closed",
            ]
            if row_state == "submitted":
                next_action = "review_submission"
            elif row_state == "reviewed":
                next_action = "completed"
            elif not receives_submissions:
                next_action = "closed"
            elif row_state == "returned":
                next_action = "await_revision"
            else:
                next_action = "await_submission"
            result.append(
                AssignmentProgressStudent(
                    student_id=identity,
                    student_name=names.get(identity),
                    state=row_state,
                    submission_id=submission["id"] if submission else None,
                    attempt=submission["attempt"] if submission else None,
                    attempt_id=projected[identity]["attempt_id"]
                    if submission
                    else None,
                    assignment_version_number=submission["assignment_version_number"]
                    if submission
                    else None,
                    submitted_at=submission["submitted_at"] if submission else None,
                    late=submission["late"] if submission else None,
                    revision=record_revision(submission) if submission else None,
                    next_action=next_action,
                    can_return=bool(
                        submission
                        and row_state in {"submitted", "reviewed"}
                        and receives_submissions
                    ),
                    can_give_feedback=submission is not None,
                )
            )
        return AssignmentProgress(
            assignment_id=assignment_id,
            expected_count=len(expected),
            submitted_count=len(submissions),
            matched_count=len(selected),
            offset=offset,
            limit=limit,
            students=result,
        )

    return current.transaction(actor, permission, read)
