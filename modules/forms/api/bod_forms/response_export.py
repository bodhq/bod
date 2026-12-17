import csv
import json
from io import StringIO
from typing import Any, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.service import authorize
from bod_core.domain.workflows import service
from sqlmodel import Session

from .models import SchoolForm
from .service import (
    editable,
    visible_responses_query,
)


def export_responses(
    *,
    version_id: UUID,
    actor: AccessContext,
    session: Session,
    offset: int,
    limit: int | None,
    status: Literal["submitted", "withdrawn"] | None,
    responded_by: UUID | None,
) -> str:
    current = service(session, "school_forms", SchoolForm, "forms.write")
    permission = "forms.write" if "forms.write" in actor.permissions else "forms.manage"

    def read(fresh: AccessContext) -> str:
        version = current.repo.one("form_versions", id=version_id)
        form = current.repo.one("school_forms", id=version["form_id"])
        authorize(editable(fresh, form), "Export patří autorovi formuláře.")
        output = StringIO(newline="")
        writer = csv.writer(output)
        columns = [f["id"] for f in version["fields"]]
        writer.writerow(
            ["response_id", "responded_by", "submitted_at", "status", *columns]
        )

        def safe(value: Any) -> str:
            text = (
                json.dumps(value, ensure_ascii=False)
                if isinstance(value, list)
                else str(value)
                if value is not None
                else ""
            )
            return (
                "'" + text if text.lstrip().startswith(("=", "+", "-", "@")) else text
            )

        query = visible_responses_query(
            current.repo, fresh, form, version_id, status, responded_by
        ).offset(offset)
        if limit is not None:
            query = query.limit(limit)
        count = 0
        for row in current.repo.db.execute(query).mappings():
            writer.writerow(
                [
                    str(row["id"]),
                    str(row["responded_by"]),
                    row["submitted_at"].isoformat(),
                    row["status"],
                    *[safe(row["answers"].get(c)) for c in columns],
                ]
            )
            count += 1
        current.access.repo.audit(
            fresh,
            "forms.responses_exported",
            "form_versions",
            str(version_id),
            after={
                "offset": offset,
                "limit": limit,
                "status": status,
                "responded_by": str(responded_by) if responded_by else None,
                "count": count,
            },
        )
        return output.getvalue()

    return current.transaction(actor, permission, read)
