import base64
from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import authorize, require
from bod_core.domain.workflows import check_revision, record_revision, service
from bod_core.exceptions import NotFoundException
from bod_core.operations.service import execute
from bod_core.users.avatar_storage import normalize_avatar
from fastapi import Response

from ..identity import ChannelIdentity, TeamIdentity, storage
from ..models import (
    CommunicationChange,
    CommunicationChannel,
    CommunicationTeam,
    Conversation,
)
from ..teams import (
    ChannelRead,
    TeamRead,
    channel_view,
    require_active_team,
    team_member,
    team_view,
)

router = domain_router("/communication/teams", "communication")


@router.get(
    "/{team_id}/avatar/{key}",
    response_class=Response,
    responses={200: {"content": {"image/webp": {}}}},
)
def read_avatar(
    team_id: UUID, key: str, actor: CurrentContextDep, session: SessionDep
) -> Response:
    current = service(
        session, "communication_teams", CommunicationTeam, "communication.use"
    )

    def read(fresh: AccessContext) -> Response:
        team_member(current.repo, fresh, team_id)
        if current.repo.one("communication_teams", id=team_id)["avatar_key"] != key:
            raise NotFoundException("Obrázek týmu není dostupný.")
        return Response(
            storage().read(key),
            media_type="image/webp",
            headers={
                "Cache-Control": "private, no-store",
                "X-Content-Type-Options": "nosniff",
            },
        )

    return current.transaction(actor, "communication.use", read)


@router.put("/{team_id}/identity", response_model=TeamRead)
def update_team(
    team_id: UUID, payload: TeamIdentity, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "communication_teams", CommunicationTeam, "communication.use"
    )
    repo = current.repo
    images = storage()
    uploaded = None
    obsolete = None

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(
            team_member(repo, fresh, team_id)["role"] == "owner",
            "Tým spravuje vlastník.",
        )

        def apply() -> dict[str, Any]:
            nonlocal uploaded, obsolete
            old = require_active_team(repo, team_id)
            check_revision(payload, old)
            require(
                (payload.avatar_action == "replace") == bool(payload.image_base64),
                "Zkontrolujte obrázek týmu.",
                reason="team_avatar_payload_invalid",
            )
            team = repo.entity(CommunicationTeam, {"id": team_id})
            team.name = payload.name
            team.description = payload.description
            if payload.avatar_action != "keep":
                obsolete = team.avatar_key
                if payload.image_base64:
                    try:
                        data = base64.b64decode(payload.image_base64, validate=True)
                    except ValueError:
                        require(
                            False, "Neplatný obrázek.", reason="team_avatar_invalid"
                        )
                        raise
                    uploaded = images.write(normalize_avatar(data))
                team.avatar_key = uploaded
            repo.add(team)
            for channel in repo.rows("communication_channels", team_id=team_id):
                repo.add(
                    CommunicationChange(
                        conversation_id=channel["conversation_id"],
                        event_type="identity_changed",
                        actor_id=fresh.user.id,
                    )
                )
            repo.flush()
            current.access.repo.audit(
                fresh,
                "communication.team_identity_changed",
                "communication_teams",
                str(team_id),
                before={"revision": record_revision(old)},
                after={"revision": record_revision(team.model_dump())},
            )
            return TeamRead.model_validate(
                team_view(team.model_dump(), "owner")
            ).model_dump(mode="json")

        return execute(
            repo, fresh, payload, "communication.team_identity", team_id, apply
        )

    try:
        result = current.transaction(actor, "communication.use", action)
    except Exception:
        images.delete(uploaded)
        raise
    images.delete(obsolete)
    return result


@router.put("/{team_id}/channels/{channel_id}/identity", response_model=ChannelRead)
def update_channel(
    team_id: UUID,
    channel_id: UUID,
    payload: ChannelIdentity,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "communication_teams", CommunicationTeam, "communication.use"
    )
    repo = current.repo

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(
            team_member(repo, fresh, team_id)["role"] == "owner",
            "Kanál spravuje vlastník.",
        )
        channel = repo.entity(CommunicationChannel, {"id": channel_id})
        authorize(channel.team_id == team_id, "Kanál není dostupný.")

        def apply() -> dict[str, Any]:
            require_active_team(repo, team_id)
            check_revision(payload, channel.model_dump())
            from bod_core.users.models import utcnow

            if payload.position is not None:
                channel.position = payload.position
            if payload.archived is not None:
                channel.archived_at = (
                    (channel.archived_at or utcnow()) if payload.archived else None
                )
            channel.name = payload.name
            channel.description = payload.description
            conversation = repo.entity(Conversation, {"id": channel.conversation_id})
            conversation.title = payload.name
            repo.add(channel)
            repo.add(conversation)
            repo.add(
                CommunicationChange(
                    conversation_id=channel.conversation_id,
                    event_type="identity_changed",
                    actor_id=fresh.user.id,
                )
            )
            repo.flush()
            current.access.repo.audit(
                fresh,
                "communication.channel_identity_changed",
                "communication_channels",
                str(channel_id),
                after={"revision": record_revision(channel.model_dump())},
            )
            return ChannelRead.model_validate(
                channel_view(repo, fresh, channel.model_dump())
            ).model_dump(mode="json")

        return execute(
            repo, fresh, payload, "communication.channel_identity", channel_id, apply
        )

    return current.transaction(actor, "communication.use", action)
