from dataclasses import dataclass
from datetime import date, datetime
from typing import Any, ClassVar, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import DomainService, authorize, require
from bod_core.domain.workflows import audit, record_revision, service
from bod_core.operations.schemas import IdempotentCommand, RevisionCommand
from bod_core.operations.service import digest, execute
from bod_core.people.cards import IdentityCard
from bod_core.people.repository import account_ids
from bod_school.audiences import teaches_group
from bod_school.repository import group_students
from pydantic import Field
from sqlalchemy import select
from sqlmodel import Session

from .history import admit
from .models import (
    CommunicationChange,
    CommunicationChannel,
    CommunicationChannelPermission,
    CommunicationTeam,
    CommunicationTeamMember,
    ConversationMember,
)


def teaching_accounts(
    repo: DomainRepository, group_id: UUID, on_date: date
) -> set[UUID]:
    return account_ids(repo, group_students(repo, group_id, on_date))


class TeamRead(DomainRead):
    description: str | None = None
    avatar_url: str | None = None
    avatar_kind: Literal["default", "custom"] = "default"
    id: UUID
    name: str
    kind: Literal["teaching", "project"]
    school_year_id: UUID | None
    group_id: UUID | None
    subject_id: UUID | None
    context_date: date | None
    created_by: UUID
    created_at: datetime
    my_role: Literal["owner", "member"]
    can_manage: bool
    archived_by: UUID | None = None
    archived_at: datetime | None = None
    revision: str = ""


ChannelMode = Literal["discussion", "announcement", "private"]


class ChannelRead(DomainRead):
    archived_at: datetime | None = None
    position: int = 0
    description: str | None = None
    revision: str = ""
    team: TeamRead | None = None
    mode: ChannelMode = "discussion"
    id: UUID
    team_id: UUID
    conversation_id: UUID
    name: str
    created_by: UUID
    created_at: datetime
    can_read: bool = True
    can_write: bool = True
    can_moderate: bool = False
    can_pin: bool = False
    can_manage: bool = False


class ChannelRule(DomainInput):
    user_id: UUID
    can_read: bool
    can_write: bool
    can_moderate: bool = False
    can_pin: bool | None = None
    history_access: Literal["all", "since_join"] | None = None


class ChannelPermissionRead(DomainRead):
    channel_id: UUID
    user_id: UUID
    can_read: bool
    can_write: bool
    can_moderate: bool
    can_pin: bool
    updated_by: UUID
    updated_at: datetime


def team_member(
    repo: DomainRepository, actor: AccessContext, team_id: UUID
) -> dict[str, Any]:
    rows = repo.rows(
        "communication_team_members", team_id=team_id, user_id=actor.user.id
    )
    authorize(
        bool(rows) and rows[0]["removed_at"] is None, "Členství v týmu není dostupné."
    )
    return rows[0]


def validate_activity_channel(
    repo: DomainRepository,
    actor: AccessContext,
    activity: dict[str, Any],
    channel_id: UUID,
) -> bool:
    if "communication.use" not in actor.permissions:
        return False
    channels = repo.rows("communication_channels", id=channel_id)
    if not channels:
        return False
    channel = channels[0]
    members = repo.rows(
        "conversation_members",
        conversation_id=channel["conversation_id"],
        user_id=actor.user.id,
    )
    team = repo.one("communication_teams", id=channel["team_id"])
    permissions = repo.rows(
        "communication_channel_permissions",
        channel_id=channel_id,
        user_id=actor.user.id,
    )
    return bool(
        members
        and members[0]["removed_at"] is None
        and team["archived_at"] is None
        and channel["archived_at"] is None
        and (not permissions or permissions[0]["can_write"])
        and (team["group_id"] is None or team["group_id"] == activity["group_id"])
        and (team["subject_id"] is None or team["subject_id"] == activity["subject_id"])
    )


def can_view_activity_channel(
    repo: DomainRepository, actor: AccessContext, channel_id: UUID
) -> bool:
    if "communication.use" not in actor.permissions:
        return False
    channels = repo.rows("communication_channels", id=channel_id)
    if not channels:
        return False
    members = repo.rows(
        "conversation_members",
        conversation_id=channels[0]["conversation_id"],
        user_id=actor.user.id,
    )
    return bool(members and members[0]["removed_at"] is None)


