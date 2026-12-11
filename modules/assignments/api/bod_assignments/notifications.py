from typing import Any
from uuid import UUID

from bod_core.access.services import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.services import instant
from bod_core.operations.configuration import school_zone
from bod_school.audiences import record_recipient_allowed, record_students
from bod_school.parent_access import ParentAccessSnapshot


def event_types() -> set[str]:
    return {
        "assignments.published",
        "assignments.updated",
        "assignments.withdrawn",
        "assignments.archived",
        "assignments.returned",
        "assignments.feedback",
        "activities.published",
    }


def authorize(
    repo: DomainRepository, actor: AccessContext, event: dict[str, Any]
) -> bool | None:
    if event["event_type"] not in event_types():
        return None
    if event["event_type"] == "activities.published":
        if event["source_type"] != "activity_versions" or not (
            {"activities.read", "activities.respond"} & actor.permissions
        ):
            return False
        rows = repo.rows("activity_versions", id=UUID(event["source_id"]))
        return bool(
            rows
            and rows[0]["status"] == "published"
            and actor.context_type == "student"
            and str(actor.user.id) in rows[0]["recipient_ids"]
        )
    if not (
        {
            "assignments.read",
            "assignments.write",
            "assignments.submit",
            "assignments.manage",
        }
        & actor.permissions
    ):
        return False
    if event["source_type"] == "school_assignments":
        rows = repo.rows("school_assignments", id=UUID(event["source_id"]))
        if not rows:
            return False
        assignment = rows[0]
        return assignment["status"] in {
            "published",
            "withdrawn",
            "archived",
        } and record_recipient_allowed(repo, actor, assignment)
    if event["source_type"] == "assignment_submissions":
        rows = repo.rows("assignment_submissions", id=UUID(event["source_id"]))
        if not rows:
            return False
        submission = rows[0]
        assignment = repo.one("school_assignments", id=submission["assignment_id"])
        return (
            assignment["status"] in {"published", "withdrawn", "archived"}
            and str(submission["student_id"]) in assignment["recipient_ids"]
            and submission["student_id"] in record_students(repo, actor, assignment)
        )
    return False


def recipients(
    repo: DomainRepository, assignment: dict[str, Any], students: set[UUID]
) -> set[UUID]:
    day = instant(assignment["published_at"]).astimezone(school_zone(repo)).date()
    year = repo.one("teaching_groups", id=assignment["group_id"])["school_year_id"]
    candidates = {
        row["parent_id"]
        for row in repo.rows("parent_students")
        if row["student_id"] in students
    }
    parents = {
        parent
        for parent in candidates
        if students
        & ParentAccessSnapshot(repo, parent).students(day=day, school_year_id=year)
    }
    return students | parents
