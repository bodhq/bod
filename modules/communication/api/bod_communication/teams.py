from datetime import date, datetime
from typing import Any, ClassVar, Literal
from uuid import UUID

from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.repository import DomainRepository
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainRead
from bod_core.domain.services import authorize, require
from bod_core.domain.workflows import audit, check_revision, record_revision, service
from bod_core.operations.service import (
    IdempotentCommand,
    RevisionCommand,
    digest,
    execute,
)
from bod_school.audiences import teaches_group
from bod_school.repository import group_students
from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import and_, select

from .models import (
    CommunicationChange,
    CommunicationChannel,
    CommunicationChannelPermission,
    CommunicationTeam,
    CommunicationTeamMember,
    Conversation,
    ConversationMember,
)

router = APIRouter(
    prefix="/communication/teams",
    tags=["communication teams"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class TeamCreate(IdempotentCommand):
    name: str = Field(min_length=1, max_length=200)
    kind: Literal["teaching", "project"]
    school_year_id: UUID | None = None
    group_id: UUID | None = None
    subject_id: UUID | None = None
    context_date: date | None = None
    member_ids: list[UUID] = Field(default_factory=list, max_length=100)


class TeamRead(DomainRead):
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


class ChannelCreate(IdempotentCommand):
    name: str = Field(min_length=1, max_length=200)


class ChannelRead(DomainRead):
    id: UUID
    team_id: UUID
    conversation_id: UUID
    name: str
    created_by: UUID
    created_at: datetime
    can_read: bool = True
    can_write: bool = True
    can_moderate: bool = False
    can_manage: bool = False


class SetChannelPermission(IdempotentCommand):
    user_id: UUID
    can_read: bool
    can_write: bool
    can_moderate: bool = False
    history_access: Literal["all"] | None = None


class ChannelPermissionRead(DomainRead):
    channel_id: UUID
    user_id: UUID
    can_read: bool
    can_write: bool
    can_moderate: bool
    updated_by: UUID
    updated_at: datetime


class ChannelMemberCapabilities(DomainRead):
    user_id: UUID
    role: Literal["owner", "member"]
    can_read: bool
    can_write: bool
    can_moderate: bool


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
        repo.one("communication_teams", id=channel["team_id"])["archived_at"]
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
    return all(
        row["removed_at"] is not None
        or row["user_id"] == actor.user.id
        or str(row["user_id"]) in version["recipient_ids"]
        for row in members
    )


def team_view(row: dict[str, Any], role: str) -> dict[str, Any]:
    return row | {
        "my_role": role,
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
    active = team["archived_at"] is None
    return channel | {
        "can_read": not settings or settings[0]["can_read"],
        "can_write": active and (not settings or settings[0]["can_write"]),
        "can_moderate": active
        and (owner or bool(settings and settings[0]["can_moderate"])),
        "can_manage": active and owner,
    }


def channel_read_allowed(
    repo: DomainRepository, channel_id: UUID, user_id: UUID
) -> bool:
    rows = repo.rows(
        "communication_channel_permissions", channel_id=channel_id, user_id=user_id
    )
    return bool(not rows or rows[0]["can_read"])


class TeachingTeamPreviewStudent(DomainRead):
    user_id: UUID
    name: str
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
    member_limit: Literal[100] = 100
    selection_required: bool
    parents_included: Literal[False] = False
    channels_created: Literal[False] = False
    preview_revision: str = Field(
        description="Otisk náhledu; stávající příkaz založení jej neověřuje."
    )
    total: int
    offset: int
    limit: int
    students: list[TeachingTeamPreviewStudent]


@router.get("/teaching-preview", response_model=TeachingTeamPreview)
def teaching_team_preview(
    school_year_id: UUID,
    group_id: UUID,
    subject_id: UUID,
    context_date: date,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session, "communication_teams", CommunicationTeam, "communication.use"
    )

    def read(fresh: AccessContext) -> TeachingTeamPreview:
        year = current.repo.one("school_years", id=school_year_id)
        group = current.repo.one("teaching_groups", id=group_id)
        subject = current.repo.one("subjects", id=subject_id)
        require(
            group["school_year_id"] == school_year_id
            and year["starts_on"] <= context_date < year["ends_on"],
            "Skupina a datum musí patřit do zvoleného školního roku.",
            reason="communication_team_context_invalid",
        )
        authorize(
            "communication.manage" in fresh.permissions
            or teaches_group(current.repo, fresh, group_id, context_date, subject_id),
            "Tým lze připravit pouze pro vlastní výuku.",
        )
        identities = group_students(current.repo, group_id, context_date)
        users = current.repo.table("users")
        rows = current.repo.db.execute(
            select(
                users.c.id,
                users.c.display_name,
                users.c.first_name,
                users.c.last_name,
                users.c.username,
                users.c.is_active,
            ).where(users.c.id.in_(identities))
        ).mappings()
        students = [
            TeachingTeamPreviewStudent(
                user_id=row["id"],
                name=row["display_name"]
                or " ".join(
                    part for part in (row["first_name"], row["last_name"]) if part
                )
                or row["username"],
                account_active=row["is_active"],
                suggested=row["is_active"] and row["id"] != fresh.user.id,
            )
            for row in rows
        ]
        students.sort(
            key=lambda student: (student.name.casefold(), str(student.user_id))
        )
        member_count = sum(student.suggested for student in students)
        revision = digest(
            {
                "school_year_id": school_year_id,
                "group_id": group_id,
                "subject_id": subject_id,
                "context_date": context_date,
                "owner_user_id": fresh.user.id,
                "students": [student.model_dump(mode="json") for student in students],
            }
        )
        return TeachingTeamPreview(
            school_year_id=school_year_id,
            school_year_name=year["name"],
            group_id=group_id,
            group_name=group["name"],
            subject_id=subject_id,
            subject_name=subject["name"],
            context_date=context_date,
            owner_user_id=fresh.user.id,
            proposed_member_count=member_count,
            inactive_student_count=sum(
                not student.account_active for student in students
            ),
            selection_required=member_count > 100,
            preview_revision=revision,
            total=len(students),
            offset=offset,
            limit=limit,
            students=students[offset : offset + limit],
        )

    return current.transaction(actor, "communication.use", read)


@router.post("", response_model=TeamRead, status_code=201)
def create_team(
    payload: TeamCreate, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "communication_teams", CommunicationTeam, "communication.use"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            require(
                len(payload.member_ids) == len(set(payload.member_ids)),
                "Člen je zadán vícekrát.",
            )
            teaching_students: set[UUID] = set()
            if payload.kind == "teaching":
                require(
                    payload.school_year_id is not None
                    and payload.group_id is not None
                    and payload.subject_id is not None
                    and payload.context_date is not None,
                    "Výukový tým vyžaduje rok, skupinu, předmět a datum.",
                    reason="communication_team_context_missing",
                )
                assert (
                    payload.school_year_id
                    and payload.group_id
                    and payload.subject_id
                    and payload.context_date
                )
                year = current.repo.one("school_years", id=payload.school_year_id)
                group = current.repo.one("teaching_groups", id=payload.group_id)
                current.repo.one("subjects", id=payload.subject_id)
                require(
                    group["school_year_id"] == payload.school_year_id
                    and year["starts_on"] <= payload.context_date < year["ends_on"],
                    "Skupina a datum musí patřit do zvoleného školního roku.",
                    reason="communication_team_context_invalid",
                )
                authorize(
                    "communication.manage" in fresh.permissions
                    or teaches_group(
                        current.repo,
                        fresh,
                        payload.group_id,
                        payload.context_date,
                        payload.subject_id,
                    ),
                    "Tým lze založit pouze pro vlastní výuku.",
                )
                teaching_students = group_students(
                    current.repo, payload.group_id, payload.context_date
                )
            else:
                require(
                    payload.group_id is None
                    and payload.subject_id is None
                    and payload.context_date is None,
                    "Projektový tým nemá výukový kontext.",
                    reason="communication_team_context_invalid",
                )
                if payload.school_year_id is not None:
                    current.repo.one("school_years", id=payload.school_year_id)
            identities = set(payload.member_ids) | {fresh.user.id}
            for identity in identities:
                require(
                    current.repo.one("users", id=identity)["is_active"],
                    "Člen musí mít aktivní účet.",
                )
            entity = CommunicationTeam(
                **payload.model_dump(exclude={"command_id", "member_ids"}),
                created_by=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            for identity in identities:
                current.repo.add(
                    CommunicationTeamMember(
                        team_id=entity.id,
                        user_id=identity,
                        role="owner" if identity == fresh.user.id else "member",
                        membership_source="teaching"
                        if identity in teaching_students and identity != fresh.user.id
                        else "manual",
                    )
                )
            current.repo.flush()
            audit(current, fresh, "communication.team_created", entity)
            return TeamRead.model_validate(
                team_view(entity.model_dump(), "owner")
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "communication.team_create", None, apply
        )

    return current.transaction(actor, "communication.use", action)


@router.get("", response_model=list[TeamRead])
def list_teams(
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session, "communication_teams", CommunicationTeam, "communication.use"
    )

    def read(fresh: AccessContext) -> list[TeamRead]:
        teams = current.repo.table("communication_teams")
        members = current.repo.table("communication_team_members")
        rows = current.repo.db.execute(
            select(*teams.c, members.c.role.label("my_role"))
            .join(members, members.c.team_id == teams.c.id)
            .where(members.c.user_id == fresh.user.id, members.c.removed_at.is_(None))
            .order_by(teams.c.name, teams.c.id)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [
            TeamRead.model_validate(team_view(dict(row), row["my_role"]))
            for row in rows
        ]

    return current.transaction(actor, "communication.use", read)


@router.post("/{team_id}/archive", response_model=TeamRead)
def archive_team(
    team_id: UUID,
    payload: RevisionCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "communication_teams", CommunicationTeam, "communication.use"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(
            team_member(current.repo, fresh, team_id)["role"] == "owner",
            "Tým archivuje vlastník.",
        )

        def apply() -> dict[str, Any]:
            from bod_core.users.models import utcnow

            entity = current.repo.entity(CommunicationTeam, {"id": team_id})
            before = entity.model_dump()
            check_revision(payload, before)
            require(
                entity.archived_at is None,
                "Tým je již archivovaný.",
                reason="communication_team_archived",
            )
            entity.archived_at, entity.archived_by = utcnow(), fresh.user.id
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "communication.team_archived", entity, before)
            return TeamRead.model_validate(
                team_view(entity.model_dump(), "owner")
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "communication.team_archive", team_id, apply
        )

    return current.transaction(actor, "communication.use", action)


@router.post("/{team_id}/channels", response_model=ChannelRead, status_code=201)
def create_channel(
    team_id: UUID,
    payload: ChannelCreate,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "communication_teams", CommunicationTeam, "communication.use"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(
            team_member(current.repo, fresh, team_id)["role"] == "owner",
            "Kanály spravuje vlastník týmu.",
        )

        def apply() -> dict[str, Any]:
            authorize(
                team_member(current.repo, fresh, team_id)["role"] == "owner",
                "Kanály spravuje vlastník týmu.",
            )
            require_active_team(current.repo, team_id)
            conversation = Conversation(
                kind="group", title=payload.name, created_by=fresh.user.id
            )
            current.repo.add(conversation)
            current.repo.flush()
            for row in current.repo.rows("communication_team_members", team_id=team_id):
                if row["removed_at"] is None:
                    current.repo.add(
                        ConversationMember(
                            conversation_id=conversation.id, user_id=row["user_id"]
                        )
                    )
            channel = CommunicationChannel(
                team_id=team_id,
                conversation_id=conversation.id,
                name=payload.name,
                created_by=fresh.user.id,
            )
            current.repo.add(channel)
            current.repo.flush()
            audit(current, fresh, "communication.channel_created", channel)
            return ChannelRead.model_validate(
                channel_view(current.repo, fresh, channel.model_dump())
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "communication.channel_create", team_id, apply
        )

    return current.transaction(actor, "communication.use", action)


@router.get("/{team_id}/channels", response_model=list[ChannelRead])
def list_channels(
    team_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session, "communication_teams", CommunicationTeam, "communication.use"
    )

    def read(fresh: AccessContext) -> list[ChannelRead]:
        team_member(current.repo, fresh, team_id)
        channels = current.repo.table("communication_channels")
        members = current.repo.table("conversation_members")
        rows = current.repo.db.execute(
            select(channels)
            .join(
                members,
                and_(
                    members.c.conversation_id == channels.c.conversation_id,
                    members.c.user_id == fresh.user.id,
                    members.c.removed_at.is_(None),
                ),
            )
            .where(channels.c.team_id == team_id)
            .order_by(channels.c.name, channels.c.id)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [
            ChannelRead.model_validate(channel_view(current.repo, fresh, dict(row)))
            for row in rows
        ]

    return current.transaction(actor, "communication.use", read)


@router.get(
    "/{team_id}/channels/{channel_id}/permissions",
    response_model=list[ChannelMemberCapabilities],
)
def list_channel_permissions(
    team_id: UUID,
    channel_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session, "communication_teams", CommunicationTeam, "communication.use"
    )

    def read(fresh: AccessContext) -> list[ChannelMemberCapabilities]:
        authorize(
            team_member(current.repo, fresh, team_id)["role"] == "owner",
            "Oprávnění kanálu spravuje vlastník týmu.",
        )
        channel = current.repo.one("communication_channels", id=channel_id)
        require(channel["team_id"] == team_id, "Kanál nepatří k týmu.")
        writable = (
            current.repo.one("communication_teams", id=team_id)["archived_at"] is None
        )
        members = current.repo.table("communication_team_members")
        rows = list(
            current.repo.db.execute(
                select(members)
                .where(members.c.team_id == team_id, members.c.removed_at.is_(None))
                .order_by(members.c.joined_at, members.c.user_id)
                .offset(offset)
                .limit(limit)
            ).mappings()
        )
        permissions = {
            row["user_id"]: row
            for row in current.repo.rows(
                "communication_channel_permissions", channel_id=channel_id
            )
        }
        return [
            ChannelMemberCapabilities(
                user_id=row["user_id"],
                role=row["role"],
                can_read=permissions[row["user_id"]]["can_read"]
                if row["user_id"] in permissions
                else True,
                can_write=writable
                and (
                    permissions[row["user_id"]]["can_write"]
                    if row["user_id"] in permissions
                    else True
                ),
                can_moderate=writable
                and (
                    row["role"] == "owner"
                    or bool(permissions.get(row["user_id"], {}).get("can_moderate"))
                ),
            )
            for row in rows
        ]

    return current.transaction(actor, "communication.use", read)


@router.post(
    "/{team_id}/channels/{channel_id}/permissions", response_model=ChannelPermissionRead
)
def set_channel_permission(
    team_id: UUID,
    channel_id: UUID,
    payload: SetChannelPermission,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "communication_teams", CommunicationTeam, "communication.use"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(
            team_member(current.repo, fresh, team_id)["role"] == "owner",
            "Oprávnění kanálu spravuje vlastník týmu.",
        )

        def apply() -> dict[str, Any]:
            from bod_core.users.models import utcnow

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
                payload.can_read or not (payload.can_write or payload.can_moderate),
                "Zápis i moderování vyžadují právo číst.",
                reason="communication_channel_permissions_invalid",
            )
            cid = channel["conversation_id"]
            memberships = current.repo.rows(
                "conversation_members", conversation_id=cid, user_id=payload.user_id
            )
            was_active = bool(memberships and memberships[0]["removed_at"] is None)
            require(
                not payload.can_read or was_active or payload.history_access == "all",
                "Přístup ke kanálu vyžaduje potvrzení celé historie.",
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
            entity.updated_by, entity.updated_at = fresh.user.id, now
            current.repo.add(entity)
            if memberships or payload.can_read:
                member_row = (
                    current.repo.entity(
                        ConversationMember,
                        {"conversation_id": cid, "user_id": payload.user_id},
                    )
                    if memberships
                    else ConversationMember(
                        conversation_id=cid, user_id=payload.user_id
                    )
                )
                member_row.removed_at = None if payload.can_read else now
                if payload.can_read and not was_active:
                    member_row.joined_at = now
                current.repo.add(member_row)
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

        return execute(
            current.repo,
            fresh,
            payload,
            "communication.channel_permission",
            channel_id,
            apply,
        )

    return current.transaction(actor, "communication.use", action)


class TeamMemberRead(DomainRead):
    user_id: UUID
    name: str
    role: Literal["owner", "member"]
    joined_at: datetime


class ChangeTeamMember(IdempotentCommand):
    user_id: UUID
    active: bool
    history_access: Literal["all"] | None = Field(
        default=None,
        description="Při přidání potvrzuje přístup k celé dosavadní historii kanálů.",
    )


class TeamMembershipResult(DomainRead):
    user_id: UUID
    active: bool
    history_access: Literal["all"] | None


class TeamSyncPreview(DomainRead):
    team_id: UUID
    on_date: date
    add_user_ids: list[UUID]
    remove_user_ids: list[UUID]
    preserved_manual_user_ids: list[UUID]
    inactive_student_ids: list[UUID]
    legacy_member_candidates: list[UUID]
    legacy_candidates_to_remove: list[UUID]
    channel_count: int
    history_access: Literal["all"] = "all"
    preview_revision: str
    can_apply: bool


class TeamSyncCommand(IdempotentCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset({"adopt_user_ids"})
    on_date: date
    expected_preview_revision: str = Field(pattern=r"^[0-9a-f]{64}$")
    history_access: Literal["all"]
    adopt_user_ids: list[UUID] = Field(default_factory=list, max_length=100)


def calculate_team_sync(
    repo: DomainRepository, actor: AccessContext, team_id: UUID, on_date: date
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
    roster = group_students(repo, team["group_id"], on_date)
    accounts = {row["id"]: row for row in repo.rows("users") if row["id"] in roster}
    active_roster = {
        identity
        for identity in roster
        if identity in accounts and accounts[identity]["is_active"]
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
        if row["membership_source"] == "manual"
    }
    inactive = roster - active_roster
    original_roster = group_students(repo, team["group_id"], team["context_date"])
    candidates = (manual & original_roster) - {actor.user.id}
    channels = repo.rows("communication_channels", team_id=team_id)
    channel_permissions = [
        row
        for channel in channels
        for row in repo.rows(
            "communication_channel_permissions", channel_id=channel["id"]
        )
    ]
    channel_members = [
        row
        for channel in channels
        for row in repo.rows(
            "conversation_members", conversation_id=channel["conversation_id"]
        )
    ]
    revision = digest(
        {
            "team": team,
            "on_date": on_date,
            "members": sorted(members, key=lambda row: str(row["user_id"])),
            "roster": sorted(roster, key=str),
            "active_roster": sorted(active_roster, key=str),
            "original_roster": sorted(original_roster, key=str),
            "channels": sorted((row["id"] for row in channels), key=str),
            "channel_permissions": sorted(
                channel_permissions,
                key=lambda row: (str(row["channel_id"]), str(row["user_id"])),
            ),
            "channel_members": sorted(
                channel_members,
                key=lambda row: (str(row["conversation_id"]), str(row["user_id"])),
            ),
        }
    )
    return TeamSyncPreview(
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
        can_apply=len(active) - len(removals) + len(additions) <= 101,
    )


@router.get("/{team_id}/sync-preview", response_model=TeamSyncPreview)
def team_sync_preview(
    team_id: UUID, on_date: date, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "communication_teams", CommunicationTeam, "communication.use"
    )
    return current.transaction(
        actor,
        "communication.use",
        lambda fresh: calculate_team_sync(current.repo, fresh, team_id, on_date),
    )


@router.post("/{team_id}/sync", response_model=TeamSyncPreview)
def sync_team(
    team_id: UUID,
    payload: TeamSyncCommand,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "communication_teams", CommunicationTeam, "communication.use"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        calculate_team_sync(current.repo, fresh, team_id, payload.on_date)

        def apply() -> dict[str, Any]:
            from bod_core.operations.service import reject
            from bod_core.users.models import utcnow

            preview = calculate_team_sync(current.repo, fresh, team_id, payload.on_date)
            if preview.preview_revision != payload.expected_preview_revision:
                reject("stale_preview", "Členství nebo podklady výuky se změnily.")
            require(
                preview.can_apply,
                "Tým by překročil limit členů.",
                reason="communication_team_member_limit",
            )
            requested_adoptions = set(payload.adopt_user_ids)
            require(
                len(requested_adoptions) == len(payload.adopt_user_ids)
                and requested_adoptions <= set(preview.legacy_member_candidates),
                "Převzít lze pouze nabídnuté členy původní výuky.",
                reason="communication_team_adoption_invalid",
            )
            for identity in requested_adoptions:
                entity = current.repo.entity(
                    CommunicationTeamMember, {"team_id": team_id, "user_id": identity}
                )
                adoption_before = entity.model_dump(mode="json")
                entity.membership_source = "teaching"
                current.repo.add(entity)
                current.repo.flush()
                audit(
                    current,
                    fresh,
                    "communication.team_membership_adopted",
                    entity,
                    adoption_before,
                )
            now = utcnow()
            channels = current.repo.rows("communication_channels", team_id=team_id)
            for identity, adding in [(i, True) for i in preview.add_user_ids] + [
                (i, False)
                for i in sorted(
                    set(preview.remove_user_ids)
                    | (requested_adoptions & set(preview.legacy_candidates_to_remove)),
                    key=str,
                )
            ]:
                existing = current.repo.rows(
                    "communication_team_members", team_id=team_id, user_id=identity
                )
                entity = (
                    current.repo.entity(
                        CommunicationTeamMember,
                        {"team_id": team_id, "user_id": identity},
                    )
                    if existing
                    else CommunicationTeamMember(team_id=team_id, user_id=identity)
                )
                before = entity.model_dump(mode="json") if existing else None
                entity.membership_source = "teaching"
                entity.removed_at = None if adding else now
                if adding:
                    entity.joined_at = now
                current.repo.add(entity)
                for channel in channels:
                    cid = channel["conversation_id"]
                    channel_active = adding and channel_read_allowed(
                        current.repo, channel["id"], identity
                    )
                    rows = current.repo.rows(
                        "conversation_members", conversation_id=cid, user_id=identity
                    )
                    if not rows and not channel_active:
                        continue
                    channel_member = (
                        current.repo.entity(
                            ConversationMember,
                            {"conversation_id": cid, "user_id": identity},
                        )
                        if rows
                        else ConversationMember(conversation_id=cid, user_id=identity)
                    )
                    channel_member.removed_at = None if channel_active else now
                    if channel_active:
                        channel_member.joined_at = now
                    current.repo.add(channel_member)
                    if not rows or (rows[0]["removed_at"] is None) != channel_active:
                        current.repo.add(
                            CommunicationChange(
                                conversation_id=cid,
                                event_type="membership_added"
                                if channel_active
                                else "membership_removed",
                                actor_id=fresh.user.id,
                                target_user_id=identity,
                            )
                        )
                current.repo.flush()
                audit(
                    current,
                    fresh,
                    "communication.team_membership_synced",
                    entity,
                    before,
                )
            return preview.model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "communication.team_sync", team_id, apply
        )

    return current.transaction(actor, "communication.use", action)


@router.get("/{team_id}/members", response_model=list[TeamMemberRead])
def list_team_members(
    team_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    current = service(
        session, "communication_teams", CommunicationTeam, "communication.use"
    )

    def read(fresh: AccessContext) -> list[TeamMemberRead]:
        team_member(current.repo, fresh, team_id)
        members = current.repo.table("communication_team_members")
        users = current.repo.table("users")
        rows = current.repo.db.execute(
            select(
                members.c.user_id,
                members.c.role,
                members.c.joined_at,
                users.c.display_name,
                users.c.first_name,
                users.c.last_name,
                users.c.username,
            )
            .join(users, users.c.id == members.c.user_id)
            .where(members.c.team_id == team_id, members.c.removed_at.is_(None))
            .order_by(members.c.joined_at, members.c.user_id)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [
            TeamMemberRead(
                user_id=row["user_id"],
                name=row["display_name"]
                or " ".join(
                    part for part in (row["first_name"], row["last_name"]) if part
                )
                or row["username"],
                role=row["role"],
                joined_at=row["joined_at"],
            )
            for row in rows
        ]

    return current.transaction(actor, "communication.use", read)


@router.post("/{team_id}/members", response_model=TeamMembershipResult)
def change_team_member(
    team_id: UUID,
    payload: ChangeTeamMember,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "communication_teams", CommunicationTeam, "communication.use"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(
            team_member(current.repo, fresh, team_id)["role"] == "owner",
            "Členy spravuje vlastník týmu.",
        )

        def apply() -> dict[str, Any]:
            from bod_core.users.models import utcnow

            require_active_team(current.repo, team_id)
            require(
                not payload.active or payload.history_access == "all",
                "Přidání člena vyžaduje potvrzení přístupu k celé historii kanálů.",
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
            for channel in current.repo.rows("communication_channels", team_id=team_id):
                conversation_id = channel["conversation_id"]
                channel_active = payload.active and channel_read_allowed(
                    current.repo, channel["id"], payload.user_id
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
                if (
                    channel_active
                    and membership
                    and channel_member.removed_at is not None
                ):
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
            audit(
                current, fresh, "communication.team_membership_changed", entity, before
            )
            return TeamMembershipResult(
                user_id=payload.user_id,
                active=payload.active,
                history_access="all" if payload.active else None,
            ).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "communication.team_membership",
            team_id,
            apply,
        )

    return current.transaction(actor, "communication.use", action)