def validate_form_channel(
    repo: DomainRepository,
    actor: AccessContext,
    version: dict[str, Any],
    channel_id: UUID,
) -> bool:
    if not can_view_activity_channel(repo, actor, channel_id):
        return False
    channel = repo.one("communication_channels", id=channel_id)
    if (
        channel["archived_at"] is not None
        or repo.one("communication_teams", id=channel["team_id"])["archived_at"]
        is not None
    ):
        return False
    permissions = repo.rows(
        "communication_channel_permissions",
        channel_id=channel_id,
        user_id=actor.user.id,
    )
    if permissions and not permissions[0]["can_write"]:
        return False
    members = repo.rows(
        "conversation_members", conversation_id=channel["conversation_id"]
    )
    recipients = account_ids(
        repo, {UUID(identity) for identity in version["recipient_ids"]}
    )
    return all(
        row["removed_at"] is not None
        or row["user_id"] == actor.user.id
        or row["user_id"] in recipients
        for row in members
    )


def team_view(row: dict[str, Any], role: str) -> dict[str, Any]:
    avatar_path = f"/api/v1/communication/teams/{row['id']}/avatar/"
    return row | {
        "my_role": role,
        "avatar_kind": "custom" if row.get("avatar_key") else "default",
        "avatar_url": avatar_path + row["avatar_key"]
        if row.get("avatar_key")
        else None,
        "can_manage": role == "owner" and row.get("archived_at") is None,
        "revision": record_revision(
            {key: value for key, value in row.items() if key != "my_role"}
        ),
    }


def require_active_team(repo: DomainRepository, team_id: UUID) -> dict[str, Any]:
    team = repo.one("communication_teams", id=team_id)
    require(
        team["archived_at"] is None,
        "Archivovaný tým je pouze pro čtení.",
        reason="communication_team_archived",
    )
    return team


def channel_view(
    repo: DomainRepository, actor: AccessContext, channel: dict[str, Any]
) -> dict[str, Any]:
    team = repo.one("communication_teams", id=channel["team_id"])
    membership = team_member(repo, actor, channel["team_id"])
    owner = membership["role"] == "owner"
    settings = repo.rows(
        "communication_channel_permissions",
        channel_id=channel["id"],
        user_id=actor.user.id,
    )
    active = team["archived_at"] is None and channel["archived_at"] is None
    return channel | {
        "team": team_view(team, membership["role"]),
        "revision": record_revision(channel),
        "can_read": not settings or settings[0]["can_read"],
        "can_write": active and (not settings or settings[0]["can_write"]),
        "can_moderate": active
        and (owner or bool(settings and settings[0]["can_moderate"])),
        "can_pin": active and (owner or bool(settings and settings[0]["can_pin"])),
        "can_manage": active and owner,
    }


def channel_admission(
    repo: DomainRepository,
    channel: dict[str, Any],
    user_id: UUID,
    actor: AccessContext,
    role: str,
    targets: list[set[UUID] | None] | None = None,
) -> bool:
    rows = repo.rows(
        "communication_channel_permissions", channel_id=channel["id"], user_id=user_id
    )
    if role == "owner":
        return True
    if rows and rows[0]["origin"] == "explicit":
        return bool(rows[0]["can_read"])
    read, write, source = inherited_access(
        channel,
        user_id,
        targets
        if targets is not None
        else rule_targets(repo, channel["inherited_rules"]),
    )
    if rows or source != "channel" or channel["mode"] == "announcement":
        key = {"channel_id": channel["id"], "user_id": user_id}
        setting = repo.db.get(
            CommunicationChannelPermission, key
        ) or CommunicationChannelPermission(**key, updated_by=actor.user.id)
        setting.origin = source
        setting.can_read = read
        setting.can_write = write
        setting.can_moderate = False
        setting.can_pin = False
        repo.add(setting)
    return read


class InheritedRule(DomainInput):
    role: Literal["member"] | None = None
    group_id: UUID | None = None
    on_date: date | None = None
    can_read: bool
    can_write: bool


def rule_targets(
    repo: DomainRepository,
    rules: list[dict[str, Any]],
    actor: AccessContext | None = None,
) -> list[set[UUID] | None]:
    from bod_school.directory import DirectoryFilters, roster_ids

    result: list[set[UUID] | None] = []
    for raw in rules:
        rule = InheritedRule.model_validate(raw)
        require(
            not rule.can_write or rule.can_read,
            "Zápis vyžaduje čtení.",
            reason="communication_channel_permissions_invalid",
        )
        if rule.group_id and rule.on_date and not rule.role:
            if actor:
                people = roster_ids(
                    repo,
                    actor,
                    DirectoryFilters.model_validate(
                        {"group_id": rule.group_id, "on_date": rule.on_date}
                    ),
                )
                result.append(account_ids(repo, people or set()))
            else:
                result.append(teaching_accounts(repo, rule.group_id, rule.on_date))
        else:
            require(
                rule.role == "member" and not rule.group_id and not rule.on_date,
                "Vyberte roli nebo skupinu k datu.",
                reason="channel_rule_target_invalid",
            )
            result.append(None)
    return result


