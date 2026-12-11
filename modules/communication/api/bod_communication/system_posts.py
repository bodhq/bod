from typing import Any, Literal
from uuid import UUID

from bod_core.access.repository import AccessError
from bod_core.access.services import AccessContext
from bod_core.auth.dependencies import (
    CurrentContextDep,
    SessionDep,
    mutation_guard,
    no_store,
)
from bod_core.domain.router import ERROR_RESPONSES
from bod_core.domain.schemas import DomainRead
from bod_core.domain.services import DomainService, authorize, require
from bod_core.domain.workflows import service
from bod_core.media.router import permitted
from bod_core.modules import definitions
from bod_core.operations.service import IdempotentCommand, execute
from fastapi import APIRouter, Depends

from .models import (
    CommunicationReference,
    CommunicationSystemPost,
    Conversation,
    Message,
)
from .references import ReferenceType, audience_allowed
from .router import member, require_writable_conversation

router = APIRouter(
    prefix="/communication/system-posts",
    tags=["communication system posts"],
    dependencies=[Depends(mutation_guard), Depends(no_store)],
    responses=ERROR_RESPONSES,
)


class PublishAssignmentPost(IdempotentCommand):
    conversation_id: UUID
    assignment_id: UUID


class SystemPostRead(DomainRead):
    message_id: UUID
    conversation_id: UUID
    source_type: Literal["school_assignments"] = "school_assignments"
    source_id: UUID
    event_type: Literal["assignment_published"] = "assignment_published"
    notifications_available: Literal[False] = False


class SystemReferenceRead(DomainRead):
    available: bool
    source_type: ReferenceType | None = None
    source_id: UUID | None = None
    reason: Literal["unavailable"] | None = None


def require_publisher(
    current: DomainService, actor: AccessContext, payload: PublishAssignmentPost
) -> dict[str, Any]:
    member(current.repo, actor, payload.conversation_id)
    require_writable_conversation(current.repo, actor, payload.conversation_id)
    require("assignments" in definitions, "Agenda úkolů není dostupná.")
    assignment = current.repo.one("school_assignments", id=payload.assignment_id)
    authorize(
        "assignments.write" in actor.permissions
        and assignment["created_by"] == actor.user.id
        and permitted(
            current, actor, "school_assignments", payload.assignment_id, False
        ),
        "Příspěvek smí vytvořit autor úkolu.",
    )
    require(assignment["status"] == "published", "Příspěvek vyžaduje zveřejněný úkol.")
    members = {
        row["user_id"]
        for row in current.repo.rows(
            "conversation_members", conversation_id=payload.conversation_id
        )
        if row["removed_at"] is None
    }
    require(
        {str(identity) for identity in members if identity != actor.user.id}
        <= set(assignment["recipient_ids"]),
        "Konverzace obsahuje osoby mimo uložené příjemce úkolu.",
        reason="system_post_audience_mismatch",
    )
    return assignment


@router.post("/assignment-published", response_model=SystemPostRead, status_code=201)
def post_assignment(
    payload: PublishAssignmentPost, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def action(fresh: AccessContext) -> dict[str, Any]:
        require_publisher(current, fresh, payload)

        def apply() -> dict[str, Any]:
            require_publisher(current, fresh, payload)
            rows = current.repo.rows(
                "communication_system_posts",
                conversation_id=payload.conversation_id,
                source_type="school_assignments",
                source_id=payload.assignment_id,
                event_type="assignment_published",
            )
            if rows:
                return SystemPostRead(
                    message_id=rows[0]["message_id"],
                    conversation_id=payload.conversation_id,
                    source_id=payload.assignment_id,
                ).model_dump(mode="json")
            message = Message(
                conversation_id=payload.conversation_id,
                sent_by=fresh.user.id,
                body="Byl zveřejněn úkol.",
            )
            current.repo.add(message)
            current.repo.flush()
            post = CommunicationSystemPost(
                message_id=message.id,
                conversation_id=payload.conversation_id,
                source_type="school_assignments",
                source_id=payload.assignment_id,
                event_type="assignment_published",
                created_by=fresh.user.id,
            )
            current.repo.add(post)
            current.repo.add(
                CommunicationReference(
                    message_id=message.id,
                    source_type="school_assignments",
                    source_id=payload.assignment_id,
                )
            )
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "communication.message_sent",
                "messages",
                str(message.id),
                after={
                    "conversation_id": str(payload.conversation_id),
                    "system_post": True,
                },
                operation="created",
            )
            current.access.repo.audit(
                fresh,
                "communication.system_post_created",
                "communication_system_posts",
                str(post.id),
                after={
                    "message_id": str(message.id),
                    "source_type": post.source_type,
                    "source_id": str(post.source_id),
                },
                operation="created",
            )
            return SystemPostRead(
                message_id=message.id,
                conversation_id=payload.conversation_id,
                source_id=payload.assignment_id,
            ).model_dump(mode="json")

        return execute(
            current.repo,
            fresh,
            payload,
            "communication.assignment_published_post",
            payload.conversation_id,
            apply,
        )

    return current.transaction(actor, "communication.use", action)


@router.get("/messages/{message_id}/reference", response_model=SystemReferenceRead)
def read_system_reference(
    message_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "conversations", Conversation, "communication.use")

    def read(fresh: AccessContext) -> SystemReferenceRead:
        message = current.repo.one("messages", id=message_id)
        member(current.repo, fresh, message["conversation_id"])
        rows = current.repo.rows("communication_system_posts", message_id=message_id)
        require(bool(rows), "Systémový odkaz neexistuje.")
        post = rows[0]
        if message["deleted_at"] is not None or not permitted(
            current, fresh, post["source_type"], post["source_id"], False
        ):
            return SystemReferenceRead(available=False, reason="unavailable")
        return SystemReferenceRead(
            available=True,
            source_type=post["source_type"],
            source_id=post["source_id"],
        )

    return current.transaction(actor, "communication.use", read)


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
    if existing:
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
    from bod_core.domain.workflows import record_revision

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
    event_type = "lesson_changed:" + record_revision(change)
    for channel_id in sorted(channel_ids, key=str):
        post_linked_source(
            repo, actor, channel_id, "lesson_changes", change["id"], event_type
        )
