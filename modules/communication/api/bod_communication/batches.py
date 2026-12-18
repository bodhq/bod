from datetime import date
from typing import Any, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import authorize, require
from bod_core.domain.workflows import service
from bod_core.operations.schemas import RevisionCommand
from bod_core.operations.service import digest, execute, reject
from bod_school.directory import DirectoryFilters, roster_ids
from pydantic import Field
from sqlalchemy import or_, select
from sqlmodel import Session

from .models import Conversation
from .notifications import team_invitation
from .schemas import ChangeMember
from .service import apply_change_member, member
from .teams import (
    ChangeTeamMember,
    apply_change_team_member,
    channel_snapshots,
    require_active_team,
    team_member,
)

Target = Literal["teams", "conversations"]


class Selection(DomainInput):
    operation: Literal["add", "remove", "replace"] = "add"
    user_ids: list[UUID] = Field(default_factory=list, max_length=500)
    exclude_user_ids: list[UUID] = Field(default_factory=list, max_length=500)
    class_ids: list[UUID] = Field(default_factory=list, max_length=50)
    group_ids: list[UUID] = Field(default_factory=list, max_length=50)
    subject_ids: list[UUID] = Field(default_factory=list, max_length=50)
    on_date: date | None = None
    history_access: Literal["all", "since_join"] | None = None


class ConfirmBatch(RevisionCommand):
    selection: Selection


class MemberDelta(DomainRead):
    user_id: UUID
    action: Literal["add", "remove", "retain"]


class BatchPlan(DomainRead):
    changes: list[MemberDelta] = Field(default_factory=list)
    next_offset: int | None = None
    total: int = 0
    preview_revision: str
    confirmation_available: bool
    blockers: list[str]
    added: list[UUID]
    removed: list[UUID]
    retained: list[UUID]
    unavailable: dict[str, int]
    member_limit: int = 501
    synchronized: bool = False
    channels: dict[str, int]