def inherited_access(
    channel: dict[str, Any], uid: UUID, targets: list[set[UUID] | None]
) -> tuple[bool, bool, str]:
    matches = [
        (r, t)
        for r, t in zip(channel["inherited_rules"], targets, strict=True)
        if t is None or uid in t
    ]
    if not matches:
        return channel["mode"] != "private", channel["mode"] == "discussion", "channel"
    groups = [rule for rule, target in matches if target is not None]
    rules = groups or [rule for rule, _ in matches]
    return (
        all(r["can_read"] for r in rules),
        all(r["can_write"] for r in rules),
        "group" if groups else "role",
    )


def reconcile(
    current: DomainService,
    actor: AccessContext,
    channel: dict[str, Any],
    targets: list[set[UUID] | None],
) -> None:
    repo = current.repo
    permissions = {
        r["user_id"]: r
        for r in repo.rows(
            "communication_channel_permissions", channel_id=channel["id"]
        )
    }
    for member in repo.rows("communication_team_members", team_id=channel["team_id"]):
        uid = member["user_id"]
        old = permissions.get(uid)
        if (
            member["role"] == "owner"
            or member["removed_at"]
            or old
            and old["origin"] == "explicit"
        ):
            continue
        read, write, source = inherited_access(channel, uid, targets)
        if old and (old["can_read"], old["can_write"], old["origin"]) == (
            read,
            write,
            source,
        ):
            continue
        apply_channel_rule(
            current,
            actor,
            channel["team_id"],
            channel["id"],
            ChannelRule(
                user_id=uid,
                can_read=read,
                can_write=write,
                history_access="since_join" if read else None,
            ),
            origin=source,
        )


def refresh_roster_permissions(
    repo: DomainRepository, rows: list[dict[str, Any]]
) -> None:
    actor = repo.db.info.get("domain_actor")
    if not actor:
        return
    current = service(
        repo.db, "communication_teams", CommunicationTeam, "communication.use"
    )
    table = repo.table("communication_channels")
    for row in (
        repo.db.execute(select(table).where(table.c.inherited_rules != []))
        .mappings()
        .all()
    ):
        if any(rule.get("group_id") for rule in row["inherited_rules"]):
            reconcile(
                current, actor, dict(row), rule_targets(repo, row["inherited_rules"])
            )


def teaching_revision(
    repo: DomainRepository,
    actor: AccessContext,
    year: UUID,
    group: UUID,
    subject: UUID,
    day: date,
    people: set[UUID],
) -> str:
    users = repo.table("users")
    rows = repo.db.execute(
        select(
            users.c.person_id, users.c.id, users.c.is_active, users.c.activation_pending
        )
        .where(users.c.person_id.in_(people))
        .order_by(users.c.id)
    ).mappings()
    return digest(
        [
            year,
            group,
            subject,
            day,
            actor.user.id,
            sorted(people),
            [dict(row) for row in rows],
        ]
    )


