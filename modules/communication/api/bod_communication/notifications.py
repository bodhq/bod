from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository

from .history import visible


def event_types() -> set[str]:
    return {
        "communication.mentioned",
        "communication.direct",
        "communication.thread_reply",
        "communication.announcement",
        "communication.team_invited",
    }


def authorize(
    repo: DomainRepository, actor: AccessContext, event: dict[str, Any]
) -> bool | None:
    if event["event_type"] not in event_types():
        return None
    if event["event_type"] == "communication.team_invited":
        rows = repo.rows(
            "communication_team_members",
            team_id=UUID(event["source_id"]),
            user_id=actor.user.id,
        )
        return bool(
            "communication.use" in actor.permissions
            and rows
            and rows[0]["removed_at"] is None
        )
    if (
        "communication.use" not in actor.permissions
        or event["source_type"] != "messages"
    ):
        return False
    rows = repo.rows("messages", id=UUID(event["source_id"]))
    if (
        not rows
        or rows[0]["deleted_at"] is not None
        or not visible(repo, actor.user.id, rows[0]["id"])
    ):
        return False
    if (
        event["event_type"] == "communication.mentioned"
        and not rows[0]["mention_all"]
        and str(actor.user.id) not in rows[0]["mention_user_ids"]
    ):
        return False
    cid = rows[0]["conversation_id"]
    preferences = repo.rows(
        "conversation_reads", conversation_id=cid, user_id=actor.user.id
    )
    if preferences and preferences[0]["muted"]:
        return False
    if rows[0]["thread_root_id"]:
        threads = repo.rows(
            "communication_thread_preferences",
            root_id=rows[0]["thread_root_id"],
            user_id=actor.user.id,
        )
        if threads and threads[0]["muted"]:
            return False
        if event["event_type"] == "communication.thread_reply" and not (
            threads and threads[0]["following"]
        ):
            return False
    memberships = repo.rows(
        "conversation_members",
        conversation_id=rows[0]["conversation_id"],
        user_id=actor.user.id,
    )
    return bool(memberships and memberships[0]["removed_at"] is None)


def message_notifications(
    repo: DomainRepository, message: dict[str, Any], mentioned: set[UUID]
) -> None:
    from bod_core.notifications.service import emit

    cid = message["conversation_id"]
    audience = {
        r["user_id"]
        for r in repo.rows("conversation_members", conversation_id=cid)
        if r["removed_at"] is None
    }
    audience.discard(message["sent_by"])
    audience -= {
        r["user_id"]
        for r in repo.rows("conversation_reads", conversation_id=cid)
        if r["muted"]
    }
    following = set()
    if message["thread_root_id"]:
        preferences = repo.rows(
            "communication_thread_preferences", root_id=message["thread_root_id"]
        )
        audience -= {r["user_id"] for r in preferences if r["muted"]}
        following = {r["user_id"] for r in preferences if r["following"]}
    direct = repo.one("conversations", id=cid)["kind"] == "direct"
    channels = repo.rows("communication_channels", conversation_id=cid)
    announcement = (
        channels
        and channels[0]["mode"] == "announcement"
        and not message["thread_root_id"]
    )
    for kind, targets in (
        ("mentioned", mentioned),
        ("direct", audience if direct else set()),
        ("announcement", audience if announcement else set()),
        ("thread_reply", following),
    ):
        recipients = audience & targets
        if recipients:
            emit(
                repo,
                key=f"communication:{kind}:{message['id']}",
                event_type=f"communication.{kind}",
                source_type="messages",
                source_id=str(message["id"]),
                parameters={
                    "message_id": str(message["id"]),
                    "conversation_id": str(cid),
                },
                recipients=recipients,
            )
            audience -= recipients


def team_invitation(
    repo: DomainRepository, team_id: UUID, recipients: set[UUID], command_id: UUID
) -> None:
    from bod_core.notifications.service import emit

    if recipients:
        emit(
            repo,
            key=f"communication:invite:{team_id}:{command_id}",
            event_type="communication.team_invited",
            source_type="communication_teams",
            source_id=str(team_id),
            parameters={"team_id": str(team_id)},
            recipients=recipients,
        )
