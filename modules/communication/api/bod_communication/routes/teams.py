from datetime import date
from typing import Any, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import authorize, require
from bod_core.domain.workflows import audit, check_revision, service
from bod_core.operations.schemas import RevisionCommand
from bod_core.operations.service import execute
from bod_core.people.cards import account_card
from bod_core.people.repository import account_ids
from bod_school.audiences import teaches_group
from bod_school.repository import group_students
from fastapi import Query
from sqlalchemy import and_, func, select
from sqlmodel import Session

from ..history import admit
from ..models import (
    CommunicationChange,
    CommunicationChannel,
    CommunicationChannelPermission,
    CommunicationTeam,
    CommunicationTeamMember,
    Conversation,
    ConversationMember,
)
from ..notifications import team_invitation
from ..teams import (
    ChangeTeamMember,
    ChannelCreate,
    ChannelMemberCapabilities,
    ChannelPermissionRead,
    ChannelRead,
    ChannelSnapshot,
    OwnershipChange,
    OwnershipImpact,
    PermissionConfirmation,
    PermissionPlan,
    PermissionSelection,
    SetChannelPermission,
    TeachingTeamPreview,
    TeachingTeamPreviewStudent,
    TeamCreate,
    TeamEvent,
    TeamMemberRead,
    TeamMembershipResult,
    TeamRead,
    TeamSyncCommand,
    TeamSyncPreview,
    apply_change_team_member,
    apply_channel_rule,
    calculate_team_sync,
    channel_admission,
    channel_view,
    owner_options,
    permission_batch,
    require_active_team,
    teaching_revision,
    team_member,
    team_view,
    uncovered_teams,
)