def apply_channel_rule(
    current: DomainService,
    fresh: AccessContext,
    team_id: UUID,
    channel_id: UUID,
    payload: ChannelRule,
    origin: str = "explicit",
) -> dict[str, Any]:
    from bod_core.users.models import utcnow

    if origin == "explicit":
        require_active_team(current.repo, team_id)
    channel = current.repo.one("communication_channels", id=channel_id)
    require(channel["team_id"] == team_id, "Kanál nepatří k týmu.")
    target = current.repo.rows(
        "communication_team_members", team_id=team_id, user_id=payload.user_id
    )
    require(
        bool(target) and target[0]["removed_at"] is None,
        "Člen týmu není dostupný.",
    )
    require(
        target[0]["role"] != "owner",
        "Přístup vlastníka nelze odebrat.",
        reason="communication_channel_owner_required",
    )
    require(
        payload.can_read
        or not (payload.can_write or payload.can_moderate or payload.can_pin),
        "Zápis, připínání i moderování vyžadují právo číst.",
        reason="communication_channel_permissions_invalid",
    )
    cid = channel["conversation_id"]
    memberships = current.repo.rows(
        "conversation_members", conversation_id=cid, user_id=payload.user_id
    )
    was_active = bool(memberships and memberships[0]["removed_at"] is None)
    require(
        not payload.can_read or was_active or payload.history_access is not None,
        "Přístup ke kanálu vyžaduje volbu rozsahu historie.",
        reason="communication_channel_history_access_required",
    )
    require(
        payload.can_read or payload.history_access is None,
        "Přístup k historii lze potvrdit pouze při povolení čtení.",
    )
    rows = current.repo.rows(
        "communication_channel_permissions",
        channel_id=channel_id,
        user_id=payload.user_id,
    )
    entity = (
        current.repo.entity(
            CommunicationChannelPermission,
            {"channel_id": channel_id, "user_id": payload.user_id},
        )
        if rows
        else CommunicationChannelPermission(
            channel_id=channel_id,
            user_id=payload.user_id,
            updated_by=fresh.user.id,
        )
    )
    before = entity.model_dump(mode="json") if rows else None
    now = utcnow()
    entity.can_read, entity.can_write, entity.can_moderate = (
        payload.can_read,
        payload.can_write,
        payload.can_moderate,
    )
    entity.can_pin = (
        payload.can_moderate if payload.can_pin is None else payload.can_pin
    )
    entity.origin = origin
    entity.updated_by, entity.updated_at = fresh.user.id, now
    current.repo.add(entity)
    if memberships or payload.can_read:
        member_row = (
            current.repo.entity(
                ConversationMember,
                {"conversation_id": cid, "user_id": payload.user_id},
            )
            if memberships
            else ConversationMember(conversation_id=cid, user_id=payload.user_id)
        )
        member_row.removed_at = None if payload.can_read else now
        if payload.can_read and not was_active:
            member_row.joined_at = now
            admit(current.repo, member_row, payload.history_access)
        current.repo.add(member_row)
        if was_active and payload.can_read:
            current.repo.add(
                CommunicationChange(
                    conversation_id=cid,
                    event_type="permissions_changed",
                    actor_id=fresh.user.id,
                    target_user_id=payload.user_id,
                    private_to=payload.user_id,
                )
            )
        if was_active != payload.can_read:
            current.repo.add(
                CommunicationChange(
                    conversation_id=cid,
                    event_type="membership_added"
                    if payload.can_read
                    else "membership_removed",
                    actor_id=fresh.user.id,
                    target_user_id=payload.user_id,
                )
            )
    current.repo.flush()
    audit(
        current,
        fresh,
        "communication.channel_permission_changed",
        entity,
        before,
    )
    return ChannelPermissionRead.model_validate(entity).model_dump(mode="json")


class ChangeTeamMember(IdempotentCommand):
    user_id: UUID
    active: bool
    history_access: Literal["all", "since_join"] | None = Field(
        default=None,
        description="Zpřístupnit celou historii nebo jen nové příspěvky.",
    )


class TeamMembershipResult(DomainRead):
    user_id: UUID
    active: bool
    history_access: Literal["all", "since_join"] | None


@dataclass
class ChannelSnapshot:
    channel: dict[str, Any]
    rules: list[dict[str, Any]]
    members: list[dict[str, Any]]
    targets: list[set[UUID] | None]

    def admission_count(self, additions: set[UUID]) -> int:
        explicit = {
            r["user_id"]: r["can_read"] for r in self.rules if r["origin"] == "explicit"
        }
        return sum(
            explicit[uid]
            if uid in explicit
            else inherited_access(self.channel, uid, self.targets)[0]
            for uid in additions
        )

    def evidence(self) -> list[Any]:
        return [self.channel, self.rules, self.members, self.targets]


def channel_snapshots(
    repo: DomainRepository, channels: list[dict[str, Any]]
) -> list[ChannelSnapshot]:
    return [
        ChannelSnapshot(
            channel=channel,
            rules=sorted(
                repo.rows(
                    "communication_channel_permissions", channel_id=channel["id"]
                ),
                key=lambda row: row["user_id"],
            ),
            members=sorted(
                repo.rows(
                    "conversation_members", conversation_id=channel["conversation_id"]
                ),
                key=lambda row: row["user_id"],
            ),
            targets=rule_targets(repo, channel["inherited_rules"]),
        )
        for channel in sorted(channels, key=lambda row: row["id"])
    ]


class TeamSyncPreview(DomainRead):
    channel_additions: dict[str, int] = Field(default_factory=dict)
    member_limit: int = 501
    pending_activation_count: int = 0
    without_account_count: int = 0
    resulting_member_count: int = 0
    team_id: UUID
    on_date: date
    add_user_ids: list[UUID]
    remove_user_ids: list[UUID]
    preserved_manual_user_ids: list[UUID]
    inactive_student_ids: list[UUID]
    legacy_member_candidates: list[UUID]
    legacy_candidates_to_remove: list[UUID]
    channel_count: int
    history_access: Literal["all", "since_join"] = "all"
    preview_revision: str
    can_apply: bool


