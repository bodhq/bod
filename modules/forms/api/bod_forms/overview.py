from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.service import authorize
from bod_core.domain.workflows import service
from sqlalchemy import and_, false, or_, select, true
from sqlmodel import Session

from .models import SchoolForm
from .schemas import (
    FormProgress,
    MissingRespondent,
)
from .service import (
    editable,
    view,
)


def forms(*, actor: AccessContext, session: Session, offset: int, limit: int) -> object:
    current = service(session, "school_forms", SchoolForm, "forms.read")
    permission = next(
        (
            p
            for p in ("forms.read", "forms.write", "forms.manage", "forms.respond")
            if p in actor.permissions
        ),
        "forms.read",
    )

    def read(fresh: AccessContext) -> object:
        versions = current.repo.table("form_versions")
        forms = current.repo.table("school_forms")
        manager_scope = (
            true()
            if "forms.manage" in fresh.permissions
            else forms.c.created_by == fresh.user.id
            if "forms.write" in fresh.permissions
            else false()
        )
        query = (
            select(
                *versions.c,
                forms.c.title.label("form_title"),
                forms.c.created_by.label("form_author_id"),
            )
            .select_from(versions.join(forms, forms.c.id == versions.c.form_id))
            .where(
                or_(
                    manager_scope,
                    and_(
                        versions.c.status.in_(["published", "closed", "archived"]),
                        versions.c.recipient_ids.contains([str(fresh.person_id)]),
                    ),
                )
            )
            .order_by(versions.c.created_at.desc(), versions.c.id.desc())
            .offset(offset)
            .limit(limit)
        )
        visible = [dict(row) for row in current.repo.db.execute(query).mappings()]
        if not visible:
            return []
        users = current.repo.table("users")
        authors = {
            row["id"]: dict(row)
            for row in current.repo.db.execute(
                select(
                    users.c.id,
                    users.c.display_name,
                    users.c.first_name,
                    users.c.last_name,
                    users.c.username,
                ).where(users.c.id.in_({row["form_author_id"] for row in visible}))
            ).mappings()
        }
        responses = current.repo.table("form_responses")
        own_by_version: dict[UUID, list[dict[str, Any]]] = {}
        for response in current.repo.db.execute(
            select(responses).where(
                responses.c.version_id.in_({row["id"] for row in visible}),
                responses.c.responded_by == fresh.user.id,
            )
        ).mappings():
            own_by_version.setdefault(response["version_id"], []).append(dict(response))
        return [
            view(
                {
                    key: value
                    for key, value in row.items()
                    if key not in {"form_title", "form_author_id"}
                },
                {"title": row["form_title"], "created_by": row["form_author_id"]},
                fresh,
                current.repo,
                author=authors[row["form_author_id"]],
                own_responses=own_by_version.get(row["id"], []),
            )
            for row in visible
        ]

    return current.transaction(actor, permission, read)


def progress(
    *,
    version_id: UUID,
    actor: AccessContext,
    session: Session,
    q: str,
    offset: int,
    limit: int,
) -> object:
    current = service(session, "school_forms", SchoolForm, "forms.write")
    permission = "forms.write" if "forms.write" in actor.permissions else "forms.manage"

    def read(fresh: AccessContext) -> FormProgress:
        version = current.repo.one("form_versions", id=version_id)
        form = current.repo.one("school_forms", id=version["form_id"])
        authorize(editable(fresh, form), "Přehled patří autorovi formuláře.")
        expected = {UUID(identity) for identity in version["recipient_ids"]}
        response_rows = current.repo.rows("form_responses", version_id=version_id)
        submitted_accounts = {
            row["responded_by"] for row in response_rows if row["status"] == "submitted"
        }
        users = current.repo.table("users")
        submitted = (
            set(
                current.repo.db.execute(
                    select(users.c.person_id).where(users.c.id.in_(submitted_accounts))
                ).scalars()
            )
            & expected
        )
        missing_ids = expected - submitted
        people_table = current.repo.table("people")
        people = current.repo.db.execute(
            select(people_table).where(people_table.c.id.in_(missing_ids))
        ).mappings()
        names = {
            person["id"]: person["display_name"]
            or " ".join(
                part for part in (person["first_name"], person["last_name"]) if part
            )
            or person["username"]
            for person in people
        }
        missing = [
            MissingRespondent(id=identity, name=names.get(identity))
            for identity in missing_ids
            if not q.strip()
            or q.strip().casefold() in (names.get(identity) or "").casefold()
        ]
        missing.sort(key=lambda row: (row.name or "", str(row.id)))
        return FormProgress(
            expected_count=len(expected),
            submitted_count=len(submitted),
            missing_count=len(missing_ids),
            matched_count=len(missing),
            offset=offset,
            limit=limit,
            missing=missing[offset : offset + limit],
        )

    return current.transaction(actor, permission, read)