router = domain_router("/communication/teams", "communication teams")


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
        people = group_students(current.repo, group_id, context_date)
        users = current.repo.table("users")
        persons = current.repo.table("persons")
        rows = current.repo.db.execute(
            select(
                users.c.id,
                func.coalesce(persons.c.display_name, users.c.display_name).label(
                    "display_name"
                ),
                func.coalesce(persons.c.first_name, users.c.first_name).label(
                    "first_name"
                ),
                func.coalesce(persons.c.last_name, users.c.last_name).label(
                    "last_name"
                ),
                users.c.avatar_url,
                users.c.is_active,
                users.c.activation_pending,
            )
            .join(persons, persons.c.id == users.c.person_id)
            .where(users.c.person_id.in_(people))
        ).mappings()
        students = [
            TeachingTeamPreviewStudent(
                user_id=row["id"],
                **account_card(
                    row, fresh.user.id, show_avatar="users.manage" in fresh.permissions
                ),
                account_active=row["is_active"],
                activation_pending=row["activation_pending"],
                suggested=row["is_active"]
                and not row["activation_pending"]
                and row["id"] != fresh.user.id,
            )
            for row in rows
        ]
        students.sort(
            key=lambda student: (student.name.casefold(), str(student.user_id))
        )
        member_count = sum(student.suggested for student in students)
        revision = teaching_revision(
            current.repo,
            fresh,
            school_year_id,
            group_id,
            subject_id,
            context_date,
            people,
        )
        return TeachingTeamPreview(
            without_account_count=len(people) - len(students),
            pending_activation_count=sum(
                student.activation_pending for student in students
            ),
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
            selection_required=member_count > 500,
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
                people = group_students(
                    current.repo, payload.group_id, payload.context_date
                )
                teaching_students = account_ids(current.repo, people)
                if payload.expected_preview_revision != teaching_revision(
                    current.repo,
                    fresh,
                    payload.school_year_id,
                    payload.group_id,
                    payload.subject_id,
                    payload.context_date,
                    people,
                ):
                    from bod_core.operations.service import reject

                    reject("stale_preview", "Obnovte náhled výuky.")
                require(
                    set(payload.member_ids) <= teaching_students
                    and not teaching_students.intersection(payload.manual_user_ids),
                    "Pozvání mimo výuku označte samostatně.",
                    reason="communication_team_manual_required",
                )
            else:
                require(
                    not payload.manual_user_ids
                    and payload.expected_preview_revision is None,
                    "Projekt nepoužívá náhled výuky.",
                    reason="communication_team_context_invalid",
                )
                require(
                    payload.group_id is None
                    and payload.subject_id is None
                    and payload.context_date is None,
                    "Projektový tým nemá výukový kontext.",
                    reason="communication_team_context_invalid",
                )
                if payload.school_year_id is not None:
                    current.repo.one("school_years", id=payload.school_year_id)
            identities = (
                set(payload.member_ids) | set(payload.manual_user_ids) | {fresh.user.id}
            )
            require(
                len(identities) <= 501
                and len(set(payload.manual_user_ids)) == len(payload.manual_user_ids),
                "Zkontrolujte počet členů.",
                reason="communication_member_limit",
            )
            for identity in identities:
                require(
                    current.repo.one("users", id=identity)["is_active"],
                    "Člen musí mít aktivní účet.",
                )
            entity = CommunicationTeam(
                **payload.model_dump(
                    exclude={
                        "command_id",
                        "member_ids",
                        "manual_user_ids",
                        "expected_preview_revision",
                    }
                ),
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
            team_invitation(
                current.repo,
                entity.id,
                identities - {fresh.user.id},
                payload.command_id,
            )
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


@router.post("/{team_id}/restore", response_model=TeamRead)
def restore_team(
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
            "Tým obnovuje vlastník.",
        )

        def apply() -> dict[str, Any]:

            entity = current.repo.entity(CommunicationTeam, {"id": team_id})
            before = entity.model_dump()
            check_revision(payload, before)
            require(
                entity.archived_at is not None,
                "Tým není archivovaný.",
                reason="communication_team_active",
            )
            entity.archived_at, entity.archived_by = None, None
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "communication.team_restored", entity, before)
            return TeamRead.model_validate(
                team_view(entity.model_dump(), "owner")
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "communication.team_restore", team_id, apply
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
            active = {
                row["user_id"]: row
                for row in current.repo.rows(
                    "communication_team_members", team_id=team_id
                )
                if row["removed_at"] is None
            }
            requested = set(payload.member_ids)
            require(
                len(requested) == len(payload.member_ids)
                and requested <= active.keys()
                and (payload.mode == "private" or not requested),
                "Neplatný výběr členů kanálu.",
                reason="communication_channel_members_invalid",
            )
            channel = CommunicationChannel(
                team_id=team_id,
                mode=payload.mode,
                conversation_id=conversation.id,
                name=payload.name,
                created_by=fresh.user.id,
            )
            current.repo.add(channel)
            current.repo.flush()
            for identity, membership in active.items():
                owner = membership["role"] == "owner"
                if (
                    payload.mode == "private"
                    and not owner
                    and identity not in requested
                ):
                    continue
                if payload.mode != "discussion":
                    current.repo.add(
                        CommunicationChannelPermission(
                            channel_id=channel.id,
                            user_id=identity,
                            updated_by=fresh.user.id,
                            can_write=owner or payload.mode == "private",
                            origin="explicit"
                            if payload.mode == "private"
                            else "channel",
                        )
                    )
                current.repo.add(
                    ConversationMember(
                        conversation_id=conversation.id, user_id=identity
                    )
                )
            current.repo.flush()
            current.repo.add(
                CommunicationChange(
                    conversation_id=conversation.id,
                    event_type="conversation_created",
                    actor_id=fresh.user.id,
                )
            )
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
            .order_by(channels.c.position, channels.c.name, channels.c.id)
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
            and channel["archived_at"] is None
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
                origin="owner"
                if row["role"] == "owner"
                else permissions[row["user_id"]]["origin"]
                if row["user_id"] in permissions
                else "channel",
                user_id=row["user_id"],
                role=row["role"],
                can_read=permissions[row["user_id"]]["can_read"]
                if row["user_id"] in permissions
                else channel["mode"] != "private",
                can_write=writable
                and (
                    permissions[row["user_id"]]["can_write"]
                    if row["user_id"] in permissions
                    else channel["mode"] == "discussion"
                ),
                can_pin=writable
                and (
                    row["role"] == "owner"
                    or bool(permissions.get(row["user_id"], {}).get("can_pin"))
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
            return apply_channel_rule(current, fresh, team_id, channel_id, payload)

        return execute(
            current.repo,
            fresh,
            payload,
            "communication.channel_permission",
            channel_id,
            apply,
        )

    return current.transaction(actor, "communication.use", action)


@router.get("/{team_id}/sync-preview", response_model=TeamSyncPreview)
def team_sync_preview(
    team_id: UUID,
    on_date: date,
    actor: CurrentContextDep,
    session: SessionDep,
    history_access: Literal["all", "since_join"] = "all",
) -> object:
    current = service(
        session, "communication_teams", CommunicationTeam, "communication.use"
    )
    return current.transaction(
        actor,
        "communication.use",
        lambda fresh: calculate_team_sync(
            current.repo, fresh, team_id, on_date, history_access
        ),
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
        states: list[ChannelSnapshot] = []
        preview = calculate_team_sync(
            current.repo,
            fresh,
            team_id,
            payload.on_date,
            payload.history_access,
            snapshots=states,
        )

        def apply() -> dict[str, Any]:
            from bod_core.operations.service import reject
            from bod_core.users.models import utcnow

            if preview.preview_revision != payload.expected_preview_revision:
                reject("stale_preview", "Členství nebo podklady výuky se změnily.")
            requested_adoptions = set(payload.adopt_user_ids)
            require(
                len(requested_adoptions) == len(payload.adopt_user_ids)
                and requested_adoptions <= set(preview.legacy_member_candidates),
                "Převzít lze pouze nabídnuté členy původní výuky.",
                reason="communication_team_adoption_invalid",
            )
            adopted_removals = requested_adoptions & set(
                preview.legacy_candidates_to_remove
            )
            preview.resulting_member_count -= len(adopted_removals)
            preview.can_apply = preview.resulting_member_count <= 501
            require(
                preview.can_apply,
                "Tým by překročil limit členů.",
                reason="communication_team_member_limit",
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
                for state in states:
                    channel = state.channel
                    cid = channel["conversation_id"]
                    channel_active = adding and channel_admission(
                        current.repo,
                        channel,
                        identity,
                        fresh,
                        entity.role,
                        state.targets,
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
                        admit(current.repo, channel_member, payload.history_access)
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
            team_invitation(
                current.repo, team_id, set(preview.add_user_ids), payload.command_id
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
        viewer = team_member(current.repo, fresh, team_id)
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
                users.c.is_active,
                users.c.avatar_url,
            )
            .join(users, users.c.id == members.c.user_id)
            .where(members.c.team_id == team_id, members.c.removed_at.is_(None))
            .order_by(members.c.joined_at, members.c.user_id)
            .offset(offset)
            .limit(limit)
        ).mappings()
        return [
            TeamMemberRead(
                **(
                    owner_options(
                        current, fresh, row["user_id"], row["role"]
                    ).model_dump()
                    if viewer["role"] == "owner"
                    else {}
                ),
                user_id=row["user_id"],
                **account_card(
                    row, fresh.user.id, show_avatar="users.manage" in fresh.permissions
                ),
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
            previous = current.repo.rows(
                "communication_team_members", team_id=team_id, user_id=payload.user_id
            )
            result = apply_change_team_member(current, fresh, team_id, payload)
            if payload.active and (
                not previous or previous[0]["removed_at"] is not None
            ):
                team_invitation(
                    current.repo, team_id, {payload.user_id}, payload.command_id
                )
            return result

        return execute(
            current.repo,
            fresh,
            payload,
            "communication.team_membership",
            team_id,
            apply,
        )

    return current.transaction(actor, "communication.use", action)


@router.post(
    "/{team_id}/channels/{channel_id}/permissions/preview",
    response_model=PermissionPlan,
)
def preview_rules(
    team_id: UUID,
    channel_id: UUID,
    payload: PermissionSelection,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return permission_batch(team_id, channel_id, payload, actor, session)


@router.post(
    "/{team_id}/channels/{channel_id}/permissions/confirm",
    response_model=PermissionPlan,
)
def confirm_rules(
    team_id: UUID,
    channel_id: UUID,
    payload: PermissionConfirmation,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return permission_batch(
        team_id, channel_id, payload.selection, actor, session, payload
    )


@router.post("/{team_id}/ownership", response_model=TeamRead)
def ownership(
    team_id: UUID,
    payload: OwnershipChange,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return change_owner(team_id, payload, actor, session, None)


@router.get("/ownership-impact/{user_id}", response_model=list[OwnershipImpact])
def ownership_impact(
    user_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "communication_teams", CommunicationTeam, "communication.manage"
    )

    def read(fresh: AccessContext) -> list[OwnershipImpact]:
        result = []
        for identity in sorted(uncovered_teams(current.repo, {user_id})):
            team = current.repo.one("communication_teams", id=identity)
            candidates = [
                m["user_id"]
                for m in current.repo.rows(
                    "communication_team_members", team_id=identity
                )
                if m["user_id"] != user_id
                and m["removed_at"] is None
                and "transfer"
                in owner_options(
                    current, fresh, m["user_id"], m["role"]
                ).allowed_owner_actions
            ]
            result.append(
                OwnershipImpact(
                    team_id=identity,
                    name=team["name"],
                    revision=team_view(team, "owner")["revision"],
                    candidates=candidates,
                )
            )
        return result

    return current.transaction(actor, "communication.manage", read)


@router.post("/{team_id}/succession/{user_id}", response_model=dict[str, UUID])
def succession(
    team_id: UUID,
    user_id: UUID,
    payload: OwnershipChange,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    return change_owner(team_id, payload, actor, session, user_id)


def change_owner(
    team_id: UUID,
    payload: OwnershipChange,
    actor: AccessContext,
    session: Session,
    departing: UUID | None,
) -> object:
    permission = "communication.manage" if departing else "communication.use"
    current = service(session, "communication_teams", CommunicationTeam, permission)
    repo = current.repo

    def action(fresh: AccessContext) -> dict[str, Any]:
        previous_id = departing or fresh.user.id
        if not departing:
            team_member(repo, fresh, team_id)

        def apply() -> dict[str, Any]:
            if departing:
                require(
                    payload.operation == "transfer"
                    and payload.history_access == "since_join"
                    and payload.user_id != departing
                    and team_id in uncovered_teams(repo, {departing}),
                    "Předání není dostupné.",
                    reason="communication_succession_invalid",
                )
            else:
                authorize(
                    team_member(repo, fresh, team_id)["role"] == "owner",
                    "Vlastnictví předává vlastník týmu.",
                )
            team = repo.entity(CommunicationTeam, {"id": team_id})
            check_revision(payload, team.model_dump())
            uid = payload.user_id
            target_key = {"team_id": team_id, "user_id": uid}
            target = repo.db.get(CommunicationTeamMember, target_key)
            new_member = target is None
            if target is None:
                require(
                    departing is not None,
                    "Vyberte člena týmu.",
                    reason="communication_owner_unavailable",
                )
                target = CommunicationTeamMember(team_id=team_id, user_id=uid)
            options = owner_options(current, fresh, uid, target.role)
            require(
                target.removed_at is None
                and payload.operation in options.allowed_owner_actions,
                "Vyberte dostupného vlastníka.",
                reason=options.owner_action_reason or "communication_owner_unavailable",
            )
            transfer = payload.operation == "transfer"
            previous = repo.entity(
                CommunicationTeamMember, {"team_id": team_id, "user_id": previous_id}
            )
            before = None if new_member else target.model_dump(mode="json")
            target.role = "owner"
            target.membership_source = "manual"
            team.ownership_version += 1
            repo.add(team)
            repo.add(target)
            audit(current, fresh, "communication.team_owner_added", target, before)
            if transfer:
                before = previous.model_dump(mode="json")
                previous.role = "member"
                if departing:
                    from bod_core.users.models import utcnow

                    previous.removed_at = utcnow()
                repo.add(previous)
                audit(
                    current,
                    fresh,
                    "communication.team_owner_transferred",
                    previous,
                    before,
                )
            repo.flush()
            for channel in repo.rows("communication_channels", team_id=team_id):
                cid = channel["conversation_id"]
                for identity in [uid, previous_id] if transfer else [uid]:
                    key = {"channel_id": channel["id"], "user_id": identity}
                    rule = repo.db.get(
                        CommunicationChannelPermission, key
                    ) or CommunicationChannelPermission(**key, updated_by=fresh.user.id)
                    rule.can_read = identity == uid or (
                        not departing and channel["mode"] != "private"
                    )
                    rule.can_write = identity == uid or (
                        not departing and channel["mode"] == "discussion"
                    )
                    rule.can_moderate = False
                    rule.can_pin = False
                    rule.updated_by = fresh.user.id
                    from bod_core.users.models import utcnow

                    rule.updated_at = utcnow()
                    repo.add(rule)
                    member_key = {"conversation_id": cid, "user_id": identity}
                    existing = repo.db.get(ConversationMember, member_key)
                    row = existing or ConversationMember(**member_key)
                    if rule.can_read and (not existing or row.removed_at):
                        row.joined_at = utcnow()
                        admit(repo, row, payload.history_access)
                    row.removed_at = None if rule.can_read else utcnow()
                    repo.add(row)
                    repo.add(
                        CommunicationChange(
                            conversation_id=cid,
                            event_type="permissions_changed"
                            if rule.can_read
                            else "membership_removed",
                            actor_id=fresh.user.id,
                            target_user_id=identity,
                            private_to=identity,
                        )
                    )
            repo.flush()
            return TeamRead.model_validate(
                team_view(team.model_dump(), previous.role)
            ).model_dump(mode="json")

        if departing:
            execute(
                repo,
                fresh,
                payload,
                "communication.succession",
                [team_id, departing],
                apply,
            )
            return {"team_id": team_id, "user_id": payload.user_id}
        execute(repo, fresh, payload, "communication.ownership", team_id, apply)
        return TeamRead.model_validate(
            team_view(
                repo.one("communication_teams", id=team_id),
                team_member(repo, fresh, team_id)["role"],
            )
        ).model_dump(mode="json")

    return current.transaction(actor, permission, action)


@router.get("/{team_id}/history", response_model=list[TeamEvent])
def team_history(
    team_id: UUID,
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    from sqlalchemy import or_

    current = service(
        session, "communication_teams", CommunicationTeam, "communication.use"
    )
    repo = current.repo

    def read(fresh: AccessContext) -> list[TeamEvent]:
        authorize(
            team_member(repo, fresh, team_id)["role"] == "owner",
            "Historii spravuje vlastník týmu.",
        )
        events = repo.table("audit_events")
        channels = [
            str(c["id"]) for c in repo.rows("communication_channels", team_id=team_id)
        ]
        query = (
            select(events)
            .where(
                or_(
                    and_(
                        events.c.entity_type == "communication_team_members",
                        events.c.after_data["team_id"].as_string() == str(team_id),
                    ),
                    and_(
                        events.c.entity_type == "communication_channel_permissions",
                        events.c.after_data["channel_id"].as_string().in_(channels),
                    ),
                )
            )
            .order_by(events.c.created_at.desc(), events.c.id)
            .offset(offset)
            .limit(limit)
        )
        rows = repo.db.execute(query).mappings().all()

        def label(value: Any) -> str | None:
            if not value:
                return None
            uid = UUID(str(value))
            accounts = repo.rows("users", id=uid)
            return (
                account_card(accounts[0], fresh.user.id, show_avatar=False)[
                    "display_label"
                ]
                if accounts
                else "@u" + uid.hex[:12]
            )

        def change(before: dict[str, Any] | None, after: dict[str, Any]) -> str:
            if after.get("removed_at") or after.get("can_read") is False:
                return "removed"
            if (
                not before
                or before.get("removed_at")
                or before.get("can_read") is False
            ):
                return "added"
            return "changed"

        return [
            TeamEvent.model_validate(
                dict(
                    id=row["id"],
                    actor_label=label(row["actor_user_id"]),
                    target_label=label(row["after_data"].get("user_id")),
                    change=change(row["before_data"], row["after_data"]),
                )
                | {k: row[k] for k in ("event_code", "actor_user_id", "created_at")}
                | {
                    k: row["after_data"].get(k)
                    for k in (
                        "user_id",
                        "channel_id",
                        "role",
                        "can_read",
                        "can_write",
                        "can_moderate",
                        "can_pin",
                    )
                }
            )
            for row in rows
        ]

    return current.transaction(actor, "communication.use", read)