def calculate_team_sync(
    repo: DomainRepository,
    actor: AccessContext,
    team_id: UUID,
    on_date: date,
    history_access: Literal["all", "since_join"] = "all",
    *,
    snapshots: list[ChannelSnapshot] | None = None,
) -> TeamSyncPreview:
    authorize(
        team_member(repo, actor, team_id)["role"] == "owner",
        "Členy spravuje vlastník týmu.",
    )
    team = require_active_team(repo, team_id)
    require(team["kind"] == "teaching", "Synchronizovat lze pouze výukový tým.")
    year = repo.one("school_years", id=team["school_year_id"])
    require(
        year["starts_on"] <= on_date < year["ends_on"],
        "Datum musí patřit do školního roku týmu.",
    )
    authorize(
        "communication.manage" in actor.permissions
        or teaches_group(repo, actor, team["group_id"], on_date, team["subject_id"]),
        "Synchronizace vyžaduje oprávnění k výuce.",
    )
    people = group_students(repo, team["group_id"], on_date)
    users = repo.table("users")
    accounts = [
        dict(row)
        for row in repo.db.execute(
            select(
                users.c.id,
                users.c.person_id,
                users.c.is_active,
                users.c.activation_pending,
            )
            .where(users.c.person_id.in_(people))
            .order_by(users.c.id)
        ).mappings()
    ]
    roster = {r["id"] for r in accounts}
    active_roster = {
        r["id"] for r in accounts if r["is_active"] and not r["activation_pending"]
    }
    members = repo.rows("communication_team_members", team_id=team_id)
    active = {row["user_id"]: row for row in members if row["removed_at"] is None}
    managed = {
        identity
        for identity, row in active.items()
        if row["membership_source"] == "teaching" and row["role"] != "owner"
    }
    additions = active_roster - set(active)
    removals = managed - active_roster
    manual = {
        identity
        for identity, row in active.items()
        if row["membership_source"] == "manual" and row["role"] != "owner"
    }
    inactive = roster - active_roster
    original_roster = teaching_accounts(repo, team["group_id"], team["context_date"])
    candidates = (manual & original_roster) - {actor.user.id}
    channels = repo.rows("communication_channels", team_id=team_id)
    states = channel_snapshots(repo, channels)
    if snapshots is not None:
        snapshots.extend(states)
    revision = digest(
        {
            "team": team,
            "history_access": history_access,
            "on_date": on_date,
            "members": sorted(members, key=lambda row: str(row["user_id"])),
            "people": sorted(people),
            "roster": sorted(roster, key=str),
            "active_roster": sorted(active_roster, key=str),
            "original_roster": sorted(original_roster, key=str),
            "channels": [state.evidence() for state in states],
            "accounts": accounts,
            "actor_id": actor.user.id,
        }
    )
    return TeamSyncPreview(
        channel_additions={
            str(state.channel["id"]): state.admission_count(additions)
            for state in states
        },
        pending_activation_count=sum(
            account["activation_pending"] for account in accounts
        ),
        history_access=history_access,
        without_account_count=len(people) - len(roster),
        resulting_member_count=len(active) - len(removals) + len(additions),
        team_id=team_id,
        on_date=on_date,
        add_user_ids=sorted(additions, key=str),
        remove_user_ids=sorted(removals, key=str),
        preserved_manual_user_ids=sorted(manual, key=str),
        inactive_student_ids=sorted(inactive, key=str),
        legacy_member_candidates=sorted(candidates, key=str),
        legacy_candidates_to_remove=sorted(candidates - active_roster, key=str),
        channel_count=len(channels),
        preview_revision=revision,
        can_apply=len(active) - len(removals) + len(additions) <= 501,
    )


