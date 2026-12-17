from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.service import authorize
from bod_core.domain.workflows import service
from bod_core.operations.service import digest
from bod_school.bulk_enrollment import (
    checked_enrollment_preview,
)
from sqlalchemy import or_, select
from sqlmodel import Session

from .models import SchoolForm
from .schemas import (
    EnrollmentFormImpactItem,
    EnrollmentFormImpactRead,
    EnrollmentFormImpactRequest,
)


def enrollment_form_impact(
    *,
    payload: EnrollmentFormImpactRequest,
    actor: AccessContext,
    session: Session,
    offset: int,
    limit: int,
) -> object:
    current = service(session, "school_forms", SchoolForm, "forms.write")

    def read(fresh: AccessContext) -> EnrollmentFormImpactRead:
        authorize(
            bool({"forms.write", "forms.manage"} & fresh.permissions),
            "Dopad vyžaduje oprávnění k formulářům.",
        )
        preview = checked_enrollment_preview(session, fresh, payload)
        students = {row.student_id for row in preview.rows}
        forms = current.repo.table("school_forms")
        versions = current.repo.table("form_versions")
        query = (
            select(
                forms.c.id.label("form_id"),
                forms.c.title,
                versions.c.id.label("version_id"),
                versions.c.number,
                versions.c.due_at,
                versions.c.recipient_ids,
            )
            .select_from(forms.join(versions, versions.c.form_id == forms.c.id))
            .where(
                versions.c.status == "published",
                or_(
                    *[
                        versions.c.recipient_ids.contains([str(identity)])
                        for identity in students
                    ]
                ),
            )
        )
        if "forms.manage" not in fresh.permissions:
            query = query.where(forms.c.created_by == fresh.user.id)
        rows = current.repo.db.execute(
            query.order_by(versions.c.due_at, versions.c.id)
        ).mappings()
        impacts = [
            EnrollmentFormImpactItem(
                form_id=row["form_id"],
                version_id=row["version_id"],
                version_number=row["number"],
                title=row["title"],
                due_at=row["due_at"],
                matching_student_ids=sorted(
                    students & {UUID(identity) for identity in row["recipient_ids"]},
                    key=str,
                ),
            )
            for row in rows
        ]
        return EnrollmentFormImpactRead(
            preview_revision=preview.preview_revision,
            preview_confirmation_available=preview.confirmation_available,
            impact_revision=digest([row.model_dump(mode="json") for row in impacts]),
            scope="all_forms" if "forms.manage" in fresh.permissions else "own_forms",
            total=len(impacts),
            offset=offset,
            limit=limit,
            forms=impacts[offset : offset + limit],
        )

    return current.transaction(actor, "school.manage", read)
