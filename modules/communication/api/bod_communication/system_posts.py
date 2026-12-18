from typing import Any, ClassVar, Literal
from uuid import UUID

from bod_core.access.repository import AccessError
from bod_core.access.service import AccessContext
from bod_core.domain.links import RecordTarget
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import DomainService, require
from bod_core.domain.workflows import service
from bod_core.media.service import permitted
from bod_core.modules import definitions
from bod_core.operations.schemas import IdempotentCommand
from bod_core.operations.service import digest
from bod_core.people.repository import account_ids
from pydantic import Field
from sqlalchemy import select

from .attachments import ReferenceType
from .models import (
    CommunicationChange,
    CommunicationReference,
    CommunicationSystemPost,
    Conversation,
    Message,
)
from .projections import SourceContext
from .references import audience_allowed
from .service import member, require_writable_conversation


class AssignmentPostPreview(DomainInput):
    conversation_id: UUID
    assignment_id: UUID


def require_publisher(
    current: DomainService, actor: AccessContext, payload: AssignmentPostPreview
) -> dict[str, Any]:
    member(current.repo, actor, payload.conversation_id)
    require_writable_conversation(current.repo, actor, payload.conversation_id)
    require(
        "assignments" in definitions,
        "Agenda úkolů není dostupná.",
        reason="system_post_source_module_unavailable",
    )
    assignment = current.repo.one("school_assignments", id=payload.assignment_id)
    if not (
        "assignments.write" in actor.permissions
        and assignment["created_by"] == actor.user.id
        and permitted(
            current, actor, "school_assignments", payload.assignment_id, False
        )
    ):
        raise AccessError(
            "forbidden",
            "Příspěvek smí vytvořit autor úkolu.",
            reason="system_post_author_forbidden",
            context={"field": "assignment_id"},
        )
    require(
        assignment["status"] == "published",
        "Příspěvek vyžaduje zveřejněný úkol.",
        reason="system_post_source_not_published",
        context={"field": "assignment_id"},
    )
    members = {
        row["user_id"]
        for row in current.repo.rows(
            "conversation_members", conversation_id=payload.conversation_id
        )
        if row["removed_at"] is None
    }
    require(
        (members - {actor.user.id})
        <= account_ids(
            current.repo, {UUID(identity) for identity in assignment["recipient_ids"]}
        ),
        "Konverzace obsahuje osoby mimo uložené příjemce úkolu.",
        reason="system_post_audience_mismatch",
        context={"field": "conversation_id"},
    )
    return assignment


def post_revision(
    current: DomainService, actor: AccessContext, payload: AssignmentPostPreview
) -> str:
    repo = current.repo
    channels = repo.rows(
        "communication_channels", conversation_id=payload.conversation_id
    )
    members = repo.rows("conversation_members", conversation_id=payload.conversation_id)
    users = repo.table("users")
    accounts = {
        row.id: row.person_id
        for row in repo.db.execute(
            select(users.c.id, users.c.person_id).where(
                users.c.id.in_([member["user_id"] for member in members])
            )
        )
    }
    return digest(
        {
            "assignment": repo.one("school_assignments", id=payload.assignment_id),
            "members": sorted(members, key=digest),
            "accounts": accounts,
            "channels": sorted(channels, key=digest),
            "teams": [
                repo.one("communication_teams", id=row["team_id"]) for row in channels
            ],
            "permissions": [
                permission
                for row in channels
                for permission in repo.rows(
                    "communication_channel_permissions",
                    channel_id=row["id"],
                    user_id=actor.user.id,
                )
            ],
        }
    )


def post_linked_source(
    repo: Any,
    actor: AccessContext,
    channel_id: UUID,
    source_type: str,
    source_id: UUID,
    event_type: str,
) -> None:
    if "communication.use" not in actor.permissions:
        return
    channels = repo.rows("communication_channels", id=channel_id)
    if not channels:
        return
    conversation_id = channels[0]["conversation_id"]
    members = repo.rows(
        "conversation_members", conversation_id=conversation_id, user_id=actor.user.id
    )
    if not members or members[0]["removed_at"] is not None:
        return
    try:
        require_writable_conversation(repo, actor, conversation_id)
    except AccessError:
        return
    current = service(repo.db, "conversations", Conversation, "communication.use")
    if not audience_allowed(current, actor, conversation_id, source_type, source_id):
        return
    existing = repo.rows(
        "communication_system_posts",
        conversation_id=conversation_id,
        source_type=source_type,
        source_id=source_id,
        event_type=event_type,
    )
    if source_type == "lesson_changes":
        existing = repo.rows(
            "communication_system_posts",
            conversation_id=conversation_id,
            source_type=source_type,
            source_id=source_id,
        )
    if existing:
        if source_type == "lesson_changes":
            message_id = existing[0]["message_id"]
            message_row = repo.one("messages", id=message_id)
            if not message_row["deleted_at"]:
                repo.add(
                    CommunicationChange(
                        conversation_id=conversation_id,
                        message_id=message_id,
                        event_type="message_edited",
                        actor_id=actor.user.id,
                    )
                )
                repo.flush()
        return
    message = Message(
        conversation_id=conversation_id,
        sent_by=actor.user.id,
        body="Změnila se výuka."
        if source_type == "lesson_changes"
        else "Byl zveřejněn školní záznam.",
    )
    repo.add(message)
    repo.flush()
    repo.add(
        CommunicationReference(
            message_id=message.id, source_type=source_type, source_id=source_id
        )
    )
    repo.add(
        CommunicationSystemPost(
            message_id=message.id,
            conversation_id=conversation_id,
            source_type=source_type,
            source_id=source_id,
            event_type=event_type,
            created_by=actor.user.id,
        )
    )
    repo.flush()
    current.access.repo.audit(
        actor,
        "communication.message_sent",
        "messages",
        str(message.id),
        after={"conversation_id": str(conversation_id), "system_post": True},
        operation="created",
    )