def apply_change_team_member(
    current: DomainService,
    fresh: AccessContext,
    team_id: UUID,
    payload: ChangeTeamMember,
    snapshots: list[ChannelSnapshot] | None = None,
) -> dict[str, Any]:
    if payload.active:
        active_ids = {
            row["user_id"]
            for row in current.repo.rows("communication_team_members", team_id=team_id)
            if row["removed_at"] is None
        }
        require(
            payload.user_id in active_ids or len(active_ids) < 501,
            "Skupina překračuje limit členů.",
            reason="communication_member_limit",
            context={"limit": 501},
        )
    from bod_core.users.models import utcnow

    require_active_team(current.repo, team_id)
    require(
        not payload.active or payload.history_access is not None,
        "Zvolte, odkdy člen uvidí historii kanálů.",
        reason="communication_team_history_access_required",
    )
    require(
        payload.active or payload.history_access is None,
        "Přístup k historii se zadává pouze při přidání člena.",
    )
    if payload.active:
        require(
            current.repo.one("users", id=payload.user_id)["is_active"],
            "Člen musí mít aktivní účet.",
        )
    rows = current.repo.rows(
        "communication_team_members", team_id=team_id, user_id=payload.user_id
    )
    require(bool(rows) or payload.active, "Člen týmu neexistuje.")
    require(
        not rows or rows[0]["role"] != "owner" or payload.active,
        "Vlastníka týmu nelze odebrat.",
        reason="communication_team_owner_required",
    )
    entity = (
        current.repo.entity(
            CommunicationTeamMember,
            {"team_id": team_id, "user_id": payload.user_id},
        )
        if rows
        else CommunicationTeamMember(team_id=team_id, user_id=payload.user_id)
    )
    before = entity.model_dump(mode="json") if rows else None
    now = utcnow()
    if payload.active and rows and entity.removed_at is not None:
        entity.joined_at = now
    entity.removed_at = None if payload.active else now
    current.repo.add(entity)
    channels = (
        current.repo.rows("communication_channels", team_id=team_id)
        if snapshots is None
        else [state.channel for state in snapshots]
    )
    targets = {state.channel["id"]: state.targets for state in snapshots or []}
    for channel in channels:
        conversation_id = channel["conversation_id"]
        channel_active = payload.active and channel_admission(
            current.repo,
            channel,
            payload.user_id,
            fresh,
            entity.role,
            targets.get(channel["id"]),
        )
        membership = current.repo.rows(
            "conversation_members",
            conversation_id=conversation_id,
            user_id=payload.user_id,
        )
        if not membership and not channel_active:
            continue
        channel_member = (
            current.repo.entity(
                ConversationMember,
                {
                    "conversation_id": conversation_id,
                    "user_id": payload.user_id,
                },
            )
            if membership
            else ConversationMember(
                conversation_id=conversation_id, user_id=payload.user_id
            )
        )
        if channel_active and (not membership or channel_member.removed_at is not None):
            admit(current.repo, channel_member, payload.history_access)
            channel_member.joined_at = now
        channel_member.removed_at = None if channel_active else now
        current.repo.add(channel_member)
        if (
            not membership
            or bool(membership[0]["removed_at"] is None) != channel_active
        ):
            current.repo.add(
                CommunicationChange(
                    conversation_id=conversation_id,
                    event_type="membership_added"
                    if channel_active
                    else "membership_removed",
                    actor_id=fresh.user.id,
                    target_user_id=payload.user_id,
                )
            )
    current.repo.flush()
    audit(current, fresh, "communication.team_membership_changed", entity, before)
    return TeamMembershipResult(
        user_id=payload.user_id,
        active=payload.active,
        history_access=payload.history_access if payload.active else None,
    ).model_dump(mode="json")


def channel_projection(
    repo: DomainRepository, actor: AccessContext, channel_id: UUID
) -> dict[str, Any] | None:
    if not can_view_activity_channel(repo, actor, channel_id):
        return None
    channel = repo.one("communication_channels", id=channel_id)
    team = repo.one("communication_teams", id=channel["team_id"])
    return {
        "channel_id": channel_id,
        "conversation_id": channel["conversation_id"],
        "channel_name": channel["name"],
        "team_name": team["name"],
        "archived": team["archived_at"] is not None
        or channel["archived_at"] is not None,
        "open_target": {
            "module": "communication",
            "resource": "conversations",
            "record_id": channel["conversation_id"],
            "api_path": "/api/v1/communication/conversations/"
            + str(channel["conversation_id"])
            + "/messages",
        },
    }


class PermissionSelection(DomainInput):
    rules: list[ChannelRule] = Field(default_factory=list, max_length=500)
    inherited_rules: list[InheritedRule] | None = Field(default=None, max_length=50)


class PermissionConfirmation(RevisionCommand):
    selection: PermissionSelection


class PermissionPlan(DomainRead):
    preview_revision: str
    confirmation_available: bool
    blocker: str | None = None
    count: int


