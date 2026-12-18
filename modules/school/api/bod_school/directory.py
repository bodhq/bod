from datetime import date
from typing import Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainRead
from bod_core.domain.service import authorize, require
from bod_core.modules import hook_results
from bod_core.people.cards import IdentityCard, identity_card
from pydantic import BaseModel, Field
from sqlalchemy import case, func, select

from .people import role_filter
from .repository import RosterSnapshot, active_on
from .service import SchoolDomainService

Purpose = Literal["communication", "forms"]


class DirectoryFilters(BaseModel):
    purpose: Purpose | None = None
    q: str = Field("", max_length=100)
    offset: int = Field(0, ge=0)
    limit: int = Field(50, ge=1, le=100)
    class_id: UUID | None = None
    group_id: UUID | None = None
    subject_id: UUID | None = None
    on_date: date | None = None
    school_role: (
        Literal["student", "teacher", "parent", "employee", "contact"] | None
    ) = None


class RecipientChoice(IdentityCard):
    id: UUID
    is_active: bool
    identity_type: Literal["account", "person"]
    purpose: Purpose


class RecipientPage(DomainRead):
    items: list[RecipientChoice]
    purpose: Purpose
    total: int
    addressable: int
    without_account: int | None
    pending_activation: int | None
    inactive: int | None
    next_offset: int | None


def roster_ids(
    repo: DomainRepository, actor: AccessContext, filters: DirectoryFilters
) -> set[UUID] | None:
    manager = "school.manage" in actor.permissions
    if not (filters.class_id or filters.group_id or filters.subject_id):
        if filters.school_role:
            authorize(manager, "Výběr podle role vyžaduje správu školy.")
        return None
    day = filters.on_date
    if day is None:
        require(
            False,
            "Vyberte datum.",
            reason="recipient_date_required",
            context={"path": ["on_date"]},
        )
        return set()
    authorize(manager or actor.context_type == "teacher", "Výběr není dostupný.")
    roster = RosterSnapshot(repo)
    selected: set[UUID] | None = None
    if not manager or filters.subject_id:
        choices = [
            row
            for result in hook_results("school.teaching_choices", repo, actor, day)
            for row in result
        ]
        if manager and filters.subject_id:
            choices = repo.rows("teaching_assignments", subject_id=filters.subject_id)
        groups = {
            row["group_id"]
            for row in choices
            if not filters.subject_id or row["subject_id"] == filters.subject_id
        }
        authorize(
            not filters.group_id or filters.group_id in groups, "Skupina není dostupná."
        )
        selected = set()
        for group in groups:
            if group in roster.groups and (
                not filters.group_id or filters.group_id == group
            ):
                selected.update(roster.students(group, day))
    elif filters.group_id:
        authorize(filters.group_id in roster.groups, "Skupina není dostupná.")
        selected = roster.students(filters.group_id, day)
    if filters.class_id:
        enrolled = {
            row["student_id"]
            for row in roster.enrollments[filters.class_id]
            if active_on(row, day)
        }
        selected = enrolled if selected is None else selected & enrolled
    if filters.school_role and not manager:
        authorize(filters.school_role == "student", "Výběr role není dostupný.")
    return selected


def resolve_directory(
    current: SchoolDomainService,
    actor: AccessContext,
    filters: DirectoryFilters,
    *,
    summary: bool,
) -> object:
    purpose: Purpose = filters.purpose or (
        "communication" if "communication.use" in actor.permissions else "forms"
    )
    communication = purpose == "communication"
    permission = "communication.use" if communication else "forms.write"

    def read(fresh: AccessContext) -> RecipientPage | list[RecipientChoice]:
        repo = current.repo
        allowed = roster_ids(repo, fresh, filters)
        people = repo.table("people")
        users = repo.table("users")
        target = users.c.id if communication else people.c.id
        name = func.coalesce(
            func.nullif(people.c.display_name, ""),
            func.trim(
                func.coalesce(people.c.first_name, "")
                + " "
                + func.coalesce(people.c.last_name, "")
            ),
        )
        status = case(
            (users.c.id.is_(None), "without_account"),
            (users.c.activation_pending.is_(True), "pending_activation"),
            (users.c.is_active.is_(False), "inactive"),
            else_="active",
        )
        query = (
            select(
                target.label("id"),
                name.label("name"),
                status.label("status"),
                users.c.avatar_url,
            )
            .select_from(people.outerjoin(users, users.c.person_id == people.c.id))
            .where(people.c.is_active.is_(True))
        )
        if communication:
            registry = repo.table("registry_students")
            query = query.where(
                ~select(1)
                .where(
                    (
                        (registry.c.person_id == people.c.id)
                        & registry.c.linked_user_id.is_not(None)
                        & (registry.c.linked_user_id != users.c.id)
                    )
                    | (
                        (registry.c.linked_user_id == users.c.id)
                        & (registry.c.person_id != people.c.id)
                    )
                )
                .exists()
            )
        if allowed is not None:
            query = query.where(people.c.id.in_(allowed))
        if filters.school_role:
            query = query.where(role_filter(repo, people, filters.school_role))
        if filters.q.strip():
            from sqlalchemy import String, cast

            handle = ("@u" if communication else "@p") + func.substr(
                func.replace(cast(target, String), "-", ""), 1, 12
            )
            query = query.where(
                name.icontains(filters.q.strip(), autoescape=True)
                | handle.icontains(filters.q.strip(), autoescape=True)
            )
        # mimo opravnenou skupinu nesmi pocty prozradit stav ciziho uctu
        if (
            allowed is None
            and "school.manage" not in fresh.permissions
            and communication
        ):
            query = query.where(status == "active")
        source = query.subquery()
        counts: dict[str, int] = {}
        if summary:
            for state, count in repo.db.execute(
                select(source.c.status, func.count()).group_by(source.c.status)
            ):
                counts[state] = count
        if communication:
            query = query.where(status == "active")
        rows = repo.db.execute(
            query.order_by(func.lower(name), target)
            .offset(filters.offset)
            .limit(filters.limit)
        ).mappings()
        items = []
        for row in rows:
            identity = row["id"]
            avatar = None
            if (
                communication
                and row["avatar_url"]
                and (
                    "users.manage" in fresh.permissions
                    or (
                        identity == fresh.user.id
                        and "profile.self.read" in fresh.permissions
                    )
                    or any(
                        grant in fresh.permissions
                        for grant in hook_results(
                            "users.avatar_read_permission", repo, fresh, identity
                        )
                    )
                )
            ):
                avatar = row["avatar_url"]
            items.append(
                RecipientChoice(
                    id=identity,
                    is_active=True,
                    purpose=purpose,
                    identity_type="account" if communication else "person",
                    **identity_card(
                        identity,
                        row["name"],
                        avatar,
                        communication and identity != fresh.user.id,
                        account=communication,
                    ),
                )
            )
        if not summary:
            return items
        disclose = communication and (
            allowed is not None or "school.manage" in fresh.permissions
        )
        total = sum(counts.values())
        available = counts.get("active", 0) if communication else total
        next_offset = filters.offset + len(items)
        return RecipientPage(
            items=items,
            purpose=purpose,
            total=total,
            addressable=available,
            without_account=counts.get("without_account", 0) if disclose else None,
            pending_activation=counts.get("pending_activation", 0)
            if disclose
            else None,
            inactive=counts.get("inactive", 0) if disclose else None,
            next_offset=next_offset if next_offset < available else None,
        )

    return current.transaction(actor, permission, read)
