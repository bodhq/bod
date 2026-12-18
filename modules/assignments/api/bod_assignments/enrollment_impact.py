from datetime import date
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.service import authorize
from bod_core.domain.workflows import service
from bod_core.operations.service import digest
from bod_school.bulk_enrollment import (
    checked_enrollment_preview,
)
from sqlalchemy import select
from sqlmodel import Session

from .models import SchoolAssignment
from .schemas import (
    EnrollmentAssignmentImpactItem,
    EnrollmentAssignmentImpactRead,
    EnrollmentAssignmentImpactRequest,
    EnrollmentAssignmentStudentImpact,
)


def enrollment_assignment_impact(
    *,
    payload: EnrollmentAssignmentImpactRequest,
    actor: AccessContext,
    session: Session,
    offset: int,
    limit: int,
) -> object:
    current = service(
        session, "school_assignments", SchoolAssignment, "assignments.write"
    )

    def read(fresh: AccessContext) -> EnrollmentAssignmentImpactRead:
        authorize(
            bool({"assignments.write", "assignments.manage"} & fresh.permissions),
            "Dopad vyžaduje oprávnění k úkolům.",
        )
        preview = checked_enrollment_preview(session, fresh, payload)
        leaving: dict[UUID, set[tuple[UUID, date, date]]] = {}
        joining: dict[UUID, set[tuple[UUID, date, date]]] = {}
        for transfer in preview.rows:
            for group in transfer.leaving_groups:
                leaving.setdefault(group.group_id, set()).add(
                    (transfer.student_id, group.valid_from, group.valid_to)
                )
            for group in transfer.joining_groups:
                joining.setdefault(group.group_id, set()).add(
                    (transfer.student_id, group.valid_from, group.valid_to)
                )
        groups = set(leaving) | set(joining)
        table = current.repo.table("school_assignments")
        query = select(table).where(
            table.c.group_id.in_(groups), table.c.status == "published"
        )
        if "assignments.manage" not in fresh.permissions:
            query = query.where(table.c.created_by == fresh.user.id)
        rows = current.repo.db.execute(
            query.order_by(table.c.due_at, table.c.id)
        ).mappings()
        impacts = []
        for row in rows:
            recipients = set(row["recipient_ids"])
            students = [
                EnrollmentAssignmentStudentImpact(
                    student_id=identity,
                    direction="leaving",
                    in_recipient_snapshot=str(identity) in recipients,
                    valid_from=start,
                    valid_to=end,
                )
                for identity, start, end in sorted(
                    leaving.get(row["group_id"], set()),
                    key=lambda item: (str(item[0]), item[1], item[2]),
                )
            ] + [
                EnrollmentAssignmentStudentImpact(
                    student_id=identity,
                    direction="joining",
                    in_recipient_snapshot=str(identity) in recipients,
                    valid_from=start,
                    valid_to=end,
                )
                for identity, start, end in sorted(
                    joining.get(row["group_id"], set()),
                    key=lambda item: (str(item[0]), item[1], item[2]),
                )
            ]
            impacts.append(
                EnrollmentAssignmentImpactItem(
                    assignment_id=row["id"],
                    title=row["title"],
                    group_id=row["group_id"],
                    subject_id=row["subject_id"],
                    due_at=row["due_at"],
                    students=students,
                )
            )
        return EnrollmentAssignmentImpactRead(
            preview_revision=preview.preview_revision,
            preview_confirmation_available=preview.confirmation_available,
            impact_revision=digest([row.model_dump(mode="json") for row in impacts]),
            scope="all_assignments"
            if "assignments.manage" in fresh.permissions
            else "own_assignments",
            total=len(impacts),
            offset=offset,
            limit=limit,
            assignments=impacts[offset : offset + limit],
        )

    return current.transaction(actor, "school.manage", read)