def permission_batch(
    team_id: UUID,
    channel_id: UUID,
    selection: PermissionSelection,
    actor: AccessContext,
    session: Session,
    command: PermissionConfirmation | None = None,
) -> object:
    from bod_core.operations.service import preview_validation, reject

    current = service(
        session, "communication_teams", CommunicationTeam, "communication.use"
    )
    repo = current.repo

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(
            team_member(repo, fresh, team_id)["role"] == "owner",
            "Oprávnění spravuje vlastník.",
        )
        channel = repo.one("communication_channels", id=channel_id)
        authorize(channel["team_id"] == team_id, "Kanál není dostupný.")

        def apply() -> dict[str, Any]:
            inherited = (
                [r.model_dump(mode="json") for r in selection.inherited_rules]
                if selection.inherited_rules is not None
                else None
            )
            targets = rule_targets(repo, inherited or [], fresh)
            require(
                bool(selection.rules) or inherited is not None,
                "Vyberte oprávnění.",
                reason="channel_selection_empty",
            )
            revision = digest(
                [
                    channel,
                    targets,
                    require_active_team(repo, team_id),
                    selection.model_dump(),
                    fresh.user.id,
                    sorted(
                        repo.rows("communication_team_members", team_id=team_id),
                        key=digest,
                    ),
                    sorted(
                        repo.rows(
                            "communication_channel_permissions", channel_id=channel_id
                        ),
                        key=digest,
                    ),
                    sorted(
                        repo.rows(
                            "conversation_members",
                            conversation_id=channel["conversation_id"],
                        ),
                        key=digest,
                    ),
                ]
            )

            def write() -> None:
                require(
                    len({rule.user_id for rule in selection.rules})
                    == len(selection.rules),
                    "Člen se opakuje.",
                    reason="channel_member_duplicate",
                )
                for rule in selection.rules:
                    apply_channel_rule(current, fresh, team_id, channel_id, rule)

                if inherited is not None:
                    entity = repo.entity(CommunicationChannel, {"id": channel_id})
                    entity.inherited_rules = inherited
                    repo.add(entity)
                    repo.flush()
                    reconcile(current, fresh, entity.model_dump(), targets)

            blocker = None
            if command:
                if command.expected_revision != revision:
                    reject("stale_preview", "Obnovte náhled oprávnění.")
                write()
            else:
                error = preview_validation(repo, write)
                if error:
                    blocker = error.reason or error.code.value
            return PermissionPlan(
                preview_revision=revision,
                confirmation_available=not blocker,
                blocker=blocker,
                count=len(selection.rules) + len(inherited or []),
            ).model_dump(mode="json")

        if command:
            return execute(
                repo,
                fresh,
                command,
                "communication.channel_permissions",
                channel_id,
                apply,
            )
        return apply()

    return current.transaction(actor, "communication.use", action)


def effective_accounts(
    repo: DomainRepository, excluded_role: str | None = None
) -> set[UUID]:
    roles = repo.table("user_roles")
    permissions = repo.table("role_permissions")
    users = repo.table("users")
    query = (
        select(roles.c.user_id)
        .join(permissions, roles.c.role_code == permissions.c.role_code)
        .join(users, users.c.id == roles.c.user_id)
        .where(
            users.c.is_active.is_(True),
            permissions.c.permission_code == "communication.use",
        )
    )
    if excluded_role is not None:
        query = query.where(roles.c.role_code != excluded_role)
    return set(repo.db.scalars(query))


def uncovered_teams(repo: DomainRepository, excluded: set[UUID]) -> set[UUID]:
    members = repo.table("communication_team_members")
    owners = select(members.c.team_id, members.c.user_id).where(
        members.c.role == "owner", members.c.removed_at.is_(None)
    )
    active = effective_accounts(repo) - excluded
    rows = repo.db.execute(owners).all()
    return {team for team, uid in rows if uid in excluded} - {
        team for team, uid in rows if uid in active
    }


def protect_owners(repo: DomainRepository, excluded: set[UUID]) -> None:
    from bod_core.operations.service import reject

    if excluded and uncovered_teams(repo, excluded):
        reject(
            "communication_successor_required",
            "Před deaktivací předejte vlastnictví týmů.",
        )


def before_deactivation(session: Session, user_id: UUID) -> None:
    protect_owners(DomainRepository(session), {user_id})


def before_role_change(session: Session, user_id: UUID, roles: set[str]) -> None:
    repo = DomainRepository(session)
    permissions = repo.table("role_permissions")
    if user_id in effective_accounts(repo) and not session.scalar(
        select(permissions.c.role_code)
        .where(
            permissions.c.role_code.in_(roles),
            permissions.c.permission_code == "communication.use",
        )
        .limit(1)
    ):
        protect_owners(repo, {user_id})