def membership_batch(
    target: Target,
    target_id: UUID,
    selection: Selection,
    actor: AccessContext,
    session: Session,
    command: ConfirmBatch | None = None,
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")
    repo = current.repo
    team = target == "teams"

    def action(fresh: AccessContext) -> dict[str, Any]:
        if team:
            authorize(
                team_member(repo, fresh, target_id)["role"] == "owner",
                "Členy spravuje vlastník týmu.",
            )
            resource = require_active_team(repo, target_id)
            members = repo.rows("communication_team_members", team_id=target_id)
            channels = repo.rows("communication_channels", team_id=target_id)
        else:
            resource = repo.one("conversations", id=target_id)
            if "communication.manage" not in fresh.permissions:
                member(repo, fresh, target_id)
                authorize(
                    resource["created_by"] == fresh.user.id,
                    "Členy spravuje zakladatel.",
                )
            require(
                resource["kind"] == "group"
                and not repo.rows("communication_channels", conversation_id=target_id),
                "Vyberte skupinový chat.",
                reason="communication_group_required",
            )
            members = repo.rows("conversation_members", conversation_id=target_id)
            channels = []
        persons: set[UUID] = set()
        sources = {}
        for field, values in (
            ("class_id", selection.class_ids),
            ("group_id", selection.group_ids),
            ("subject_id", selection.subject_ids),
        ):
            for identity in set(values):
                filters = DirectoryFilters.model_validate(
                    {field: identity, "on_date": selection.on_date}
                )
                resolved = roster_ids(repo, fresh, filters) or set()
                sources[field + str(identity)] = sorted(resolved)
                persons.update(resolved)

        def apply() -> dict[str, Any]:
            existing = {row["user_id"] for row in members if row["removed_at"] is None}
            owners = (
                {row["user_id"] for row in members if row.get("role") == "owner"}
                if team
                else {resource["created_by"]}
            )
            users = repo.table("users")
            explicit = set(selection.user_ids)
            accounts = (
                repo.db.execute(
                    select(
                        users.c.id,
                        users.c.person_id,
                        users.c.is_active,
                        users.c.activation_pending,
                    )
                    .where(
                        or_(users.c.id.in_(explicit), users.c.person_id.in_(persons))
                    )
                    .order_by(users.c.id)
                )
                .mappings()
                .all()
            )
            found = {u["id"] for u in accounts}
            excluded = set(selection.exclude_user_ids)
            selected = found - excluded
            inactive = {u["id"] for u in accounts if not u["is_active"]} - excluded
            pending = {u["id"] for u in accounts if u["activation_pending"]} & inactive
            unavailable = {
                "without_account": len(persons - {u["person_id"] for u in accounts}),
                "unknown": len(explicit - found),
                "pending_activation": len(pending),
                "inactive": len(inactive - pending),
            }
            adding = selection.operation != "remove"
            additions = selected - existing - inactive if adding else set()
            removals = (
                existing & selected
                if not adding
                else existing - selected - owners
                if selection.operation == "replace"
                else set()
            )
            blockers = []
            if not (sources or explicit) or (adding and not selected):
                blockers.append("communication_selection_empty")
            if unavailable["unknown"] or (adding and any(unavailable.values())):
                blockers.append("communication_member_unavailable")
            if removals & owners:
                blockers.append("communication_owner_required")
            if len(existing - removals) + len(additions) > 501:
                blockers.append("communication_member_limit")
            if additions and selection.history_access is None:
                blockers.append("communication_history_access_required")
            states = channel_snapshots(repo, channels)
            impacts = {
                str(state.channel["id"]): state.admission_count(additions)
                for state in states
            }
            evidence = [state.evidence() for state in states]
            revision = digest(
                [
                    target,
                    resource,
                    fresh.user.id,
                    selection.model_dump(),
                    sources,
                    sorted(members, key=lambda r: r["user_id"]),
                    evidence,
                    [dict(row) for row in accounts],
                ]
            )
            plan = BatchPlan(
                preview_revision=revision,
                confirmation_available=not blockers,
                blockers=blockers,
                added=sorted(additions),
                removed=sorted(removals),
                retained=sorted(existing - removals),
                unavailable=unavailable,
                channels=impacts,
            )
            if command is not None:
                if revision != command.expected_revision:
                    reject("communication_batch_stale", "Obnovte náhled členství.")
                require(
                    not blockers,
                    "Dávku nelze potvrdit.",
                    reason="communication_batch_blocked",
                    context={"blockers": blockers},
                )
                for active, changes in ((False, removals), (True, additions)):
                    for uid in sorted(changes):
                        if team:
                            apply_change_team_member(
                                current,
                                fresh,
                                target_id,
                                ChangeTeamMember(
                                    command_id=command.command_id,
                                    user_id=uid,
                                    active=active,
                                    history_access=selection.history_access
                                    if active
                                    else None,
                                ),
                                snapshots=states,
                            )
                        else:
                            apply_change_member(
                                current,
                                fresh,
                                target_id,
                                ChangeMember(
                                    history_access=selection.history_access
                                    if active
                                    else None,
                                    command_id=command.command_id,
                                    user_id=uid,
                                    active=active,
                                ),
                            )
                if team:
                    team_invitation(repo, target_id, additions, command.command_id)
            return plan.model_dump(mode="json")

        if command is None:
            return apply()
        return execute(
            repo, fresh, command, "communication.batch." + target, target_id, apply
        )

    return current.transaction(actor, "communication.use", action)


def page(plan: BatchPlan, offset: int, limit: int) -> BatchPlan:
    changes = [MemberDelta(user_id=uid, action="add") for uid in plan.added]
    changes.extend(MemberDelta(user_id=uid, action="remove") for uid in plan.removed)
    changes.extend(MemberDelta(user_id=uid, action="retain") for uid in plan.retained)
    return plan.model_copy(
        update={
            "total": len(changes),
            "changes": changes[offset : offset + limit],
            "next_offset": offset + limit if offset + limit < len(changes) else None,
        }
    )