def context_published(
    repo: Any, actor: AccessContext, source_type: str, source_id: UUID
) -> None:
    identities = {
        "school_assignments": (
            "assignment_channel_links",
            "assignment_id",
            "assignment_published",
        ),
        "form_versions": ("form_context_links", "version_id", "form_version_published"),
        "activity_versions": (
            "activity_context_links",
            "version_id",
            "activity_version_published",
        ),
    }
    if source_type not in identities:
        return
    table, field, event_type = identities[source_type]
    for row in repo.rows(table, **{field: source_id}):
        if row["channel_id"] is not None:
            post_linked_source(
                repo, actor, row["channel_id"], source_type, source_id, event_type
            )


def lesson_changed(repo: Any, actor: AccessContext, change: dict[str, Any]) -> None:
    occurrence_id = change["lesson_occurrence_id"]
    channel_ids: set[UUID] = set()
    if "assignments" in definitions:
        for row in repo.rows(
            "assignment_lesson_links", lesson_occurrence_id=occurrence_id
        ):
            assignments = repo.rows("school_assignments", id=row["assignment_id"])
            if assignments and assignments[0]["status"] == "published":
                channel_ids.update(
                    link["channel_id"]
                    for link in repo.rows(
                        "assignment_channel_links", assignment_id=row["assignment_id"]
                    )
                )
        for row in repo.rows(
            "activity_context_links", lesson_occurrence_id=occurrence_id
        ):
            versions = repo.rows("activity_versions", id=row["version_id"])
            if (
                row["channel_id"] is not None
                and versions
                and versions[0]["status"] == "published"
            ):
                channel_ids.add(row["channel_id"])
    if "forms" in definitions:
        for row in repo.rows("form_context_links", lesson_occurrence_id=occurrence_id):
            versions = repo.rows("form_versions", id=row["version_id"])
            if (
                row["channel_id"] is not None
                and versions
                and versions[0]["status"] == "published"
            ):
                channel_ids.add(row["channel_id"])
    event_type = "lesson_changed"
    for post in repo.rows(
        "communication_system_posts",
        source_type="lesson_changes",
        source_id=change["id"],
    ):
        channel_ids.update(
            row["id"]
            for row in repo.rows(
                "communication_channels", conversation_id=post["conversation_id"]
            )
        )
    for channel_id in sorted(channel_ids, key=str):
        post_linked_source(
            repo, actor, channel_id, "lesson_changes", change["id"], event_type
        )


class PublishAssignmentPost(AssignmentPostPreview, IdempotentCommand):
    legacy_default_fields: ClassVar[frozenset[str]] = frozenset({"expected_revision"})
    expected_revision: str | None = Field(default=None, pattern=r"^[0-9a-f]{64}$")


class AssignmentPostPreviewRead(DomainRead):
    conversation_id: UUID
    assignment_id: UUID
    confirmation_available: bool
    revision: str | None = None
    conflicts: list[dict[str, Any]] = Field(default_factory=list)
    display_title: str | None = None
    context: SourceContext | None = None


class SystemPostRead(DomainRead):
    message_id: UUID
    conversation_id: UUID
    source_type: Literal["school_assignments"] = "school_assignments"
    source_id: UUID
    event_type: Literal["assignment_published"] = "assignment_published"
    notifications_available: Literal[False] = False


class SystemReferenceRead(DomainRead):
    display_title: str | None = None
    context: SourceContext | None = None
    open_target: RecordTarget | None = None
    available: bool
    source_type: ReferenceType | None = None
    source_id: UUID | None = None
    reason: Literal["unavailable"] | None = None