def before_permission_change(
    session: Session, code: str, permissions: set[str]
) -> None:
    if "communication.use" not in permissions:
        repo = DomainRepository(session)
        protect_owners(repo, effective_accounts(repo) - effective_accounts(repo, code))


class OwnershipImpact(DomainRead):
    team_id: UUID
    name: str
    revision: str
    candidates: list[UUID]


class TeamCreate(IdempotentCommand):
    expected_preview_revision: str | None = Field(
        default=None, pattern=r"^[0-9a-f]{64}$"
    )
    manual_user_ids: list[UUID] = Field(default_factory=list, max_length=500)
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset(
        {"expected_preview_revision", "manual_user_ids"}
    )
    name: str = Field(min_length=1, max_length=200)
    kind: Literal["teaching", "project"]
    school_year_id: UUID | None = None
    group_id: UUID | None = None
    subject_id: UUID | None = None
    context_date: date | None = None
    member_ids: list[UUID] = Field(default_factory=list, max_length=500)


class ChannelCreate(IdempotentCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset({"mode", "member_ids"})
    mode: ChannelMode = "discussion"
    member_ids: list[UUID] = Field(default_factory=list, max_length=500)

    name: str = Field(min_length=1, max_length=200)


class SetChannelPermission(ChannelRule, IdempotentCommand):
    pass


class ChannelMemberCapabilities(DomainRead):
    origin: Literal["owner", "channel", "explicit", "group", "role"]
    user_id: UUID
    role: Literal["owner", "member"]
    can_read: bool
    can_write: bool
    can_moderate: bool
    can_pin: bool


class TeachingTeamPreviewStudent(IdentityCard):
    user_id: UUID
    activation_pending: bool
    account_active: bool
    suggested: bool


class TeachingTeamPreview(DomainRead):
    school_year_id: UUID
    school_year_name: str
    group_id: UUID
    group_name: str
    subject_id: UUID
    subject_name: str
    context_date: date
    owner_user_id: UUID
    proposed_member_count: int
    inactive_student_count: int
    pending_activation_count: int
    without_account_count: int
    member_limit: Literal[500] = 500
    selection_required: bool
    parents_included: Literal[False] = False
    channels_created: Literal[False] = False
    preview_revision: str
    total: int
    offset: int
    limit: int
    students: list[TeachingTeamPreviewStudent]


OwnerAction = Literal["add_owner", "transfer"]


class OwnerOptions(DomainRead):
    allowed_owner_actions: list[OwnerAction] = Field(default_factory=list)
    owner_action_reason: str | None = None


def owner_options(
    current: DomainService, actor: AccessContext, user_id: UUID, role: str
) -> OwnerOptions:
    if user_id == actor.user.id:
        return OwnerOptions(owner_action_reason="communication_owner_self")
    user = current.repo.one("users", id=user_id)
    roles = current.access.repo.role_codes(user_id)
    if not (
        user["is_active"]
        and any(
            "communication.use" in current.access.repo.permission_codes(code)
            for code in roles
        )
        and (
            "teacher" in roles
            or (
                user["person_id"]
                and current.repo.rows(
                    "school_person_roles", person_id=user["person_id"], role="teacher"
                )
            )
        )
    ):
        return OwnerOptions(owner_action_reason="communication_owner_unavailable")
    if role == "owner":
        return OwnerOptions(
            allowed_owner_actions=["transfer"],
            owner_action_reason="communication_already_owner",
        )
    return OwnerOptions(allowed_owner_actions=["add_owner", "transfer"])


class TeamMemberRead(IdentityCard, OwnerOptions):
    user_id: UUID
    role: Literal["owner", "member"]
    joined_at: datetime


class TeamSyncCommand(IdempotentCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset({"adopt_user_ids"})
    on_date: date
    expected_preview_revision: str = Field(pattern=r"^[0-9a-f]{64}$")
    history_access: Literal["all", "since_join"]
    adopt_user_ids: list[UUID] = Field(default_factory=list, max_length=500)


class OwnershipChange(RevisionCommand):
    user_id: UUID
    operation: Literal["transfer", "add_owner"]
    history_access: Literal["all", "since_join"]


class TeamEvent(DomainRead):
    id: UUID
    change: Literal["added", "removed", "changed"]
    actor_label: str | None
    target_label: str | None
    event_code: str
    actor_user_id: UUID | None
    created_at: datetime
    user_id: UUID | None
    channel_id: UUID | None
    role: str | None
    can_read: bool | None
    can_write: bool | None
    can_moderate: bool | None
    can_pin: bool | None
