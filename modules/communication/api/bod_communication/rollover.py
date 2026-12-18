from typing import Any
from uuid import UUID, uuid5

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import authorize, require
from bod_core.domain.workflows import audit, service
from bod_core.operations.service import digest

from .models import (
    CommunicationChannel,
    CommunicationTeam,
    CommunicationTeamMember,
    Conversation,
    ConversationMember,
)
from .teams import team_member


def inputs(repo: DomainRepository, ids: list[UUID]) -> list[Any]:
    return [
        [
            repo.one("communication_teams", id=identity),
            sorted(repo.rows("communication_channels", team_id=identity), key=digest),
            sorted(
                repo.rows("communication_team_members", team_id=identity), key=digest
            ),
        ]
        for identity in ids
    ]


def copy_teams(
    repo: DomainRepository,
    actor: AccessContext,
    ids: list[UUID],
    source: dict[str, Any],
    target: dict[str, Any],
    group_map: dict[UUID, list[UUID]],
    operation_id: UUID,
) -> list[UUID]:
    current = service(
        repo.db, "communication_teams", CommunicationTeam, "communication.use"
    )
    current.access.require(actor, "communication.use")
    results = []
    for identity in ids:
        team = repo.one("communication_teams", id=identity)
        authorize(
            team_member(repo, actor, identity)["role"] == "owner",
            "Strukturu týmu přenáší vlastník.",
        )
        require(
            team["kind"] == "teaching"
            and team["school_year_id"] == source["id"]
            and team["group_id"] in group_map,
            "Vyberte tým navazující výuky.",
            reason="rollover_team_invalid",
        )
        for group_id in group_map[team["group_id"]]:
            require(
                bool(
                    repo.rows(
                        "teaching_assignments",
                        group_id=group_id,
                        subject_id=team["subject_id"],
                    )
                ),
                "Týmu chybí cílová výuka.",
                reason="rollover_team_assignment_missing",
            )
            uid = uuid5(operation_id, f"team:{identity}:{group_id}")
            created = CommunicationTeam(
                id=uid,
                kind="teaching",
                school_year_id=target["id"],
                group_id=group_id,
                subject_id=team["subject_id"],
                context_date=target["starts_on"],
                name=team["name"],
                created_by=actor.user.id,
            )
            repo.add(created)
            repo.flush()
            repo.add(
                CommunicationTeamMember(
                    team_id=uid, user_id=actor.user.id, role="owner"
                )
            )
            for channel in repo.rows("communication_channels", team_id=identity):
                if channel["archived_at"]:
                    continue
                conversation = Conversation(
                    created_by=actor.user.id, title=channel["name"]
                )
                repo.add(conversation)
                repo.flush()
                repo.add(
                    CommunicationChannel(
                        team_id=uid,
                        conversation_id=conversation.id,
                        name=channel["name"],
                        mode=channel["mode"],
                        position=channel["position"],
                        created_by=actor.user.id,
                    )
                )
                repo.add(
                    ConversationMember(
                        conversation_id=conversation.id, user_id=actor.user.id
                    )
                )
            repo.flush()
            audit(current, actor, "communication.team_created", created)
            results.append(uid)
    return results
